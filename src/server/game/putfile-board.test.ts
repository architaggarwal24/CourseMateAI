/** @vitest-environment node */
// Security audit run 3: a re-upload during a PDF's file PUT can't leave pdf_stored on a hash the server never checked
// (putFile commits only if the row still names the file it hashed), so a claimed hash never opens another PDF's board.
// Setup as in arena-boards.test.ts: local D1/R2, scripted models, test accounts.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as battles from "@/app/api/v1/arena/battles/route";
import * as battleOne from "@/app/api/v1/arena/battles/[id]/route";
import * as question from "@/app/api/v1/arena/battles/[id]/question/route";
import * as answerRoute from "@/app/api/v1/arena/battles/[id]/answer/route";
import * as board from "@/app/api/v1/arena/leaderboard/route";
import * as upload from "@/app/api/v1/upload/route";
import * as pagesRoute from "@/app/api/v1/documents/[id]/pages/route";
import * as fileRoute from "@/app/api/v1/documents/[id]/file/route";
import { setMailerForTests } from "../context";
import { setEnvForTests, settleBackground, trackBackgroundForTests } from "../env";
import { setSearchForTests } from "../search";
import { setLlmFactoryForTests, type ChatMessage } from "../ai/run";
import { type Browser, fakeMailer, json, SETTINGS } from "../test/auth-helpers";
import { ORIGIN } from "../test/auth-helpers";
import { sha256 } from "../test/flows";
import { localPlatform, type LocalPlatform } from "../test/platform";
import { fakeEmbedder, fakeVectors } from "../test/search-fakes";
import { AI_ENV, fakeLlms } from "../test/ai-fakes";
import { params, person, uploadPdf } from "../test/flows";

let p: LocalPlatform;
let mail: ReturnType<typeof fakeMailer>;
let n = 0;
const BIO = [
  { page: 1, text: "Cell biology basics. The cell membrane controls what enters and leaves the cell. Membrane proteins move ions across the membrane." },
  { page: 2, text: "Mitochondria make ATP through cellular respiration. Respiration uses glucose and oxygen and releases carbon dioxide and water." },
];
const TIERS = ["easy", "medium", "hard"];
function script(m: ChatMessage[]) {
  const all = m.map((x) => x.content).join("\n");
  if (all.includes("battle game")) {
    const asked = Number(/Questions to generate: (\d+)/.exec(all)?.[1] ?? 6);
    return JSON.stringify({ questions: Array.from({ length: asked }, (_, i) => {
      n++;
      return { question: `Battle question ${n}?`, options: ["ATP", "DNA", "RNA", "Fat"], correct_answer: "ATP", explanation: "Energy.", concept: `concept ${n}`, difficulty: TIERS[i % 3] };
    }) });
  }
  if (all.includes("boss dialogue")) return JSON.stringify({ title: "Lord of Respiration", attack_names: ["ATP Burst", "Krebs Cycle"], hit_taunts: ["Ow."] });
  return "ok";
}

beforeEach(async () => {
  p = await localPlatform();
  setEnvForTests(p.env);
  mail = fakeMailer(true);
  setMailerForTests(mail);
  setSearchForTests({ embedder: fakeEmbedder(), vectors: fakeVectors() });
  trackBackgroundForTests(true);
  for (const [k, v] of Object.entries({ ...SETTINGS, ...AI_ENV })) vi.stubEnv(k, v as string);
  setLlmFactoryForTests(fakeLlms({ "*": script }).factory);
}, 60_000);
afterEach(async () => {
  await settleBackground();
  trackBackgroundForTests(false);
  setEnvForTests(null); setMailerForTests(null); setSearchForTests(null); setLlmFactoryForTests(null);
  vi.unstubAllEnvs();
  await p?.dispose();
});

const post = (b: Browser, path: string, body: unknown = {}) => b.request(path, { body });
const db = () => p.env.DB;
const ask = async (b: Browser, battle: string) => json(await question.GET(b.request(`/api/v1/arena/battles/${battle}/question`), params({ id: battle })));
const reply = async (b: Browser, battle: string, qid: number, answer: string) =>
  json(await answerRoute.POST(post(b, `/api/v1/arena/battles/${battle}/answer`, { question_id: qid, answer }), params({ id: battle })));

