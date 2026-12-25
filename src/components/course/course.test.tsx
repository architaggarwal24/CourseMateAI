import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { json } from "@/test/sse";

const toasts = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), info: vi.fn(), apiError: vi.fn(), dismiss: vi.fn() }));
vi.mock("@/lib/toast", async (orig) => ({ ...(await orig<typeof import("@/lib/toast")>()), toast: toasts }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { user_id: 1 } }) }));

import CourseEditor from "./CourseEditor";
import CourseOverview from "./CourseOverview";
import LibraryMenu from "./LibraryMenu";
import { useCourses } from "@/hooks/useCourses";
import { useReview } from "@/hooks/useReview";
import { useDocumentStore } from "@/hooks/useDocuments";
import { resetFileDropForTests } from "@/hooks/useFileDrop";
import type { DocumentInfo } from "@/lib/study/documents";
import type { Course } from "@/lib/study/courses";

const doc = (id: string, filename: string, extra: Partial<DocumentInfo> = {}): DocumentInfo => ({
  id, filename, file_hash: `h-${id}`, status: "ready", error: null, chunks: 12, embedding_model: "m",
  created_at: "2026-11-01T00:00:00Z", last_used_at: "2026-11-01T00:00:00Z", ...extra,
});
const DOCS = [doc("d1", "biology.pdf"), doc("d2", "chemistry.pdf"), doc("d3", "physics.pdf", { status: "indexing", chunks: null })];
const course = (over: Partial<Course> = {}): Course => ({
  id: "c1", name: "Life sciences", description: null, created_at: "2026-11-02T00:00:00Z", updated_at: "2026-11-02T00:00:00Z",
  ready: 2, documents: [{ id: "d1", filename: "biology.pdf", status: "ready", chunks: 12 }, { id: "d2", filename: "chemistry.pdf", status: "ready", chunks: 12 }],
  ...over,
} as Course);

/** A calendar day `n` days from today, where the test runs: YYYY-MM-DD. */
const inDays = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

function server() {
  const log = { posts: [] as any[], puts: [] as any[], deletes: 0 };
  vi.stubGlobal("fetch", vi.fn(async (req: Request) => {
    const path = new URL(req.url).pathname.replace("/api/v1", "");
    const method = req.method;
    if (path === "/courses" && method === "POST") {
      const b = await req.json();
      log.posts.push(b);
      return json(200, course({ id: "new", name: b.name, documents: b.document_ids.map((id: string) => ({ id, filename: id, status: "ready" })) }));
    }
    if (path === "/courses/c1" && method === "PUT") { const b = await req.json(); log.puts.push(b); return json(200, course({ name: b.name })); }
    if (path === "/courses/c1" && method === "DELETE") { log.deletes += 1; return json(200, { ok: true }); }
    if (path === "/courses/c1/progress") {
      return json(200, { course_id: "c1", mastery: 0.5, concepts: { seen: 4, strong: 2, weak: 1, weakest: ["ATP"] },
        answers: { total: 10, correct: 7, accuracy: 0.7 }, review: { cards: 9, due: 3 },
        exams: [{ id: "e1", accuracy: 0.8, submitted_at: "2026-11-03T00:00:00Z" }],
        documents: [{ id: "d1", filename: "biology.pdf", concepts: 3, answered: 6, accuracy: 0.5 },
                    { id: "d2", filename: "chemistry.pdf", concepts: 0, answered: 0, accuracy: null }] });
    }
    throw new Error(`unexpected ${method} ${path}`);
  }));
  return log;
}

describe("useCourses", () => {
  it("a list that couldn't be loaded is not an empty one", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("offline"); }));
    await useCourses.getState().load();
    expect(useCourses.getState()).toMatchObject({ loaded: false, error: expect.any(Error) });
    vi.stubGlobal("fetch", vi.fn(async () => json(200, { courses: [course()] })));
    await useCourses.getState().load();
    expect(useCourses.getState()).toMatchObject({ loaded: true, error: null });
    expect(useCourses.getState().courses).toHaveLength(1);
  });
});

