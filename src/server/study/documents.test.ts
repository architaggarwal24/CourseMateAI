/** @vitest-environment node */
// Documents, search and courses on the Worker (Stage 4.2), end to end on a local D1 + R2, with Workers AI and
// Vectorize stood in by src/server/test/search-fakes.ts.
import { TERMS_VERSION } from "@/lib/legal";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as authRoute from "@/app/api/auth/[...all]/route";
import * as me from "@/app/api/v1/auth/me/route";
import * as deleteAccount from "@/app/api/v1/auth/delete-account/route";
import * as upload from "@/app/api/v1/upload/route";
import * as docs from "@/app/api/v1/documents/route";
import * as doc from "@/app/api/v1/documents/[id]/route";
import * as file from "@/app/api/v1/documents/[id]/file/route";
import * as pages from "@/app/api/v1/documents/[id]/pages/route";
import * as search from "@/app/api/v1/documents/[id]/search/route";
import * as courses from "@/app/api/v1/courses/route";
import * as course from "@/app/api/v1/courses/[id]/route";
import * as progress from "@/app/api/v1/courses/[id]/progress/route";
import * as usage from "@/app/api/v1/account/usage/route";
import * as chatStream from "@/app/api/v1/chat/stream/route";
import * as trashList from "@/app/api/v1/trash/route";
import * as trashItem from "@/app/api/v1/trash/[id]/route";
import * as restore from "@/app/api/v1/trash/[id]/restore/route";
import { setMailerForTests } from "../context";
import { setEnvForTests } from "../env";
import { setSearchForTests } from "../search";
import { Browser, fakeMailer, json, ORIGIN, SETTINGS } from "../test/auth-helpers";
import { localPlatform, type LocalPlatform } from "../test/platform";
import { fakeEmbedder, fakeVectors } from "../test/search-fakes";

let p: LocalPlatform;
let mail: ReturnType<typeof fakeMailer>;
let vectors: ReturnType<typeof fakeVectors>;
let ip = 10;

beforeEach(async () => {
  p = await localPlatform();
  setEnvForTests(p.env);
  mail = fakeMailer(true);
  setMailerForTests(mail);
  vectors = fakeVectors();
  setSearchForTests({ embedder: fakeEmbedder(), vectors });
  for (const [k, v] of Object.entries(SETTINGS)) vi.stubEnv(k, v as string);
}, 60_000);
afterEach(async () => {
  setEnvForTests(null);
  setMailerForTests(null);
  setSearchForTests(null);
  vi.unstubAllEnvs();
  vi.useRealTimers();
  await p?.dispose();
});

const params = <T,>(v: T) => ({ params: Promise.resolve(v) });

async function person(email: string, username: string): Promise<Browser> {
  const b = new Browser(`198.51.100.${ip++}`);
  await authRoute.POST(b.request("/api/auth/sign-up/email", { body: { email, password: "correct-horse-1", name: username, username, termsVersion: TERMS_VERSION } }));
  // verifying proves the mailbox only (security audit run 1): then sign in with the password
  await authRoute.POST(b.request("/api/auth/email-otp/verify-email", { body: { email, otp: mail.lastCode(email), password: "correct-horse-1" } }));
  b.keep(await authRoute.POST(b.request("/api/auth/sign-in/email", { body: { email, password: "correct-horse-1" } })));
  return b;
}

async function sha256(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  return [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))].map((x) => x.toString(16).padStart(2, "0")).join("");
}

const pdfBytes = (seed: string, size = 2048): Uint8Array<ArrayBuffer> => {
  const b = new Uint8Array(size);
  b.set(new TextEncoder().encode(`%PDF-1.7 ${seed}`));
  return b;
};

const BIOLOGY = [
  { page: 1, text: "Cell biology basics. The cell membrane controls what enters and leaves the cell." },
  { page: 2, text: "Mitochondria make ATP through cellular respiration. Respiration uses glucose and oxygen." },
  { page: 3, text: "Photosynthesis in chloroplasts turns light, water and carbon dioxide into glucose." },
];

/** The browser's whole upload: start, the file, the pages. */
async function uploadPdf(b: Browser, name: string, pageTexts = BIOLOGY, opts: { sessionId?: string; bytes?: Uint8Array<ArrayBuffer> } = {}) {
  const bytes = opts.bytes ?? pdfBytes(name);
  const start = await upload.POST(b.request("/api/v1/upload", {
    body: { filename: name, size: bytes.length, pages: pageTexts.length, file_hash: await sha256(bytes), session_id: opts.sessionId },
  }));
  const started = await json(start);
  if (start.status >= 400 || started.reused) return { start, started, id: started.session_id as string };
  const id = started.session_id as string;
  const put = await file.PUT(new Request(`${ORIGIN}/api/v1/documents/${id}/file`, {
    method: "PUT", headers: { cookie: b.header(), origin: ORIGIN, "content-type": "application/pdf", "content-length": String(bytes.length) },
    body: bytes, duplex: "half",
  } as RequestInit), params({ id }));
  expect(put.status).toBe(200);
  let last: Response | null = null;
  for (let i = 0; i < pageTexts.length; i += 2) {
    last = await pages.POST(b.request(`/api/v1/documents/${id}/pages`, { body: { pages: pageTexts.slice(i, i + 2), done: i + 2 >= pageTexts.length } }), params({ id }));
    expect(last.status).toBe(200);
  }
  return { start, started, id, done: await json(last!) };
}

