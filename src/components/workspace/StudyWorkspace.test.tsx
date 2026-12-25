import { Suspense, lazy } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";

vi.mock("@/lib/study/read-file", () => ({
  readDocument: vi.fn(async () => ({ pageCount: 1, pages: [{ page: 1, text: "Cells." }], hash: "a".repeat(64), textChars: 6 })),
}));
vi.mock("@/lib/study/upload", async (orig) => ({
  ...(await orig<typeof import("@/lib/study/upload")>()),
  sendUpload: vi.fn(() => new Promise(() => {})),
}));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { user_id: 1 } }) }));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

// The router: the test sets the URL's query string and watches router.replace.
const nav = vi.hoisted(() => ({ query: "", replace: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: nav.replace, push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(nav.query),
  usePathname: () => "/study",
}));

// The four tabs are stubs that show which document they were given.
vi.mock("next/dynamic", () => ({
  default: (loader: () => Promise<{ default: React.ComponentType<any> }>) => {
    const Lazy = lazy(loader);
    return (props: any) => <Suspense fallback={null}><Lazy {...props} /></Suspense>;
  },
}));
for (const [file, name] of [["chat/ChatView", "chat"], ["quiz/QuizView", "quiz"], ["notes/NotesView", "notes"], ["flashcards/FlashcardView", "flashcards"]]) {
  vi.doMock(`@/components/${file}`, () => ({
    default: (p: { documentId?: string; restoreSessionId?: string }) =>
      <div data-testid={`tab-${name}`}>{name}|{p.documentId ?? "none"}|{p.restoreSessionId ?? ""}</div>,
  }));
}

vi.doMock("@/components/course/CourseOverview", () => ({
  default: (p: { course: { id: string; name: string } }) => <div data-testid="tab-overview">overview|{p.course.id}</div>,
}));

import StudyWorkspace from "@/components/workspace/StudyWorkspace";
import { useCourses } from "@/hooks/useCourses";
import { stopDocumentPolling, useDocumentStore } from "@/hooks/useDocuments";
import type { DocumentInfo } from "@/lib/study/documents";

const doc = (status: DocumentInfo["status"], extra: Partial<DocumentInfo> = {}): DocumentInfo => ({
  id: "d1", filename: "lecture.pdf", file_hash: "h", status, error: null, chunks: 42,
  embedding_model: "m", created_at: "2026-10-01T00:00:00Z", last_used_at: "2026-10-01T00:00:00Z", ...extra,
});
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const gone = () => json(404, { error: { code: "document_not_found", message: "That document couldn't be found.", action: null, details: null } });

/** The course every document is in unless a test says otherwise (Study works inside courses). */
const courseOf = (docs: DocumentInfo[]) => ({ id: "c0", name: "Biology", description: null, ready: docs.length, created_at: "2026-10-01T00:00:00Z",
  updated_at: "2026-10-01T00:00:00Z", documents: docs.map((d) => ({ id: d.id, filename: d.filename, status: d.status })) });

/** The server: `docs` is what it holds (mutable, so a test can delete a document behind the page's back).
 *  `given`: its courses (default: one course holding every document). */