beforeEach(() => { useCourses.setState(useCourses.getInitialState(), true); useReview.setState(useReview.getInitialState(), true); Object.values(toasts).forEach((f) => f.mockClear()); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); resetFileDropForTests(); });

describe("course editor", () => {
  it("creates a course from the documents picked, in the order set", async () => {
    const log = server();
    const saved = vi.fn();
    render(<CourseEditor open onClose={() => {}} documents={DOCS} onSaved={saved} />);
    const dialog = screen.getByRole("dialog", { name: "New course" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Create course" }));
    expect(await within(dialog).findByText("Give the course a name.")).toBeTruthy();       // no name: nothing sent
    expect(log.posts).toEqual([]);

    fireEvent.change(within(dialog).getByLabelText("Name"), { target: { value: "Life sciences" } });
    fireEvent.click(within(dialog).getByRole("checkbox", { name: /biology\.pdf/ }));
    fireEvent.click(within(dialog).getByRole("checkbox", { name: /chemistry\.pdf/ }));
    expect(within(dialog).getByText("(2 of 3)")).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Move chemistry.pdf up" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Create course" }));
    await waitFor(() => expect(saved).toHaveBeenCalled());
    expect(log.posts).toEqual([{ name: "Life sciences", document_ids: ["d2", "d1"], description: null }]);
    expect(useCourses.getState().courses.map((c) => c.id)).toEqual(["new"]);
  });

  it("adds PDFs right in the dialog: dropped anywhere or pasted, uploaded and ticked at once", async () => {
    const log = server();
    const uploads: { name: string; course?: string }[] = [];
    useDocumentStore.setState({ uploadDocument: vi.fn(async (_id: string | undefined, file: File, courseId?: string) => {
      uploads.push({ name: file.name, course: courseId });
      return doc(`u${uploads.length}`, file.name, { status: "queued", chunks: null });
    }) } as never);
    render(<CourseEditor open onClose={() => {}} documents={DOCS} onSaved={() => {}} />);
    const dialog = screen.getByRole("dialog", { name: "New course" });
    expect(within(dialog).getByRole("button", { name: "Add files" })).toBeTruthy();
    const files = [new File(["%PDF"], "maths.pdf", { type: "application/pdf" }), new File(["%PDF"], "history.pdf", { type: "application/pdf" })];
    const drop = new Event("drop", { bubbles: true, cancelable: true });
    Object.defineProperty(drop, "dataTransfer", { value: { types: ["Files"], files } });
    window.dispatchEvent(drop);
    await waitFor(() => expect(within(dialog).getByText("(2 of 5)")).toBeTruthy());
    expect(uploads).toEqual([{ name: "maths.pdf", course: undefined }, { name: "history.pdf", course: undefined }]);   // no course yet
    expect((within(dialog).getByRole("checkbox", { name: /maths\.pdf/ }) as HTMLInputElement).checked).toBe(true);
    const pasted = new Event("paste", { bubbles: true, cancelable: true });
    Object.defineProperty(pasted, "clipboardData", { value: { files: [new File(["%PDF"], "geo.pdf", { type: "application/pdf" })] } });
    document.body.dispatchEvent(pasted);
    await waitFor(() => expect(within(dialog).getByText("(3 of 6)")).toBeTruthy());
    fireEvent.change(within(dialog).getByLabelText("Name"), { target: { value: "Humanities" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Create course" }));
    await waitFor(() => expect(log.posts).toHaveLength(1));
    expect(log.posts[0].document_ids).toEqual(["u1", "u2", "u3"]);
  });

  it("edits a course and deletes it only after asking (its documents stay)", async () => {
    const log = server();
    useCourses.setState({ courses: [course()], loaded: true });
    const deleted = vi.fn();
    render(<CourseEditor open onClose={() => {}} course={course()} documents={DOCS} onDeleted={deleted} />);
    const dialog = screen.getByRole("dialog", { name: "Edit course" });
    expect((within(dialog).getByLabelText("Name") as HTMLInputElement).value).toBe("Life sciences");
    fireEvent.click(within(dialog).getByRole("checkbox", { name: /chemistry\.pdf/ }));     // take one out
    fireEvent.change(within(dialog).getByLabelText("Name"), { target: { value: "Biology" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(log.puts).toHaveLength(1));
    expect(log.puts[0]).toEqual({ name: "Biology", description: "", document_ids: ["d1"], exam_date: null });

    fireEvent.click(within(dialog).getByRole("button", { name: "Delete" }));
    expect(dialog.textContent).toContain("Its PDFs stay in your library, and you can restore the course for 30 days");
    expect(log.deletes).toBe(0);
    fireEvent.click(within(dialog).getByRole("button", { name: "Delete course" }));
    await waitFor(() => expect(deleted).toHaveBeenCalled());
    expect(log.deletes).toBe(1);
    expect(useCourses.getState().courses).toEqual([]);
  });
});

describe("a course's exam date", () => {
  it("is set, changed and cleared in the editor", async () => {
    const log = server();
    useCourses.setState({ courses: [course({ exam_date: inDays(20) })], loaded: true });
    const { unmount } = render(<CourseEditor open onClose={() => {}} course={course({ exam_date: inDays(20) })} documents={DOCS} />);
    const field = within(screen.getByRole("dialog", { name: "Edit course" })).getByLabelText("Exam date (optional)") as HTMLInputElement;
    expect(field.type).toBe("date");
    expect(field.value).toBe(inDays(20));
    expect(field.min).toBe(inDays(0));                                                      // not a day that has gone
    fireEvent.change(field, { target: { value: inDays(9) } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(log.puts).toHaveLength(1));
    expect(log.puts[0].exam_date).toBe(inDays(9));
    unmount();

    render(<CourseEditor open onClose={() => {}} course={course({ exam_date: inDays(9) })} documents={DOCS} />);
    fireEvent.change(screen.getByLabelText("Exam date (optional)"), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(log.puts).toHaveLength(2));
    expect(log.puts[1].exam_date).toBeNull();
  });

  it("a new course can have one from the start", async () => {
    const log = server();
    render(<CourseEditor open onClose={() => {}} documents={DOCS} />);
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Physics" } });
    fireEvent.change(screen.getByLabelText("Exam date (optional)"), { target: { value: inDays(40) } });
    fireEvent.click(screen.getByRole("button", { name: "Create course" }));
    await waitFor(() => expect(log.posts).toHaveLength(1));
    expect(log.posts[0]).toMatchObject({ name: "Physics", exam_date: inDays(40) });
  });

  it("the course page counts the days, says when Review starts planning for it, and offers to set one", async () => {
    server();
    const edit = vi.fn();
    const { rerender } = render(<CourseOverview course={course()} onEdit={edit} />);
    await screen.findByText("Concepts mastered", { exact: false });
    fireEvent.click(screen.getByRole("button", { name: "Set an exam date" }));
    expect(edit).toHaveBeenCalledTimes(1);

    rerender(<CourseOverview course={course({ exam_date: inDays(30) })} onEdit={edit} />);
    const far = screen.getByText("Exam in 30 days").closest("p")!;
    expect(far.textContent).not.toMatch(/Review/);                                          // more than two weeks out
    expect(within(far).getByRole("button", { name: "Change the exam date" })).toBeTruthy();

    rerender(<CourseOverview course={course({ exam_date: inDays(12) })} onEdit={edit} />);
    expect(screen.getByText("Exam in 12 days").closest("p")!.textContent).toContain("Review also brings up the cards that would come back after it");
    rerender(<CourseOverview course={course({ exam_date: inDays(0) })} onEdit={edit} />);
    const today = screen.getByText("Exam today").closest("p")!.textContent!;
    expect(today).toContain("Review brings up the cards that would come back after it");
    expect(today).not.toContain("Until then");                                               // there is no "until" on the day

    rerender(<CourseOverview course={course({ exam_date: inDays(-3) })} onEdit={edit} />);
    expect(screen.getByText(/^The exam was on /)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Set the next one" })).toBeTruthy();
  });

  it("a plan without Review gets the countdown, and no promise about Review", async () => {
    server();
    useReview.setState({ entitlements: { features: { review_queue: { enabled: false } } } as never });
    render(<CourseOverview course={course({ exam_date: inDays(12) })} onEdit={() => {}} />);
    await screen.findByText("Concepts mastered", { exact: false });
    expect(screen.getByText("Exam in 12 days").closest("p")!.textContent).not.toMatch(/Review/);
    render(<CourseEditor open onClose={() => {}} course={course({ exam_date: inDays(12) })} documents={DOCS} />);
    const dialog = screen.getByRole("dialog", { name: "Edit course" });
    expect(within(dialog).getByText(/^The days left show on the course and on Today\./).textContent).not.toMatch(/Review/);
  });
});

describe("library menu", () => {
  const openMenu = () => {
    const trigger = screen.getByRole("button", { name: /switch course or PDF/ });
    fireEvent.keyDown(trigger, { key: "Enter" });
    return screen.getByRole("menu");
  };

  it("lists each course with its PDFs under it, then PDFs in no course; picking one says which kind it is", async () => {
    const pick = vi.fn(), create = vi.fn();
    render(<LibraryMenu current="d1" courses={[course()]} documents={DOCS} onPick={pick} onNewCourse={create}>
      <span>biology.pdf</span></LibraryMenu>);
    const menu = openMenu();
    const items = within(menu).getAllByRole("menuitem").map((i) => i.textContent);
    expect(items).toEqual(["Life sciences2 PDFs", "biology.pdf", "chemistry.pdf", "New course…", "physics.pdf"]);
    expect(within(menu).getByText("Not in a course")).toBeTruthy();
    expect(within(menu).getAllByLabelText("Current")).toHaveLength(1);
    fireEvent.click(within(menu).getByRole("menuitem", { name: /Life sciences/ }));
    expect(pick).toHaveBeenCalledWith("c1", "course");
  });

  it("a PDF of a course is picked as a document (to focus on it)", () => {
    const pick = vi.fn();
    render(<LibraryMenu current="c1" courses={[course()]} documents={DOCS.slice(0, 2)} onPick={pick} onNewCourse={vi.fn()}>
      <span>Life sciences</span></LibraryMenu>);
    const menu = openMenu();
    expect(within(menu).queryByText("Not in a course")).toBeNull();
    fireEvent.click(within(menu).getByRole("menuitem", { name: "chemistry.pdf" }));
    expect(pick).toHaveBeenCalledWith("d2", "document");
  });

  it("lists only the open course's PDFs, and each has a bin that takes it out of that course", () => {
    const del = vi.fn();
    const other = course({ id: "c2", name: "Physics", documents: [{ id: "d3", filename: "physics.pdf", status: "ready", chunks: 3 }] as Course["documents"] });
    render(<LibraryMenu current="d2" courses={[course(), other]} documents={DOCS} onPick={vi.fn()} onNewCourse={vi.fn()} onDelete={del}>
      <span>chemistry.pdf</span></LibraryMenu>);
    const menu = openMenu();
    expect(within(menu).getAllByRole("menuitem").map((i) => i.textContent || i.getAttribute("aria-label"))).toEqual([
      "Life sciences2 PDFs", "biology.pdf", "Remove biology.pdf from Life sciences", "chemistry.pdf", "Remove chemistry.pdf from Life sciences",
      "Physics1 PDF", "New course…",
    ]);
    fireEvent.click(within(menu).getByRole("menuitem", { name: "Remove chemistry.pdf from Life sciences" }));
    expect(del).toHaveBeenCalledWith("d2", "c1");
  });
});

describe("course overview", () => {
  it("shows the stored progress and studies the whole course from one place", async () => {
    server();
    const edit = vi.fn();
    render(<CourseOverview course={course()} onEdit={edit} />);
    const tiles = await screen.findByText("Concepts mastered", { exact: false });
    const dl = tiles.closest("dl")!;
    expect(dl.textContent).toContain("50%");
    expect(dl.textContent).toContain("70%");
    expect(dl.textContent).toContain("(7 of 10)");
    expect(dl.textContent).toContain("Cards due (9 in review)3");
    expect(dl.textContent).toContain("80%");
    expect(screen.getByText("ATP")).toBeTruthy();                                           // the weakest concept
    expect(screen.getByRole("link", { name: "Ask the course" }).getAttribute("href")).toBe("/study?tab=chat&doc=c1");
    expect(screen.getByRole("link", { name: "Mock exam" }).getAttribute("href")).toBe("/study?tab=exam&doc=c1");
    expect(screen.getByText("3 concepts, 50% right")).toBeTruthy();
    expect(screen.getByText("Not studied yet")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Edit" })).toBeNull();                      // the header's "Edit course" does that
  });

  it("a weak concept opens a quiz on it, the cards due open the review, each tool says what it does", async () => {
    server();
    render(<CourseOverview course={course()} onEdit={vi.fn()} />);
    await screen.findByText("Concepts mastered", { exact: false });
    expect(screen.getByRole("link", { name: "ATP" }).getAttribute("href")).toBe("/study?tab=quiz&doc=c1&topic=ATP");
    expect(screen.getByRole("link", { name: "3 cards due: review them" }).getAttribute("href")).toBe("/study?tab=review&doc=c1");
    const quiz = screen.getByRole("link", { name: "Quiz" });
    expect(quiz.getAttribute("aria-describedby") && document.getElementById(quiz.getAttribute("aria-describedby")!)?.textContent).toBe("Questions across all of it");
    expect(screen.getByRole("progressbar", { name: "Concepts mastered" }).getAttribute("aria-valuenow")).toBe("50");
    expect(screen.getAllByRole("progressbar").some((m) => /right answers/.test(m.getAttribute("aria-label") ?? ""))).toBe(true);
  });

  it("an empty course asks for its first PDF: upload one, or pick from PDFs you have", () => {
    server();
    const edit = vi.fn(), upload = vi.fn();
    render(<CourseOverview course={course({ documents: [], ready: 0 })} onEdit={edit} onUpload={upload} hasOtherPdfs />);
    expect(screen.getByRole("heading", { name: "Add your PDFs" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Upload PDFs" }));
    expect(upload).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Pick from your PDFs" }));
    expect(edit).toHaveBeenCalled();
  });
});

describe("deleting a PDF (no confirm, Undo in the toast)", () => {
  it("a PDF that is also in another course only leaves this one; otherwise it moves to the Trash at once", async () => {
    const calls: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (req: Request) => {
      const path = new URL(req.url).pathname.replace("/api/v1", "");
      const method = req.method;
      calls.push(`${method} ${path}${method === "PUT" ? ` ${JSON.stringify((await req.json()).document_ids)}` : ""}`);
      if (method === "PUT") return json(200, course({ documents: [{ id: "d1", filename: "biology.pdf", status: "ready", chunks: 12 }] as Course["documents"] }));
      return json(200, { ok: true });
    }));
    const other = course({ id: "c2", name: "Physics", documents: [{ id: "d2", filename: "chemistry.pdf", status: "ready", chunks: 3 }] as Course["documents"] });
    useCourses.setState({ courses: [course(), other], loaded: true });
    const done = vi.fn();
    const { useDeleteDocument } = await import("./useDeleteDocument");
    let del!: ReturnType<typeof useDeleteDocument>;
    function Harness() { del = useDeleteDocument(done); return null; }
    render(<Harness />);

    await del({ id: "d2", filename: "chemistry.pdf" }, course());
    expect(done).toHaveBeenCalledWith("d2", false);
    expect(calls).toEqual(['PUT /courses/c1 ["d1"]']);
    expect(toasts.success).toHaveBeenLastCalledWith(expect.stringMatching(/Removed chemistry.pdf from Life sciences. It stays in Physics/),
      expect.objectContaining({ onUndo: expect.any(Function) }));
    expect(screen.queryByRole("alertdialog")).toBeNull();                       // nothing to confirm

    useCourses.setState({ courses: [course()], loaded: true });
    await del({ id: "d2", filename: "chemistry.pdf" }, course());
    expect(done).toHaveBeenLastCalledWith("d2", true);
    expect(calls).toContain("DELETE /documents/d2");
    expect(toasts.success).toHaveBeenLastCalledWith("chemistry.pdf moved to the Trash", expect.objectContaining({ onUndo: expect.any(Function) }));
  });
});