describe("uploading", () => {
  it("start -> file -> pages: the document is ready, listed, searchable by page", async () => {
    const b = await person("owner@example.com", "boss");
    const { started, id, done } = await uploadPdf(b, "Cell Biology.pdf");
    expect(started).toMatchObject({ ok: true, reused: false, document: { status: "queued", filename: "Cell Biology.pdf" } });
    expect(done).toMatchObject({ id, status: "ready", chunks: 3, pdf_available: true, indexed_pages: 3 });
    expect(vectors.store.size).toBe(3);

    const list = await json(await docs.GET(b.request("/api/v1/documents")));
    expect(list.documents.map((d: { id: string }) => d.id)).toEqual([id]);
    const hits = await json(await search.GET(b.request(`/api/v1/documents/${id}/search?q=${encodeURIComponent("how do mitochondria make ATP")}&k=2`), params({ id })));
    expect(hits.passages[0]).toMatchObject({ page: 2, document: "Cell Biology.pdf" });
    expect(hits.passages[0].text).toMatch(/Mitochondria/);
  });

  it("Word, PowerPoint, Excel and text files: no file step, straight to their pages; only a PDF's file is stored", async () => {
    const b = await person("owner@example.com", "boss");
    const start = await json(await upload.POST(b.request("/api/v1/upload", { body: { filename: "Cells.pptx", size: 4096, pages: 2, file_hash: "e".repeat(64) } })));
    expect(start).toMatchObject({ ok: true, document: { status: "reading", filename: "Cells.pptx", pdf_available: false } });
    const id = start.session_id as string;
    const put = await file.PUT(new Request(`${ORIGIN}/api/v1/documents/${id}/file`, {
      method: "PUT", headers: { cookie: b.header(), origin: ORIGIN }, body: new Uint8Array(4096), duplex: "half",
    } as RequestInit), params({ id }));
    expect(put.status).toBe(409);
    const done = await json(await pages.POST(b.request(`/api/v1/documents/${id}/pages`, { body: { pages: [
      { page: 1, text: "Slide 1\nThe cell membrane controls what enters and leaves the cell." },
      { page: 2, text: "Slide 2\nMitochondria make ATP through cellular respiration." },
    ], done: true } }), params({ id })));
    expect(done).toMatchObject({ status: "ready", chunks: 2, pdf_available: false });
    for (const name of ["notes.docx", "marks.xlsx", "summary.md", "data.csv", "plain.txt"]) {
      const r = await upload.POST(b.request("/api/v1/upload", { body: { filename: name, size: 100, pages: 1, file_hash: "f".repeat(63) + name.length.toString(16).slice(-1) } }));
      expect(r.status, name).toBe(202);
    }
    const refused = await upload.POST(b.request("/api/v1/upload", { body: { filename: "old.doc", size: 100, pages: 1, file_hash: "a".repeat(64) } }));
    expect((await json(refused)).error).toMatchObject({ code: "invalid_file", message: "That kind of file can't be added: use PDF, Word, PowerPoint, Excel, text or photos." });
  });

  it("a document's indexed text is bounded: no page twice, no more pages than it declared, and a per-account ceiling (security audit run 1)", async () => {
    const b = await person("free@example.com", "freeuser");
    const start = await json(await upload.POST(b.request("/api/v1/upload", { body: { filename: "one.txt", size: 10, pages: 2, file_hash: "c".repeat(64) } })));
    const id = start.session_id as string;
    const send = (pgs: { page: number; text: string }[], done = false) => pages.POST(b.request(`/api/v1/documents/${id}/pages`, { body: { pages: pgs, done } }), params({ id }));
    const twice = await send([{ page: 1, text: "Cells make ATP." }, { page: 1, text: "Cells make ATP again." }]);
    expect(twice.status).toBe(400);
    expect((await send([{ page: 1, text: "Cells make ATP." }])).status).toBe(200);
    const again = await send([{ page: 1, text: "The same page sent again." }]);                       // page 1 is already in
    expect(again.status).toBe(409);
    const ready = await json(await send([{ page: 2, text: "Membranes control entry." }], true));
    expect(ready).toMatchObject({ status: "ready", pages: 2, indexed_pages: 2 });
    expect((await p.env.DB.prepare("SELECT COUNT(*) AS n FROM document_chunks WHERE document_id = ?").bind(id).first<{ n: number }>())?.n).toBe(2);
  });

  it("the per-account ceiling on indexed text counts what waits in the Trash too", async () => {
    vi.stubEnv("INDEX_CHUNKS_PER_DOCUMENT", "3");                                  // Free: 3 documents x 3 chunks
    const b = await person("free@example.com", "freeuser");
    const big = (n: number) => Array.from({ length: n }, (_, i) => ({ page: i + 1, text: `Page ${i + 1} about mitochondria and ATP.` }));
    const start = async (name: string, n: number) => (await json(await upload.POST(b.request("/api/v1/upload", { body: { filename: name, size: 10, pages: n, file_hash: name.length.toString(16).repeat(64).slice(0, 64) } })))).session_id as string;
    const a = await start("aa.txt", 6);
    expect((await pages.POST(b.request(`/api/v1/documents/${a}/pages`, { body: { pages: big(6), done: true } }), params({ id: a }))).status).toBe(200);
    await doc.DELETE(b.request(`/api/v1/documents/${a}`, { method: "DELETE" }), params({ id: a }));   // into the Trash, chunks kept
    const c = await start("ccc.txt", 6);
    const over = await pages.POST(b.request(`/api/v1/documents/${c}/pages`, { body: { pages: big(6), done: true } }), params({ id: c }));
    expect(over.status).toBe(403);
    expect((await json(over)).error.code).toBe("plan_limit");
  });

  it("the same file under the same id is reused; a changed file is checked against its fingerprint", async () => {
    const b = await person("owner@example.com", "boss");
    const { id } = await uploadPdf(b, "Bio.pdf");
    const again = await uploadPdf(b, "Bio.pdf", BIOLOGY, { sessionId: id });
    expect(again.started).toMatchObject({ reused: true, document: { status: "ready" } });

    const start = await json(await upload.POST(b.request("/api/v1/upload", { body: { filename: "x.pdf", size: 2048, pages: 1, file_hash: "a".repeat(64) } })));
    const put = await file.PUT(new Request(`${ORIGIN}/api/v1/documents/${start.session_id}/file`, {
      method: "PUT", headers: { cookie: b.header(), origin: ORIGIN }, body: pdfBytes("other"), duplex: "half",
    } as RequestInit), params({ id: start.session_id }));
    expect(put.status).toBe(400);
    expect((await json(put)).error.message).toMatch(/changed during the upload/);
  });

  it("a file that isn't really a PDF (no %PDF- header) is refused and not kept (AI security pass, control 06)", async () => {
    const b = await person("owner@example.com", "boss");
    const fake = new Uint8Array(2048);
    fake.set(new TextEncoder().encode("<html><script>alert(1)</script></html>"));
    const start = await json(await upload.POST(b.request("/api/v1/upload", { body: { filename: "notes.pdf", size: fake.length, pages: 1, file_hash: await sha256(fake) } })));
    const put = await file.PUT(new Request(`${ORIGIN}/api/v1/documents/${start.session_id}/file`, {
      method: "PUT", headers: { cookie: b.header(), origin: ORIGIN, "content-length": String(fake.length) }, body: fake, duplex: "half",
    } as RequestInit), params({ id: start.session_id }));
    expect(put.status).toBe(400);
    expect((await json(put)).error).toMatchObject({ code: "not_a_pdf" });
    expect(await p.env.FILES.list()).toMatchObject({ objects: [] });                 // nothing left in storage
  });

  it("a PDF with no text fails with the scanned-PDF message", async () => {
    const b = await person("owner@example.com", "boss");
    const { done } = await uploadPdf(b, "Scan.pdf", [{ page: 1, text: "   " }, { page: 2, text: "" }]);
    expect(done).toMatchObject({ status: "failed", chunks: 0 });
    expect(done.error).toMatch(/scanned or image-only/);
  });

  it("an upload left unfinished turns into failed after a while", async () => {
    const b = await person("owner@example.com", "boss");
    const bytes = pdfBytes("half");
    const s = await json(await upload.POST(b.request("/api/v1/upload", { body: { filename: "Half.pdf", size: bytes.length, pages: 2, file_hash: await sha256(bytes) } })));
    await p.env.DB.prepare("UPDATE documents SET updated_at = '2020-01-01T00:00:00Z' WHERE id = ?").bind(s.session_id).run();
    const got = await json(await doc.GET(b.request(`/api/v1/documents/${s.session_id}`), params({ id: s.session_id })));
    expect(got).toMatchObject({ status: "failed", error: expect.stringMatching(/stopped before it finished/) });
  });

  it("checks the plan: Free holds 3 documents of up to 10 MB", async () => {
    const b = await person("free@example.com", "free");
    for (const n of ["a", "b", "c"]) await uploadPdf(b, `${n}.pdf`);
    const fourth = await upload.POST(b.request("/api/v1/upload", { body: { filename: "d.pdf", size: 100, pages: 1, file_hash: "b".repeat(64) } }));
    expect(fourth.status).toBe(403);
    expect((await json(fourth)).error).toMatchObject({ code: "plan_limit", action: "plans", details: { limit: "documents", allowed: 3, upgrade_tier: "scholar" } });
    const u = await json(await usage.GET(b.request("/api/v1/account/usage")));
    expect(u.used.documents).toBe(3);

    const other = await person("free2@example.com", "free2");
    const big = await upload.POST(other.request("/api/v1/upload", { body: { filename: "big.pdf", size: 11 * 1024 * 1024, pages: 1, file_hash: "c".repeat(64) } }));
    expect((await json(big)).error.details).toMatchObject({ limit: "pdf_mb", allowed: 10 });
  });

  it("parallel uploads can't pass the plan's document count (security fix #11)", async () => {
    const b = await person("racer@example.com", "racer");
    for (const n of ["a", "b"]) await uploadPdf(b, `${n}.pdf`);
    const starts = await Promise.all(["1", "2", "3", "4", "5"].map((n) =>
      upload.POST(b.request("/api/v1/upload", { body: { filename: `${n}.pdf`, size: 100, pages: 1, file_hash: n.repeat(64) } }))));
    expect(starts.filter((r) => r.ok).length).toBeLessThanOrEqual(1);        // (a new upload answers 202)
    for (const r of starts) if (!r.ok) expect((await json(r)).error.code).toBe("plan_limit");
    const u = await json(await usage.GET(b.request("/api/v1/account/usage")));
    expect(u.used.documents).toBeLessThanOrEqual(3);
  });

  it("a new document id from the browser must be a UUID (it goes into the storage key; security fix #15)", async () => {
    const b = await person("ids@example.com", "ids");
    for (const bad of ["../7/secret", "a/b", "x".repeat(300)]) {
      const r = await upload.POST(b.request("/api/v1/upload", { body: { filename: "a.pdf", size: 100, pages: 1, file_hash: "d".repeat(64), session_id: bad } }));
      expect(r.status).toBe(400);
      expect((await json(r)).error.code).toBe("invalid_input");
    }
    const id = crypto.randomUUID();
    const ok = await upload.POST(b.request("/api/v1/upload", { body: { filename: "a.pdf", size: 100, pages: 1, file_hash: "d".repeat(64), session_id: id } }));
    expect((await json(ok)).session_id).toBe(id);
  });

  it("other people's documents look missing", async () => {
    const a = await person("owner@example.com", "boss");
    const { id } = await uploadPdf(a, "Mine.pdf");
    const b = await person("nosy@example.com", "nosy");
    expect((await doc.GET(b.request(`/api/v1/documents/${id}`), params({ id }))).status).toBe(404);
    expect((await doc.DELETE(b.request(`/api/v1/documents/${id}`, { method: "DELETE" }), params({ id }))).status).toBe(404);
  });
});

