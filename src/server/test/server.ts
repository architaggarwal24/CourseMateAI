// A server test's world: a local D1 and R2, mail that is kept, a fake search index and scripted models. Made new for
// every test, and taken down after it.
import { afterEach, beforeEach, vi } from "vitest";
import * as battles from "@/app/api/v1/arena/battles/route";
import * as prepare from "@/app/api/v1/arena/battles/[id]/prepare/route";
import { setLlmFactoryForTests, type ChatMessage } from "../ai/run";
import { setMailerForTests } from "../context";
import { setEnvForTests, settleBackground, trackBackgroundForTests } from "../env";
import { setSearchForTests } from "../search";
import { AI_ENV, fakeLlms } from "./ai-fakes";
import { type Browser, fakeMailer, json, SETTINGS } from "./auth-helpers";
import { params } from "./flows";
import { localPlatform, type LocalPlatform } from "./platform";
import { fakeEmbedder, fakeVectors } from "./search-fakes";

type Script = (messages: ChatMessage[]) => string;

/** Call once at the top of a test file. `script`: what every model answers; `env`: settings of the file's own. */
export function serverTest({ script = () => "ok", env = {} }: { script?: Script; env?: Record<string, string> } = {}) {
  const world = {} as { p: LocalPlatform; mail: ReturnType<typeof fakeMailer>; llm: ReturnType<typeof fakeLlms>; vectors: ReturnType<typeof fakeVectors>; db: LocalPlatform["env"]["DB"] };
  beforeEach(async () => {
    const p = await localPlatform();
    Object.assign(world, { p, db: p.env.DB, mail: fakeMailer(true), vectors: fakeVectors(), llm: fakeLlms({ "*": script }) });
    setEnvForTests(p.env);
    setMailerForTests(world.mail);
    setSearchForTests({ embedder: fakeEmbedder(), vectors: world.vectors });
    trackBackgroundForTests(true);
    for (const [k, v] of Object.entries({ ...SETTINGS, ...AI_ENV, ...env })) vi.stubEnv(k, v as string);
    setLlmFactoryForTests(world.llm.factory);
  }, 60_000);
  afterEach(async () => {
    await settleBackground();
    trackBackgroundForTests(false);
    setEnvForTests(null); setMailerForTests(null); setSearchForTests(null); setLlmFactoryForTests(null);
    vi.unstubAllEnvs();
    await world.p?.dispose();
  });
  return world;
}

/** The game's models: battle questions whose right answer is always "ATP", a boss's lines, an expedition's acts. */
export function gameScript(): Script {
  let n = 0;
  return (messages) => {
    const all = messages.map((m) => m.content).join("\n");
    const asked = /Questions to generate: (\d+)/.exec(all);
    if (asked) {
      return JSON.stringify({ questions: Array.from({ length: Number(asked[1]) }, (_, i) => ({
        question: `Battle question ${++n}?`, options: ["ATP", "DNA", "RNA", "Fat"], correct_answer: "ATP", explanation: "Energy.", concept: `concept ${n}`, difficulty: ["easy", "medium", "hard"][i % 3],
      })) });
    }
    if (all.includes("boss dialogue")) return JSON.stringify({ title: "Lord of Respiration", attack_names: ["ATP Burst", "Krebs Cycle"], hit_taunts: ["Ow."] });
    if (all.includes("level designer")) return JSON.stringify({ acts: [{ title: "Cells", topic: "cell membrane" }, { title: "Energy", topic: "mitochondria ATP" }] });
    return "ok";
  };
}

/** Two pages of cell biology: enough for a quiz, a chat and a fight. */
export const BIO = [
  { page: 1, text: "Cell biology basics. The cell membrane controls what enters and leaves the cell. Membrane proteins move ions across the membrane." },
  { page: 2, text: "Mitochondria make ATP through cellular respiration. Respiration uses glucose and oxygen and releases carbon dioxide and water." },
];

/** Start a fight and write its questions, as the arena does before the first turn. */
export async function startFight(b: Browser, body: Record<string, unknown>) {
  const made = await json(await battles.POST(b.request("/api/v1/arena/battles", { body: { topic: "mitochondria", difficulty: "easy", ...body } })));
  if (!made.ok) return made;
  const id = made.battle_id as string;
  return { ...made, ...await json(await prepare.POST(b.request(`/api/v1/arena/battles/${id}/prepare`, { body: {} }), params({ id }))) };
}
