import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";

vi.mock("@/lib/study/read-file", () => ({
  readDocument: vi.fn(async () => ({ pageCount: 1, pages: [{ page: 1, text: "Cells." }], hash: "a".repeat(64), textChars: 6 })),
}));
vi.mock("@/lib/study/upload", async (orig) => ({
  ...(await orig<typeof import("@/lib/study/upload")>()),
  sendUpload: vi.fn(() => new Promise(() => {})),          // the file and pages: followed here by polling instead
}));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { user_id: 1 } }) }));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { toast } from "@/lib/toast";
import FileUploader from "@/components/pdf/FileUploader";
import { stopDocumentPolling, useDocumentStore } from "@/hooks/useDocuments";
import type { DocumentInfo } from "@/lib/study/documents";

const doc = (status: DocumentInfo["status"], extra: Partial<DocumentInfo> = {}): DocumentInfo => ({
  id: "s1", filename: "notes.pdf", file_hash: "h", status, error: null, chunks: null,
  embedding_model: null, created_at: "t", last_used_at: "t", ...extra,
});
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

/** Server stub: `list` is what GET /documents returns, `statuses` the successive GET /documents/s1 answers. */
function server(list: DocumentInfo[], statuses: DocumentInfo[] = []) {
  const queue = [...statuses];
  vi.stubGlobal("fetch", vi.fn(async (req: Request) => {
    const { pathname } = new URL(req.url);
    if (pathname === "/api/v1/documents") return json(200, { documents: list });
    if (pathname === "/api/v1/upload") return json(202, { ok: true, message: "m", session_id: "s1", reused: false, document: doc("queued") });
    if (pathname === "/api/v1/documents/s1") return json(200, queue.shift() ?? statuses[statuses.length - 1]);
    throw new Error(`unexpected ${pathname}`);
  }));
}
const settle = () => act(async () => { await vi.advanceTimersByTimeAsync(0); });
const tick = () => act(async () => { await vi.advanceTimersByTimeAsync(1000); });

beforeEach(() => {
  vi.useFakeTimers();
  useDocumentStore.getState().clearDocuments();
  vi.mocked(toast.success).mockClear();
  vi.mocked(toast.error).mockClear();
});
afterEach(() => {
  cleanup();
  stopDocumentPolling();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("FileUploader", () => {
  it("offers an upload when the server has no document, and follows the stages after choosing a file", async () => {
    server([], [doc("reading"), doc("indexing"), doc("ready", { chunks: 9 })]);
    const { container } = render(<FileUploader sessionId="s1" />);
    expect(screen.getByText("Checking…")).toBeTruthy();            // not offered until the server has been asked
    await settle();
    expect(screen.getByText("Upload PDF")).toBeTruthy();

    const input = container.querySelector("input[type=file]") as HTMLInputElement;
    await act(async () => { fireEvent.change(input, { target: { files: [new File(["%PDF-1.4"], "notes.pdf", { type: "application/pdf" })] } }); });
    const status = () => screen.getByRole("status").textContent;
    expect(status()).toContain("Queued");                            // shown the moment the upload is accepted

    await tick(); expect(status()).toContain("Reading PDF");
    await tick(); expect(status()).toContain("Indexing");
    await tick();
    expect(screen.queryByRole("status")).toBeNull();                 // the stage tracker is gone...
    expect(screen.getByText("notes.pdf")).toBeTruthy();              // ...replaced by the finished file
    expect(screen.getByLabelText("Replace PDF")).toBeTruthy();
    expect(toast.success).toHaveBeenCalledWith("notes.pdf is ready to study");
  });

  it("shows a document that is already ready on the server after a reload (no client-side memory involved)", async () => {
    server([doc("ready", { filename: "lecture.pdf" })]);
    render(<FileUploader sessionId="s1" />);
    await settle();
    expect(screen.getByText("lecture.pdf")).toBeTruthy();
    expect(screen.queryByText("Upload PDF")).toBeNull();
    expect(toast.success).not.toHaveBeenCalled();                    // nothing was processed in front of the user
  });

  it("resumes the stage display for a document still being processed on the server", async () => {
    server([doc("indexing")], [doc("ready")]);
    render(<FileUploader sessionId="s1" />);
    await settle();
    expect(within(screen.getByRole("status")).getByText("Indexing…")).toBeTruthy();
    await tick();
    expect(screen.queryByRole("status")).toBeNull();
    expect(toast.success).toHaveBeenCalledWith("notes.pdf is ready to study");
  });

  it("shows why processing failed and lets the user try again", async () => {
    server([doc("failed", { error: "No readable text was found in this PDF." })]);
    render(<FileUploader sessionId="s1" />);
    await settle();
    expect(screen.getByRole("alert").textContent).toContain("No readable text was found in this PDF.");
    expect(screen.getByText("Try again")).toBeTruthy();
  });

  it("a list that didn't load can be asked for again", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json(500, { error: { code: "internal", message: "down", action: "retry", details: null } })));
    render(<FileUploader sessionId="s1" />);
    await settle();
    server([doc("ready")]);
    fireEvent.click(screen.getByRole("button", { name: "Load my documents again" }));
    await settle();
    expect(screen.getByText("notes.pdf")).toBeTruthy();
  });

  it("a file dropped on its button is uploaded once", async () => {
    server([], [doc("reading")]);
    render(<FileUploader sessionId="s1" />);
    await settle();
    const file = new File(["%PDF-1.4"], "notes.pdf", { type: "application/pdf" });
    await act(async () => { fireEvent.drop(screen.getByRole("button", { name: /Upload PDF/ }), { dataTransfer: { files: [file], types: ["Files"] } }); });
    expect(vi.mocked(fetch).mock.calls.filter(([r]) => (r as Request).url.endsWith("/upload"))).toHaveLength(1);
  });

  it("announces a failure it watched happen", async () => {
    server([doc("reading")], [doc("failed", { error: "No readable text was found." })]);
    render(<FileUploader sessionId="s1" />);
    await settle();
    await tick();
    expect(toast.error).toHaveBeenCalledWith("No readable text was found.");
  });
});