describe("the PDF viewer's file", () => {
  it("is a Sage feature, served whole or by byte range", async () => {
    const owner = await person("owner@example.com", "boss");
    const bytes = pdfBytes("viewer", 4096);
    const { id } = await uploadPdf(owner, "View.pdf", BIOLOGY, { bytes });
    const whole = await file.GET(owner.request(`/api/v1/documents/${id}/file`), params({ id }));
    expect(whole.status).toBe(200);
    expect(whole.headers.get("content-type")).toBe("application/pdf");
    expect(new Uint8Array(await whole.arrayBuffer()).length).toBe(4096);
    const part = await file.GET(owner.request(`/api/v1/documents/${id}/file`, { headers: { range: "bytes=0-9" } }), params({ id }));
    expect(part.status).toBe(206);
    expect(part.headers.get("content-range")).toBe("bytes 0-9/4096");
    expect(new TextDecoder().decode(await part.arrayBuffer())).toBe("%PDF-1.7 v");

    const free = await person("free@example.com", "free");
    const mine = await uploadPdf(free, "Free.pdf");
    const locked = await file.GET(free.request(`/api/v1/documents/${mine.id}/file`), params({ id: mine.id }));
    expect((await json(locked)).error).toMatchObject({ code: "feature_locked", details: { required_tier: "sage" } });
  });
});