function server(docs: DocumentInfo[], given: any[] | null = null) {
  const uploads: { session_id?: string; filename: string; course_id?: string }[] = [];
  const spy = vi.fn(async (req: Request) => {
    const { pathname } = new URL(req.url);
    const courses = given ?? [courseOf(docs)];
    if (pathname === "/api/v1/documents") return json(200, { documents: [...docs] });
    if (pathname === "/api/v1/courses") return json(200, { courses });
    const course = courses.find((c) => pathname === `/api/v1/documents/${c.id}`);
    if (course) {
      return json(200, doc("ready", { id: course.id, filename: course.name, file_hash: `course:${course.id}`, kind: "course",
                                     documents: course.documents.map((d: { id: string }) => d.id) }));
    }
    if (pathname === "/api/v1/upload") {
      const body = await req.json();
      uploads.push(body);
      const id = String(body.session_id || "new-id");
      const created = doc("queued", { id, filename: body.filename });
      docs.push(created);
      return json(202, { ok: true, message: "ok", session_id: id, reused: false, document: created });
    }
    const m = pathname.match(/^\/api\/v1\/documents\/(.+)$/);
    if (m) { const found = docs.find((d) => d.id === m[1]); return found ? json(200, found) : gone(); }
    throw new Error(`unexpected ${pathname}`);
  });
  vi.stubGlobal("fetch", spy);
  return { docs, uploads };
}
const settle = () => act(async () => { await vi.advanceTimersByTimeAsync(0); });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"] });
  useDocumentStore.getState().clearDocuments();
  useCourses.setState(useCourses.getInitialState(), true);
  nav.query = "";
  nav.replace.mockClear();
});
afterEach(() => {
  cleanup();
  stopDocumentPolling();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** A tab's stub. The views are lazy-loaded, and that import is real I/O that fake timers can't hurry: on a busy
 *  machine it takes longer than a few ticks. So wait in real time (setImmediate isn't faked), up to 10 s. */
const realTick = () => new Promise<void>((resolve) => setImmediate(resolve));
const tabView = async (name: string) => {
  const until = performance.now() + 10_000;
  while (!screen.queryByTestId(`tab-${name}`) && performance.now() < until) {
    await settle();
    await act(realTick);
  }
  return screen.getByTestId(`tab-${name}`);
};

/** Wait (in real time, like tabView) until `find` returns something. */
const eventually = async <T,>(find: () => T | null) => {
  const until = performance.now() + 10_000;
  let got = find();
  while (!got && performance.now() < until) { await settle(); await act(realTick); got = find(); }
  if (!got) throw new Error("never appeared");
  return got;
};

const open = async (query: string) => {
  nav.query = query;
  render(<StudyWorkspace />);
  await settle();
};

describe("Study workspace: the document comes first", () => {
  it("lists the server's document in a persistent header (name, chunks, status, its course)", async () => {
    server([doc("ready")]);
    await open("tab=quiz&doc=d1");
    const header = screen.getByRole("banner", { name: "Active document" });
    expect(header.textContent).toContain("lecture.pdf");
    expect(header.textContent).toContain("42 chunks");
    expect(header.textContent).toContain("Ready");
    expect(screen.getByRole("link", { name: "Biology" }).getAttribute("href")).toBe("/study?tab=overview&doc=c0");
    expect(screen.getByLabelText("Replace PDF")).toBeTruthy();
    expect((await tabView("quiz")).textContent).toBe("quiz|d1|");   // the tab got the document
  });

  it("with nothing in the URL, it opens your latest course (on its page) and puts it in the URL", async () => {
    server([doc("ready")]);
    await open("");
    expect((await tabView("overview")).textContent).toBe("overview|c0");
    expect(nav.replace).toHaveBeenCalledWith("/study?tab=overview&doc=c0");
  });

  it("shows a document that is still being indexed, then a failed one with its reason", async () => {
    server([doc("indexing", { chunks: null })]);
    await open("tab=chat&doc=d1");
    expect(screen.getByRole("banner").textContent).toContain("Indexing");
    cleanup();

    useDocumentStore.getState().clearDocuments();
    server([doc("failed", { error: "No readable text was found in this PDF." })]);
    await open("tab=chat&doc=d1");
    expect(screen.getByRole("banner").textContent).toContain("Failed");
    expect(screen.getByRole("alert").textContent).toContain("No readable text was found in this PDF.");
  });

  it("a new user starts by making a course: no tools, no 'gone' state, until there is one", async () => {
    server([], []);
    await open("");
    expect(screen.getByRole("banner").textContent).toContain("No course yet");
    expect(await eventually(() => screen.queryByRole("heading", { name: "Start with a course" }))).toBeTruthy();
    expect(screen.queryByRole("navigation", { name: "Study tools" })).toBeNull();
    expect(screen.queryByText(/no longer available/i)).toBeNull();
    expect(nav.replace).not.toHaveBeenCalled();
    expect(screen.queryByTestId("tab-chat")).toBeNull();
  });

  it("a PDF in no course asks to be added to one first", async () => {
    server([doc("ready")], [{ ...courseOf([]), id: "c9", name: "Physics" }]);
    await open("tab=chat&doc=d1");
    expect(await eventually(() => screen.queryByText("Add this PDF to a course first"))).toBeTruthy();
    expect(screen.getByRole("button", { name: "Add to Physics" })).toBeTruthy();
    expect(screen.queryByTestId("tab-chat")).toBeNull();
  });

  it("on a course, a new PDF is uploaded into it", async () => {
    const s = server([doc("ready")]);
    await open("tab=overview&doc=c0");
    const input = document.querySelector("input[type=file]") as HTMLInputElement;
    await act(async () => { fireEvent.change(input, { target: { files: [new File(["%PDF-1.4"], "lab.pdf", { type: "application/pdf" })] } }); });
    await vi.waitFor(() => expect(s.uploads).toHaveLength(1));
    expect(s.uploads[0]).toMatchObject({ course_id: "c0", filename: "lab.pdf" });
    expect(s.uploads[0].session_id).toBeUndefined();
  });

  it("Replace uploads over the same document id", async () => {
    const s = server([doc("ready")]);
    await open("tab=chat&doc=d1");
    const input = document.querySelector("input[type=file]") as HTMLInputElement;
    await act(async () => { fireEvent.change(input, { target: { files: [new File(["%PDF-1.4"], "v2.pdf", { type: "application/pdf" })] } }); });
    await vi.waitFor(() => expect(s.uploads).toHaveLength(1));        // the server stub reads the body asynchronously
    expect(s.uploads[0].session_id).toBe("d1");
    expect(screen.getByRole("banner").textContent).toContain("Indexing");     // the replaced document is being processed
  });
});

describe("Study workspace: a document the server no longer has", () => {
  it("shows one clear re-upload state instead of the tab (after a restart / expiry, on load)", async () => {
    server([]);
    await open("tab=chat&doc=d1");
    expect(screen.getByText("This document is no longer available")).toBeTruthy();
    expect(screen.getByRole("banner").textContent).toContain("Expired");
    expect(screen.queryByTestId("tab-chat")).toBeNull();                     // chat is not left to fail
    expect(screen.getAllByText("Upload PDF")).toHaveLength(1);                    // one action, in the state itself
  });

  it("a saved session of a document that is gone still opens, on the course there is", async () => {
    server([doc("ready")]);
    await open("tab=chat&doc=deleted&session=chat-1");
    expect((await tabView("chat")).textContent).toBe("chat|c0|chat-1");
    expect(screen.queryByText("This document is no longer available")).toBeNull();
  });

  it("a list that didn't load says so and offers to ask again", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json(500, { error: { code: "internal", message: "Something went wrong.", action: "retry", details: null } })));
    await open("tab=chat&doc=d1");
    server([doc("ready")]);
    fireEvent.click(await eventually(() => screen.queryByRole("button", { name: "Retry" })));
    expect((await tabView("chat")).textContent).toContain("chat|d1");
  });

  it("notices a document deleted while the page is open (window focus) and lets the user re-upload it under the same id", async () => {
    const s = server([doc("ready")]);
    await open("tab=notes&doc=d1");
    expect((await tabView("notes")).textContent).toBe("notes|d1|");

    s.docs.length = 0;                                                       // deleted on the server
    await act(async () => { window.dispatchEvent(new Event("focus")); await vi.advanceTimersByTimeAsync(0); });
    expect(screen.getByText("This document is no longer available")).toBeTruthy();

    const input = document.querySelector("input[type=file]") as HTMLInputElement;
    await act(async () => { fireEvent.change(input, { target: { files: [new File(["%PDF-1.4"], "lecture.pdf", { type: "application/pdf" })] } }); });
    await vi.waitFor(() => expect(s.uploads).toHaveLength(1));
    expect(s.uploads[0].session_id).toBe("d1");
    expect(screen.queryByText("This document is no longer available")).toBeNull();
    expect(screen.getByRole("banner").textContent).toContain("Indexing");
  });

  it("re-checks when a request reports its document gone", async () => {
    const s = server([doc("ready")]);
    await open("tab=chat&doc=d1");
    s.docs.length = 0;
    await act(async () => { window.dispatchEvent(new CustomEvent("cmai:document-gone")); await vi.advanceTimersByTimeAsync(0); });
    expect(screen.getByText("This document is no longer available")).toBeTruthy();
  });
});

