/** @vitest-environment node */
// Security audit run 3: a re-upload (POST /upload, same session_id, new file_hash) while a page batch of that document
// is still embedding is refused, so the batch's vectors stay inside the counted range and delete-forever removes them.
// (Before: the reset purged and zeroed the count under the batch, and ~2,000 vectors a cycle were left behind.)
// Fake embedder and in-memory Vectorize; one free test account; one fixed interleaving.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as upload from "@/app/api/v1/upload/route";
import * as pagesRoute from "@/app/api/v1/documents/[id]/pages/route";
import * as docRoute from "@/app/api/v1/documents/[id]/route";
import * as trashOne from "@/app/api/v1/trash/[id]/route";
import { setMailerForTests } from "../context";
import { setEnvForTests } from "../env";
import { setSearchForTests } from "../search";
import { type Browser, fakeMailer, json, SETTINGS } from "../test/auth-helpers";
import { localPlatform, type LocalPlatform } from "../test/platform";
import { fakeEmbedder, fakeVectors } from "../test/search-fakes";
import { params, person } from "../test/flows";

let p: LocalPlatform;
let mail: ReturnType<typeof fakeMailer>;
let vectors: ReturnType<typeof fakeVectors>;
let bigReached: () => void = () => {};
let releaseBig: () => void = () => {};

beforeEach(async () => {
  p = await localPlatform();
  setEnvForTests(p.env);
  mail = fakeMailer(true);
  setMailerForTests(mail);
  const base = fakeEmbedder();
  vectors = fakeVectors();
  setSearchForTests({
    embedder: {
      model: base.model,
      async embed(texts: string[]) {
        if (texts.length > 100) { bigReached(); await new Promise<void>((r) => { releaseBig = r; }); }
        return base.embed(texts);
      },
    },
    vectors,
  });
  for (const [k, v] of Object.entries(SETTINGS)) vi.stubEnv(k, v as string);
}, 60_000);
afterEach(async () => {
  setEnvForTests(null); setMailerForTests(null); setSearchForTests(null);
  vi.unstubAllEnvs();
  await p?.dispose();
});

const post = (b: Browser, path: string, body: unknown) => b.request(path, { body });
const words = (seed: number) => Array.from({ length: 6000 }, (_, i) => `w${seed}x${i % 997}`).join(" ").slice(0, 40_000);
const docVectors = (id: string) => [...vectors.store.keys()].filter((k) => k.startsWith(`${id}:`)).length;

async function cycle(b: Browser, k: number) {
  const started = await json(await upload.POST(post(b, "/api/v1/upload", { filename: `notes-${k}.txt`, size: 10, pages: 41, file_hash: `${k}`.padStart(64, "a") })));
  const id = started.session_id as string;
  const big = Array.from({ length: 40 }, (_, i) => ({ page: i + 2, text: words(k * 100 + i) }));
  const reached = new Promise<void>((r) => { bigReached = r; });
  const bigReq = pagesRoute.POST(post(b, `/api/v1/documents/${id}/pages`, { pages: big }), params({ id }));
  await reached;                                                       // big claimed its range and is embedding
  const claimed = await p.env.DB.prepare("SELECT chunks FROM documents WHERE id = ?").bind(id).first<number>("chunks");
  // the same document id, a different file: startUpload purges and resets chunks to 0
  const re = await upload.POST(post(b, "/api/v1/upload", { filename: `notes-${k}.txt`, size: 10, pages: 1, file_hash: `${k}`.padStart(64, "b"), session_id: id }));
  releaseBig();
  const bigRes = await bigReq;
  const small = await pagesRoute.POST(post(b, `/api/v1/documents/${id}/pages`, { pages: [{ page: 1, text: "one short page" }], done: true }), params({ id }));
  const row = await p.env.DB.prepare("SELECT status, chunks, indexed_pages FROM documents WHERE id = ?").bind(id).first();
  const chunkRows = await p.env.DB.prepare("SELECT count(*) AS n FROM document_chunks WHERE document_id = ?").bind(id).first<number>("n");
  const live = docVectors(id);
  const del = await docRoute.DELETE(b.request(`/api/v1/documents/${id}`, { method: "DELETE" }), params({ id }));
  const forever = await trashOne.DELETE(b.request(`/api/v1/trash/${id}`, { method: "DELETE" }), params({ id }));
  const left = docVectors(id);
  const d1 = await p.env.DB.prepare("SELECT (SELECT count(*) FROM documents WHERE id = ?1) AS docs, (SELECT count(*) FROM trash WHERE id = ?1) AS trash, (SELECT count(*) FROM trash_chunks WHERE document_id = ?1) AS trash_chunks").bind(id).first();
  const line = { cycle: k, claimed_chunks_during_embed: claimed, reupload: re.status, big: bigRes.status, small: small.status, row, chunk_rows_in_d1: chunkRows,
    vectors_while_live: live, delete: del.status, delete_forever: forever.status, d1_after: d1, vectors_left_after_delete_forever: left, store_total: vectors.store.size };
  return line;
}

describe("a re-upload during a page batch", () => {
  it("is refused while the batch indexes; nothing is left in the index after delete-forever", async () => {
    const b = await person(mail, "free@example.com", "free");
    for (let k = 1; k <= 2; k++) {
      const l = await cycle(b, k);
      expect(l.claimed_chunks_during_embed).toBeGreaterThan(1000);
      expect(l.reupload).toBe(409);
      expect(l.big).toBe(200);
      expect(l.vectors_left_after_delete_forever).toBe(0);
    }
    expect(vectors.store.size).toBe(0);
  }, 200_000);
});