describe("deleting", () => {
  it("deleting a PDF moves it to the Trash: gone from the library, restorable with its search index (data-loss 11)", async () => {
    const b = await person("owner@example.com", "boss");
    const { id } = await uploadPdf(b, "Gone.pdf");
    expect((await doc.DELETE(b.request(`/api/v1/documents/${id}`, { method: "DELETE" }), params({ id }))).status).toBe(200);
    expect((await json(await docs.GET(b.request("/api/v1/documents")))).documents).toEqual([]);
    expect((await doc.GET(b.request(`/api/v1/documents/${id}`), params({ id }))).status).toBe(404);
    expect(await p.env.DB.prepare("SELECT COUNT(*) AS n FROM document_chunks").first("n")).toBe(0);
    expect(vectors.store.size).toBe(3);                                                   // waiting with it
    const bin = await json(await trashList.GET(b.request("/api/v1/trash")));
    expect(bin).toMatchObject({ days: 30, items: [{ id, kind: "document", name: "Gone.pdf", days_left: 30, pages: 3 }] });

    expect((await restore.POST(b.request(`/api/v1/trash/${id}/restore`, { method: "POST" }), params({ id }))).status).toBe(200);
    expect((await json(await docs.GET(b.request("/api/v1/documents")))).documents.map((d: { id: string }) => d.id)).toEqual([id]);
    const hits = await json(await search.GET(b.request(`/api/v1/documents/${id}/search?q=${encodeURIComponent("mitochondria ATP")}&k=1`), params({ id })));
    expect(hits.passages[0].text).toMatch(/Mitochondria/);                                // searchable again at once
    expect((await json(await trashList.GET(b.request("/api/v1/trash")))).items).toEqual([]);
    const log = await p.env.DB.prepare("SELECT action, kind, item_name FROM deletion_log ORDER BY id").all();
    expect(log.results).toEqual([
      { action: "trashed", kind: "document", item_name: "Gone.pdf" },
      { action: "restored", kind: "document", item_name: "Gone.pdf" },
    ]);
  });

  it("deleted for good (by hand, or after 30 days), a PDF takes its file, chunks and vectors with it", async () => {
    const b = await person("owner@example.com", "boss");
    const one = (await uploadPdf(b, "One.pdf")).id;
    const two = (await uploadPdf(b, "Two.pdf")).id;
    for (const id of [one, two]) await doc.DELETE(b.request(`/api/v1/documents/${id}`, { method: "DELETE" }), params({ id }));
    expect((await trashItem.DELETE(b.request(`/api/v1/trash/${one}`, { method: "DELETE" }), params({ id: one }))).status).toBe(200);
    expect((await p.env.FILES.list()).objects).toHaveLength(1);
    await p.env.DB.prepare("UPDATE trash SET expires_at = '2000-01-01T00:00:00.000Z'").run();         // its 30 days are up
    expect((await json(await trashList.GET(b.request("/api/v1/trash")))).items).toEqual([]);
    expect(vectors.store.size).toBe(0);
    expect((await p.env.FILES.list()).objects).toHaveLength(0);
    expect(await p.env.DB.prepare("SELECT COUNT(*) AS n FROM trash_chunks").first("n")).toBe(0);
    const actions = (await p.env.DB.prepare("SELECT action FROM deletion_log ORDER BY id").all()).results.map((r) => r.action);
    expect(actions).toEqual(["trashed", "trashed", "purged", "expired"]);
    expect((await restore.POST(b.request(`/api/v1/trash/${one}/restore`, { method: "POST" }), params({ id: one }))).status).toBe(404);
  });

  it("deleted for good, a PDF takes what was made from it too, unless another copy of the file is still kept (audit run 2)", async () => {
    const b = await person("owner@example.com", "boss");
    const one = (await uploadPdf(b, "One.pdf")).id;
    const db = p.env.DB;
    const { user_id: uid, file_hash: hash } = (await db.prepare("SELECT user_id, file_hash FROM documents WHERE id = ?").bind(one).first<{ user_id: number; file_hash: string }>())!;
    const t = new Date().toISOString();
    const seed = () => db.batch([
      db.prepare("INSERT OR IGNORE INTO review_items (user_id, doc_hash, item_key, source, front, back, due, created_at, updated_at) VALUES (?, ?, 'k', 'flashcard', 'f', 'b', ?, ?, ?)").bind(uid, hash, t, t, t),
      db.prepare("INSERT OR IGNORE INTO concept_mastery (user_id, doc_hash, concept_key, concept, seen, last_seen_at) VALUES (?, ?, 'c', 'c', 1, ?)").bind(uid, hash, t),
      db.prepare("INSERT OR IGNORE INTO missed_questions (user_id, doc_hash, text_key, concept_key, concept, source, question, correct_answer, missed_at) VALUES (?, ?, 'q', 'c', 'c', 'quiz', 'q', 'a', ?)").bind(uid, hash, t),
    ]);
    const left = async () => Number(await db.prepare("SELECT (SELECT count(*) FROM review_items WHERE doc_hash = ?1) + (SELECT count(*) FROM concept_mastery WHERE doc_hash = ?1) + (SELECT count(*) FROM missed_questions WHERE doc_hash = ?1) AS n").bind(hash).first("n"));
    await seed();
    // the same file also in a second document: deleting the first keeps the shared study data
    const twin = (await uploadPdf(b, "One.pdf", BIOLOGY, { sessionId: crypto.randomUUID() })).id;
    await doc.DELETE(b.request(`/api/v1/documents/${one}`, { method: "DELETE" }), params({ id: one }));
    await trashItem.DELETE(b.request(`/api/v1/trash/${one}`, { method: "DELETE" }), params({ id: one }));
    expect(await left()).toBe(3);
    await doc.DELETE(b.request(`/api/v1/documents/${twin}`, { method: "DELETE" }), params({ id: twin }));
    await trashItem.DELETE(b.request(`/api/v1/trash/${twin}`, { method: "DELETE" }), params({ id: twin }));
    expect(await left()).toBe(0);
  });

  it("an id waiting in the Trash can't be used for a new upload (audit run 2)", async () => {
    const b = await person("owner@example.com", "boss");
    const id = (await uploadPdf(b, "One.pdf")).id;
    await doc.DELETE(b.request(`/api/v1/documents/${id}`, { method: "DELETE" }), params({ id }));
    const again = await uploadPdf(b, "Other.pdf", BIOLOGY, { sessionId: id });
    expect(again.start.status).toBe(409);
    expect((await restore.POST(b.request(`/api/v1/trash/${id}/restore`, { method: "POST" }), params({ id }))).status).toBe(200);
  });

  it("parallel restores can't pass the plan's document count either (security audit run 1)", async () => {
    const b = await person("free@example.com", "freeuser");
    const ids: string[] = [];
    for (let round = 0; round < 2; round++) {
      const batch = [];
      for (let i = 0; i < 3; i++) batch.push((await uploadPdf(b, `r${round}-${i}.pdf`)).id);
      for (const id of batch) await doc.DELETE(b.request(`/api/v1/documents/${id}`, { method: "DELETE" }), params({ id }));
      ids.push(...batch);
    }
    const tries = await Promise.all(ids.map((id) => restore.POST(b.request(`/api/v1/trash/${id}/restore`, { body: {} }), params({ id }))));
    const n = (await json(await docs.GET(b.request("/api/v1/documents")))).documents.length;
    expect(n).toBeLessThanOrEqual(3);
    expect(tries.filter((r) => r.status === 200).length).toBe(n);
    const waiting = (await json(await trashList.GET(b.request("/api/v1/trash")))).items.length;
    expect(waiting + n).toBe(6);                                                   // nothing lost: the rest wait in the Trash
  });

  it("only you can see, restore or empty your Trash; a restore still respects the plan's document count", async () => {
    const b = await person("owner@example.com", "boss");
    const other = await person("other@example.com", "other");
    const { id } = await uploadPdf(b, "Mine.pdf");
    await doc.DELETE(b.request(`/api/v1/documents/${id}`, { method: "DELETE" }), params({ id }));
    expect((await json(await trashList.GET(other.request("/api/v1/trash")))).items).toEqual([]);
    expect((await restore.POST(other.request(`/api/v1/trash/${id}/restore`, { method: "POST" }), params({ id }))).status).toBe(404);
    expect((await trashItem.DELETE(other.request(`/api/v1/trash/${id}`, { method: "DELETE" }), params({ id }))).status).toBe(404);
    expect((await json(await trashList.GET(b.request("/api/v1/trash")))).items).toHaveLength(1);       // untouched
  });

  it("deleting the account needs DELETE typed (checked on the server) and removes every file, in the Trash too", async () => {
    const b = await person("leaver@example.com", "leaver");
    await uploadPdf(b, "One.pdf");
    const { id } = await uploadPdf(b, "Two.pdf");
    await doc.DELETE(b.request(`/api/v1/documents/${id}`, { method: "DELETE" }), params({ id }));
    const refused = await deleteAccount.DELETE(b.request("/api/v1/auth/delete-account", { method: "DELETE", body: { password: "correct-horse-1" } }));
    expect(refused.status).toBe(400);
    expect((await json(refused)).error).toMatchObject({ code: "confirm_required" });
    expect((await deleteAccount.DELETE(b.request("/api/v1/auth/delete-account", { method: "DELETE", body: { password: "correct-horse-1", confirm: "DELETE" } }))).status).toBe(200);
    expect(vectors.store.size).toBe(0);
    expect((await p.env.FILES.list()).objects).toHaveLength(0);
    expect((await me.GET(b.request("/api/v1/auth/me"))).status).toBe(401);
    const last = await p.env.DB.prepare("SELECT action, kind, item_name FROM deletion_log ORDER BY id DESC LIMIT 1").first();
    expect(last).toEqual({ action: "account_deleted", kind: "account", item_name: null });          // no name kept
  });
});