describe("Study workspace: the tab lives in the URL", () => {
  it("renders the tab named by ?tab= and falls back to chat for a missing or unknown one", async () => {
    server([doc("ready")]);
    for (const [query, tab] of [["tab=flashcards&doc=d1", "flashcards"], ["tab=notes&doc=d1", "notes"], ["doc=d1", "chat"], ["tab=bogus&doc=d1", "chat"]]) {
      await open(query);
      expect(await tabView(tab), query).toBeTruthy();
      cleanup();
    }
  });

  it("tab links are plain URLs that keep the document and drop a reopened session, grouped Learn then Practice", async () => {
    server([doc("ready")]);
    await open("tab=chat&doc=d1&session=s9");
    const hrefs = within(screen.getByRole("navigation", { name: "Study tools" })).getAllByRole("link").map((a) => a.getAttribute("href"));
    expect(hrefs).toEqual(["/study?tab=chat&doc=d1", "/study?tab=notes&doc=d1", "/study?tab=map&doc=d1", "/study?tab=quiz&doc=d1", "/study?tab=flashcards&doc=d1", "/study?tab=review&doc=d1", "/study?tab=exam&doc=d1"]);
    expect(screen.getByRole("link", { name: "Chat" }).getAttribute("aria-current")).toBe("page");
    expect(screen.getByRole("link", { name: "Quiz" }).getAttribute("aria-current")).toBeNull();
    expect((await tabView("chat")).textContent).toBe("chat|d1|s9");   // history reopens the saved session
  });

  it("a saved session made on a document (older sessions share its id) selects that document", async () => {
    server([doc("ready", { id: "a", last_used_at: "2026-10-02T00:00:00Z" }), doc("ready", { id: "b", filename: "other.pdf" })]);
    await open("tab=chat&session=b");
    expect(screen.getByRole("banner").textContent).toContain("other.pdf");
    expect(nav.replace).toHaveBeenCalledWith("/study?tab=chat&doc=b&session=b");
  });
});