/** Win a battle the way the repository's own arena test does (boss HP lowered on the last answer). */
async function win(b: Browser, battleId: string) {
  await db().prepare("UPDATE arena_battles SET boss_json = json_set(boss_json, '$.current_hp', 999, '$.max_hp', 999), boss_hp = 999, boss_max_hp = 999 WHERE id = ?").bind(battleId).run();
  for (let i = 0; i < 5; i++) {
    const q = await ask(b, battleId);
    if (i === 4) await db().prepare("UPDATE arena_battles SET boss_json = json_set(boss_json, '$.current_hp', 1), boss_hp = 1, shield = 0 WHERE id = ?").bind(battleId).run();
    const r = await reply(b, battleId, q.question.id, "ATP");
    if (r.battle.status !== "active") break;
  }
  const done = await json(await battleOne.GET(b.request(`/api/v1/arena/battles/${battleId}`), params({ id: battleId })));
  return done.battle.status as string;
}

const BIO_HASH = async (id: string) => (await db().prepare("SELECT file_hash FROM documents WHERE id = ?").bind(id).first<{ file_hash: string }>())!.file_hash;


describe("putFile vs a re-upload", () => {
  it("the PUT is refused, pdf_stored stays off, and the claimed hash shows no one else's board", async () => {
    const alice = await person(mail, "alice@example.com", "alice");
    const aliceDoc = await uploadPdf(alice, "Bio.pdf", BIO);
    const s = await json(await battles.POST(post(alice, "/api/v1/arena/battles", { session_id: aliceDoc, topic: "mitochondria", difficulty: "easy" })));
    expect(await win(alice, s.battle_id)).toBe("won");
    const H = await BIO_HASH(aliceDoc);                                   // bob knows (or computed) this hash, not the bytes

    const bob = await person(mail, "bob@example.com", "bob");
    const mine = new Uint8Array(1024);
    mine.set(new TextEncoder().encode("%PDF-1.7 bob's own unrelated file"));
    const Hb = await sha256(mine);
    const started = await json(await upload.POST(post(bob, "/api/v1/upload", { filename: "mine.pdf", size: mine.length, pages: 1, file_hash: Hb })));
    const bobDoc = started.session_id as string;
    let release: () => void = () => {};
    const gate = new Promise<void>((r) => { release = r; });
    const body = new ReadableStream<Uint8Array>({ async start(c) { await gate; c.enqueue(mine); c.close(); } });
    const putReq = fileRoute.PUT(new Request(`${ORIGIN}/api/v1/documents/${bobDoc}/file`, {
      method: "PUT", headers: { cookie: bob.header(), origin: ORIGIN, "cf-connecting-ip": bob.ip }, body, duplex: "half",
    } as RequestInit), params({ id: bobDoc }));
    await new Promise((r) => setTimeout(r, 300));                          // putFile has read the row (hash Hb) and is reading the body
    const re = await upload.POST(post(bob, "/api/v1/upload", { filename: "mine.pdf", size: mine.length, pages: 1, file_hash: H, session_id: bobDoc }));
    const mid = await db().prepare("SELECT file_hash = ? AS claimed, pdf_stored, status FROM documents WHERE id = ?").bind(H, bobDoc).first();
    release();
    const put = await putReq;
    const after = await db().prepare("SELECT file_hash = ? AS claimed, pdf_stored, status FROM documents WHERE id = ?").bind(H, bobDoc).first();
    const pages = await pagesRoute.POST(post(bob, `/api/v1/documents/${bobDoc}/pages`, { pages: [{ page: 1, text: "Mitochondria make ATP. ATP is the answer." }], done: true }), params({ id: bobDoc }));
    const read = await json(await board.GET(bob.request(`/api/v1/arena/leaderboard?difficulty=easy&topic=mitochondria&session_id=${bobDoc}`)));
    const line = { reupload: re.status, row_during_put: mid, put: put.status, row_after_put: after, pages: pages.status,
      bob_board_usernames: (read.entries ?? []).map((e: { username: string }) => e.username), bob_board_entries: read.entries };
    expect(line.put).toBe(409);
    expect(line.row_after_put).toMatchObject({ claimed: 1, pdf_stored: 0 });
    expect(line.bob_board_usernames).not.toContain("alice");
  }, 120_000);
});