describe("courses", () => {
  const CHEM = [
    { page: 1, text: "Organic chemistry studies carbon compounds such as alkanes and alkenes." },
    { page: 2, text: "Benzene rings are aromatic and very stable carbon structures." },
  ];

  it("are on every plan: Free holds one course (round 7: Study works inside a course)", async () => {
    const b = await person("free@example.com", "free");
    expect((await json(await courses.GET(b.request("/api/v1/courses")))).courses).toEqual([]);
    const first = await courses.POST(b.request("/api/v1/courses", { body: { name: "Biology" } }));
    expect(first.status).toBe(200);
    const second = await courses.POST(b.request("/api/v1/courses", { body: { name: "Chemistry" } }));
    expect((await json(second)).error).toMatchObject({ code: "plan_limit", details: { limit: "courses", allowed: 1 } });
  });

  it("a deleted course waits in the Trash with its list of PDFs; a PDF deleted and restored rejoins it", async () => {
    const b = await person("owner@example.com", "boss");
    const bio = await uploadPdf(b, "Biology.pdf");
    const made = await json(await courses.POST(b.request("/api/v1/courses", { body: { name: "Life", document_ids: [bio.id] } })));
    // a PDF out and back: it rejoins the course it was in
    await doc.DELETE(b.request(`/api/v1/documents/${bio.id}`, { method: "DELETE" }), params({ id: bio.id }));
    expect((await json(await course.GET(b.request(`/api/v1/courses/${made.id}`), params({ id: made.id })))).documents).toEqual([]);
    expect(await json(await restore.POST(b.request(`/api/v1/trash/${bio.id}/restore`, { method: "POST" }), params({ id: bio.id })))).toMatchObject({ kind: "document", courses: 1 });
    expect((await json(await course.GET(b.request(`/api/v1/courses/${made.id}`), params({ id: made.id })))).documents).toMatchObject([{ id: bio.id }]);
    // the course out and back: its PDFs never left the library, and it holds them again
    expect((await course.DELETE(b.request(`/api/v1/courses/${made.id}`, { method: "DELETE" }), params({ id: made.id }))).status).toBe(200);
    expect((await json(await courses.GET(b.request("/api/v1/courses")))).courses).toEqual([]);
    expect((await json(await docs.GET(b.request("/api/v1/documents")))).documents).toHaveLength(1);
    expect((await json(await trashList.GET(b.request("/api/v1/trash")))).items).toMatchObject([{ id: made.id, kind: "course", name: "Life", documents: 1 }]);
    expect(await json(await restore.POST(b.request(`/api/v1/trash/${made.id}/restore`, { method: "POST" }), params({ id: made.id })))).toMatchObject({ kind: "course", documents: 1 });
    expect((await json(await course.GET(b.request(`/api/v1/courses/${made.id}`), params({ id: made.id })))).documents).toMatchObject([{ id: bio.id }]);
  });

  it("a PDF uploaded inside a course joins it; someone else's course is refused", async () => {
    const b = await person("free@example.com", "free");
    const c = await json(await courses.POST(b.request("/api/v1/courses", { body: { name: "Biology" } })));
    const bytes = pdfBytes("in-course");
    const start = await upload.POST(b.request("/api/v1/upload", { body: { filename: "Cells.pdf", size: bytes.length, pages: 1, file_hash: await sha256(bytes), course_id: c.id } }));
    const started = await json(start);
    expect(started.course_id).toBe(c.id);
    const list = await json(await courses.GET(b.request("/api/v1/courses")));
    expect(list.courses[0].documents.map((d: { id: string }) => d.id)).toEqual([started.session_id]);

    const other = await person("other@example.com", "other");
    const bad = await upload.POST(other.request("/api/v1/upload", { body: { filename: "x.pdf", size: 10, pages: 1, file_hash: "e".repeat(64), course_id: c.id } }));
    expect((await json(bad)).error.code).toBe("course_not_found");
  });

  it("a search index that can't be written stops the upload with a clear 503, and the course says why it's empty", async () => {
    const b = await person("free@example.com", "free");
    const c = await json(await courses.POST(b.request("/api/v1/courses", { body: { name: "Machine Learning" } })));
    const ask = async () => json(await chatStream.POST(b.request("/api/v1/chat/stream", { body: { question: "explain clustering", session_id: c.id } })));
    expect((await ask()).error.message).toMatch(/no PDFs yet/);

    vectors.upsert = async () => { throw new Error("Binding VECTORS needs to be run remotely"); };
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const bytes = pdfBytes("ml");
    const s = await json(await upload.POST(b.request("/api/v1/upload", { body: { filename: "ML.pdf", size: bytes.length, pages: 1, file_hash: await sha256(bytes), course_id: c.id } })));
    const id = s.session_id as string;
    await file.PUT(new Request(`${ORIGIN}/api/v1/documents/${id}/file`, {
      method: "PUT", headers: { cookie: b.header(), origin: ORIGIN, "content-type": "application/pdf", "content-length": String(bytes.length) },
      body: bytes, duplex: "half",
    } as RequestInit), params({ id }));
    const res = await pages.POST(b.request(`/api/v1/documents/${id}/pages`, { body: { pages: [BIOLOGY[0]], done: true } }), params({ id }));
    expect(res.status).toBe(503);
    expect((await json(res)).error).toMatchObject({ code: "search_unavailable", action: "retry" });
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();

    expect(await ask()).toMatchObject({ error: { code: "course_empty", message: expect.stringMatching(/still being processed/) } });
    await p.env.DB.prepare("UPDATE documents SET updated_at = '2020-01-01T00:00:00Z' WHERE id = ?").bind(id).run();
    expect((await ask()).error.message).toMatch(/None of this course's PDFs could be read/);
  });

  it("a bare name the embedding model misses is still found by its words (DBSCAN), and counts as covered", async () => {
    const b = await person("owner@example.com", "boss");
    const ML = [
      { page: 1, text: "Introduction to unsupervised learning. Clustering groups similar points without labels." },
      { page: 2, text: "Hierarchical clustering builds a dendrogram. Advantages: no need to choose the number of clusters." },
      { page: 3, text: "DBSCAN (Density-Based Spatial Clustering of Applications with Noise) finds clusters of arbitrary shape. A core point has at least MinPts neighbours within Eps." },
    ];
    const { id } = await uploadPdf(b, "unit 1.pdf", ML);
    // an embedder that understands nothing: every text points somewhere unrelated
    setSearchForTests({ embedder: { model: "m", async embed(texts) { return texts.map((t) => {
      const v = new Array(512).fill(0); for (let i = 0; i < 8; i++) v[(t.length * 31 + i * 97) % 512] = 1; return v;
    }); } }, vectors });
    const { searchPassages, searchDeps } = await import("../search");
    const { getDb } = await import("../db");
    const found = await searchPassages(getDb(p.env.DB), searchDeps(p.env)!, [{ id, name: "unit 1.pdf" }], "dbscan", 3);
    expect(found[0]).toMatchObject({ page: 3 });
    expect(found[0].score).toBeGreaterThanOrEqual(0.45);                  // over the "covered" line: the tutor cites it
    const two = await searchPassages(getDb(p.env.DB), searchDeps(p.env)!, [{ id, name: "unit 1.pdf" }], "advantages of hierarchical clustering", 3);
    expect(two[0]).toMatchObject({ page: 2 });
  });

  it("PDFs from before courses were needed are gathered into a first course, once", async () => {
    const b = await person("old@example.com", "oldie");
    const a = await uploadPdf(b, "A.pdf");
    const z = await uploadPdf(b, "B.pdf", BIOLOGY, { bytes: pdfBytes("other") });
    const [one, two] = await Promise.all([courses.GET(b.request("/api/v1/courses")), courses.GET(b.request("/api/v1/courses"))]);
    for (const r of [one, two]) {
      const got = await json(r);
      expect(got.courses).toHaveLength(1);
      expect(got.courses[0]).toMatchObject({ name: "My PDFs" });
      expect(new Set(got.courses[0].documents.map((d: { id: string }) => d.id))).toEqual(new Set([a.id, z.id]));
    }
  });

  it("group documents; the course id works as a document; search hears every relevant document", async () => {
    const b = await person("owner@example.com", "boss");
    const bio = await uploadPdf(b, "Biology.pdf");
    const chem = await uploadPdf(b, "Chemistry.pdf", CHEM);
    const made = await json(await courses.POST(b.request("/api/v1/courses", { body: { name: "  Life   sciences ", document_ids: [bio.id, chem.id] } })));
    expect(made).toMatchObject({ name: "Life sciences", ready: 2, documents: [{ id: bio.id }, { id: chem.id }] });

    const asDoc = await json(await doc.GET(b.request(`/api/v1/documents/${made.id}`), params({ id: made.id })));
    expect(asDoc).toMatchObject({ kind: "course", status: "ready", file_hash: `course:${made.id}`, chunks: 5, documents: [bio.id, chem.id] });

    const hits = await json(await search.GET(b.request(`/api/v1/documents/${made.id}/search?q=${encodeURIComponent("glucose and carbon compounds")}&k=3`), params({ id: made.id })));
    expect(new Set(hits.passages.map((x: { document: string }) => x.document))).toEqual(new Set(["Biology.pdf", "Chemistry.pdf"]));

    const listed = await json(await docs.GET(b.request("/api/v1/documents")));
    expect(listed.documents.every((d: { pinned: boolean }) => d.pinned)).toBe(true);

    const reordered = await json(await course.PUT(b.request(`/api/v1/courses/${made.id}`, { method: "PUT", body: { document_ids: [chem.id] } }), params({ id: made.id })));
    expect(reordered.documents.map((d: { id: string }) => d.id)).toEqual([chem.id]);
    const prog = await json(await progress.GET(b.request(`/api/v1/courses/${made.id}/progress`), params({ id: made.id })));
    expect(prog).toMatchObject({ course_id: made.id, mastery: 0, documents: [{ id: chem.id }] });

    expect((await course.DELETE(b.request(`/api/v1/courses/${made.id}`, { method: "DELETE" }), params({ id: made.id }))).status).toBe(200);
    expect((await json(await docs.GET(b.request("/api/v1/documents")))).documents).toHaveLength(2);    // the documents stay
  });

  it("only take the user's own documents, need a name, and count against the plan", async () => {
    const owner = await person("owner@example.com", "boss");
    const other = await person("other@example.com", "other");
    const theirs = await uploadPdf(other, "Theirs.pdf");
    const r = await courses.POST(owner.request("/api/v1/courses", { body: { name: "X", document_ids: [theirs.id] } }));
    expect((await json(r)).error.code).toBe("document_not_found");
    expect((await json(await courses.POST(owner.request("/api/v1/courses", { body: { name: "   " } })))).error.details.field).toBe("name");
    const u = await json(await usage.GET(owner.request("/api/v1/account/usage")));
    expect(u.used.courses).toBe(0);
  });
});