describe("Study workspace: a course is a subject too", () => {
  const COURSE = { id: "c1", name: "Life sciences", description: null, ready: 2, created_at: "2026-11-01T00:00:00Z",
    updated_at: "2026-11-01T00:00:00Z", documents: [{ id: "d1", filename: "lecture.pdf", status: "ready" }, { id: "d2", filename: "lab.pdf", status: "ready" }] };

  it("opens on the course's overview, with every tool over the whole course", async () => {
    server([doc("ready"), doc("ready", { id: "d2", filename: "lab.pdf" })], [COURSE]);
    await open("tab=overview&doc=c1");
    await settle();
    const header = screen.getByRole("banner", { name: "Active document" });
    expect(header.textContent).toContain("Life sciences");
    expect(header.textContent).toContain("Course");
    expect(header.textContent).toContain("2 PDFs");
    expect(screen.queryByLabelText("Replace PDF")).toBeNull();                       // a course isn't replaced by a file
    expect(screen.getByRole("button", { name: "Edit course" })).toBeTruthy();
    expect((await tabView("overview")).textContent).toBe("overview|c1");
    const hrefs = within(screen.getByRole("navigation", { name: "Study tools" })).getAllByRole("link").map((a) => a.getAttribute("href"));
    expect(hrefs[0]).toBe("/study?tab=overview&doc=c1");
    expect(hrefs).toContain("/study?tab=quiz&doc=c1");
    expect(screen.queryByText(/no longer available/i)).toBeNull();
  });

  it("hands the course id to the tools, which see it through the documents API", async () => {
    server([doc("ready")], [COURSE]);
    await open("tab=quiz&doc=c1");
    await settle();
    expect((await tabView("quiz")).textContent).toBe("quiz|c1|");
    expect(useDocumentStore.getState().documents.c1?.kind).toBe("course");
    // the course record is not listed as a document (the switcher, the default document)
    expect(screen.getByRole("banner").textContent).toContain("Life sciences");
  });

  it("an unknown id is gone once the courses have loaded without it; documents have no overview tab", async () => {
    server([doc("ready")], [COURSE]);
    await open("tab=chat&doc=zz");
    await settle();
    expect(screen.getByText("This document is no longer available")).toBeTruthy();
    cleanup();
    await open("tab=overview&doc=d1");
    expect(await tabView("chat")).toBeTruthy();                                       // falls back to chat
    expect(screen.queryByRole("link", { name: "Overview" })).toBeNull();
  });
});
