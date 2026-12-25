/** @vitest-environment node */
// The arena on the Worker: battles decided by the server, creature mechanics, champion kits,
// leaderboards and expeditions, with scripted models.
import { beforeEach, describe, expect, it } from "vitest";
import * as battles from "@/app/api/v1/arena/battles/route";
import * as battleActive from "@/app/api/v1/arena/battles/active/route";
import * as battleOne from "@/app/api/v1/arena/battles/[id]/route";
import * as question from "@/app/api/v1/arena/battles/[id]/question/route";
import * as answerRoute from "@/app/api/v1/arena/battles/[id]/answer/route";
import * as items from "@/app/api/v1/arena/battles/[id]/items/route";
import * as spells from "@/app/api/v1/arena/battles/[id]/spells/route";
import * as ultimate from "@/app/api/v1/arena/battles/[id]/ultimate/route";
import * as tauntRoute from "@/app/api/v1/arena/battles/[id]/taunt/route";
import * as forfeit from "@/app/api/v1/arena/battles/[id]/forfeit/route";
import * as continueRoute from "@/app/api/v1/arena/battles/[id]/continue/route";
import * as prepareRoute from "@/app/api/v1/arena/battles/[id]/prepare/route";
import * as rearmRoute from "@/app/api/v1/arena/battles/[id]/rearm/route";
import * as powerRoute from "@/app/api/v1/arena/power/route";
import * as clockRoute from "@/app/api/v1/arena/clock/route";
import * as hudRoute from "@/app/api/v1/hud/route";
import * as pauseRoute from "@/app/api/v1/arena/battles/[id]/pause/route";
import * as invasionRoute from "@/app/api/v1/arena/invasion/route";
import * as focusRoute from "@/app/api/v1/focus-session/route";
import * as seasonRoute from "@/app/api/v1/arena/season/route";
import { activeSeason } from "@/lib/game/seasons";
import * as resumeRoute from "@/app/api/v1/arena/battles/[id]/resume/route";
import * as gauntlets from "@/app/api/v1/arena/gauntlets/route";
import * as gauntletOne from "@/app/api/v1/arena/gauntlets/[id]/route";
import * as gauntletNext from "@/app/api/v1/arena/gauntlets/[id]/next/route";
import * as gauntletAbandon from "@/app/api/v1/arena/gauntlets/[id]/abandon/route";
import * as board from "@/app/api/v1/arena/leaderboard/route";
import * as weak from "@/app/api/v1/arena/weak-concepts/route";
import * as runs from "@/app/api/v1/arena/runs/route";
import * as runActive from "@/app/api/v1/arena/runs/active/route";
import * as travel from "@/app/api/v1/arena/runs/[id]/travel/route";
import * as abandon from "@/app/api/v1/arena/runs/[id]/abandon/route";
import * as profileRoute from "@/app/api/v1/profile/route";
import * as champion from "@/app/api/v1/avatar/champion/route";
import * as heroBuild from "@/app/api/v1/hero/build/route";
import { settleBackground } from "../env";
import { setLlmFactoryForTests } from "../ai/run";
import { Browser, fakeMailer, json } from "../test/auth-helpers";
import { type LocalPlatform } from "../test/platform";
import { fakeLlms } from "../test/ai-fakes";
import { params, person, uploadPdf } from "../test/flows";
import { CREATURES, summon } from "./bestiary";
import { UNIQUE } from "./effects";
import { openSpecies } from "./tome";
import { playerHit, rollIntent } from "./boss";
import { buildMap } from "./expedition-run";
import { STARTER_BUILD } from "./build";
import * as kits from "./kits";
import { MECHANICS, Turn } from "./mechanics";
import { BIO, gameScript, serverTest, startFight } from "../test/server";

let p: LocalPlatform;
let mail: ReturnType<typeof fakeMailer>;
let llm: ReturnType<typeof fakeLlms>;

const script = gameScript();
const world = serverTest({ script });
beforeEach(() => { ({ p, mail, llm } = world); });

const post = (b: Browser, path: string, body: unknown = {}) => b.request(path, { body });
const db = () => p.env.DB;
async function start(b: Browser, id: string, body: Record<string, unknown> = {}) {
  return startFight(b, { session_id: id, topic: "mitochondria", difficulty: "easy", ...body });
}
const ask = async (b: Browser, battle: string, move?: string) =>
  json(await question.GET(b.request(`/api/v1/arena/battles/${battle}/question${move ? `?move=${move}` : ""}`), params({ id: battle })));
const reply = async (b: Browser, battle: string, qid: number, answer: string) =>
  json(await answerRoute.POST(post(b, `/api/v1/arena/battles/${battle}/answer`, { question_id: qid, answer }), params({ id: battle })));

describe("the rules", () => {
  const pickSpecies = async (topic: string) => (await summon(topic, null)).species;
  it("a topic always summons the same creature; words pick it", async () => {
    expect(await pickSpecies("cell biology")).toBe("hydra");
    expect(await pickSpecies("graph algorithms")).toBe("minotaur");
    expect(await pickSpecies("zzz qqq")).toBe(await pickSpecies("zzz qqq"));
    expect(Object.keys(CREATURES)).toHaveLength(13);
  });

  it("hits, intents, a Hydra's regrowth and an ultimate's meter", () => {
    expect(playerHit({ phase: 1 }, 1)).toEqual({ damage: Math.trunc(28 * 1.3), hit_type: "PERFECT STRIKE" });
    expect(playerHit({ phase: 2 }, 9).damage).toBe(Math.trunc(50 * 1.3));
    const kinds = new Set(Array.from({ length: 200 }, () => rollIntent({ phase: 1, max_hp: 100, attack_names: ["A"] }, "easy").kind));
    expect([...kinds].sort()).toEqual(["attack", "drain", "heavy", "shield"]);
    const boss = { current_hp: 50, max_hp: 100 };
    const t = new Turn({ difficulty: "easy", boss, state: { heads: 0 }, intent: { kind: "attack", name: "A", value: 1, description: "" }, move: "strike", correct: false });
    MECHANICS.hydra.settle(t);
    expect(t.state.heads).toBe(1);
    expect(t.bossHeal).toBe(3);
    const ks = kits.initKit("thorne");
    expect(() => kits.activate(ks)).toThrow(kits.NotReady);
    // Heavy Plate: Thorne's ultimate charges 20% slower (20 a right answer, not 25)
    for (let i = 0; i < 4; i++) kits.charge(ks, true, 1);
    expect(() => kits.activate(ks)).toThrow(kits.NotReady);
    kits.charge(ks, true, 1);
    expect(kits.activate(ks)).toMatchObject({ name: "Last Chapter", hearts: 3 });
  });

  it("an act's map is a pure function of its seed: layer 0 fights, every last-layer node leads to the boss", () => {
    const a = buildMap(42, 1, true), b = buildMap(42, 1, true);
    expect(a).toEqual(b);
    expect(a.nodes.filter((x) => x.layer === 0).every((x) => x.kind === "battle")).toBe(true);
    expect(a.nodes.filter((x) => x.layer === 3).every((x) => x.edges[0] === "1-boss")).toBe(true);
    const reached = new Set(a.nodes.flatMap((x) => x.edges));
    expect(a.nodes.filter((x) => x.layer > 0).every((x) => reached.has(x.id))).toBe(true);
    expect(buildMap(42, 1, false).nodes.some((x) => x.kind === "nemesis")).toBe(false);
  });
});

describe("a fight is prepared before it starts (no waiting for the model mid-fight)", () => {
  const battleCalls = () => llm.calls.filter((c) => c.messages.some((m) => m.content.includes("battle game"))).length;
  const pool = async (battle: string, phase: number) =>
    (await db().prepare("SELECT COUNT(*) AS n FROM arena_questions WHERE battle_id = ? AND phase = ? AND status = 'queued'").bind(battle, phase).first<{ n: number }>())!.n;

  it("the whole fight's questions, normal and enraged, are written before the battle is handed over", async () => {
    const b = await person(mail, "prep@example.com", "free");
    const id = await uploadPdf(b, "Bio.pdf", BIO);
    const s = await start(b, id);
    expect(s.ok).toBe(true);
    expect(s.battle.prepared).toBe(true);
    expect(await pool(s.battle_id, 1)).toBeGreaterThanOrEqual(10);
    expect(await pool(s.battle_id, 2)).toBeGreaterThanOrEqual(6);
    // side by side: the phase-1 batches read different passages (the second searches with extra words)
    const prompts = llm.calls.filter((c) => c.messages.some((m) => m.content.includes("battle game")));
    expect(prompts).toHaveLength(3);
    await settleBackground();
    // several turns in a row: none of them asks the model for questions (a long fight is topped up in the
    // background only once it runs low; four turns never get there)
    const before = battleCalls();
    for (let i = 0; i < 4; i++) {
      const q = await ask(b, s.battle_id, "strike");
      if (!q.question) break;
      await reply(b, s.battle_id, q.question.id, "ATP");
    }
    await settleBackground();
    expect(battleCalls()).toBe(before);
  });

  it("when the enraged phase's questions run out, the fight uses what is left instead of waiting", async () => {
    const b = await person(mail, "prep2@example.com", "free");
    const id = await uploadPdf(b, "Bio.pdf", BIO);
    const s = await start(b, id);
    await settleBackground();
    await db().prepare("DELETE FROM arena_questions WHERE battle_id = ? AND phase = 2").bind(s.battle_id).run();
    await db().prepare("UPDATE arena_battles SET phase = 2, gen_attempts_2 = 6 WHERE id = ?").bind(s.battle_id).run();
    const before = battleCalls();
    const q = await ask(b, s.battle_id, "strike");
    expect(q.question).toMatchObject({ phase: 1 });
    expect(battleCalls()).toBe(before);
  });

  it("if the questions can't be written, starting again resumes the same battle and prepares it", async () => {
    const b = await person(mail, "prep3@example.com", "free");
    const id = await uploadPdf(b, "Bio.pdf", BIO);
    setLlmFactoryForTests(fakeLlms({ "*": (m) => (m.some((x) => x.content.includes("battle game")) ? "not json" : script(m)) }).factory);
    expect((await start(b, id)).error.code).toBe("battle_generation_failed");
    setLlmFactoryForTests(llm.factory);
    const s = await start(b, id);
    expect(s).toMatchObject({ ok: true, resumed: true });
    expect(s.battle.prepared).toBe(true);
    expect(await pool(s.battle_id, 1)).toBeGreaterThan(0);
  });
});

describe("boss effects and the enraged form", () => {
  const setIntent = (battle: string, intent: object) =>
    db().prepare("UPDATE arena_battles SET intent_json = ? WHERE id = ?").bind(JSON.stringify(intent), battle).run();
  const bigBoss = (battle: string) => db().prepare("UPDATE arena_battles SET boss_json = json_set(boss_json, '$.current_hp', 999, '$.max_hp', 999), boss_hp = 999, boss_max_hp = 999 WHERE id = ?").bind(battle).run();
  const blow = (effect: string, name = "Freeze") => ({ kind: "attack", name: "Bite", value: 1, description: "Attacks for 1.", effect: { id: effect, name, kind: "x", text: "" } });

  it("a telegraphed effect lands on a miss (a right answer shrugs it off) and changes the next questions", async () => {
    const b = await person(mail, "fx@example.com", "free");
    const id = await uploadPdf(b, "Bio.pdf", BIO);
    const s = await start(b, id);
    await bigBoss(s.battle_id);
    // a right answer: nothing lands
    await setIntent(s.battle_id, blow("freeze"));
    let q = await ask(b, s.battle_id, "strike");
    const full = q.question.time_limit;
    let r = await reply(b, s.battle_id, q.question.id, "ATP");
    expect(r.effects.landed).toBeNull();
    // a miss: Freeze lands, and the next question has half the time
    await setIntent(s.battle_id, blow("freeze"));
    q = await ask(b, s.battle_id, "strike");
    r = await reply(b, s.battle_id, q.question.id, "DNA");
    expect(r.effects.landed).toMatchObject({ id: "freeze", name: "Freeze" });
    expect(r.battle.effects).toEqual([expect.objectContaining({ id: "freeze", turns: 1 })]);
    q = await ask(b, s.battle_id, "strike");
    expect(q.question.time_limit).toBe(Math.round(full * 0.5));
    r = await reply(b, s.battle_id, q.question.id, "ATP");
    expect(r.effects.expired).toEqual(["Freeze"]);
    expect(r.battle.effects).toEqual([]);
  });

  it("silence stops spells, a curse stops potions, a stun locks a move, poison costs hearts each question", async () => {
    const b = await person(mail, "fx2@example.com", "free");
    const id = await uploadPdf(b, "Bio.pdf", BIO);
    const s = await start(b, id);
    await bigBoss(s.battle_id);
    // (each lasts its turns from the question after it lands: poison 3, silence 2, curse 2)
    for (const [effect, name] of [["poison", "Poison"], ["silence", "Silence"], ["curse", "Curse"]]) {
      await setIntent(s.battle_id, blow(effect, name));
      const q = await ask(b, s.battle_id, "guard");
      await reply(b, s.battle_id, q.question.id, "DNA");
    }
    await db().prepare("UPDATE arena_battles SET focus = 5 WHERE id = ?").bind(s.battle_id).run();
    const q = await ask(b, s.battle_id, "strike");
    expect(q.battle).toMatchObject({ silenced: true, cursed: true });
    expect(q.question.effects ?? null).toBeNull();
    const spell = await json(await spells.POST(post(b, `/api/v1/arena/battles/${s.battle_id}/spells`, { spell: "insight" }), params({ id: s.battle_id })));
    expect(spell.error.code).toBe("silenced");
    const item = await json(await items.POST(post(b, `/api/v1/arena/battles/${s.battle_id}/items`, { item: "fifty_fifty" }), params({ id: s.battle_id })));
    expect(item.error.code).toBe("cursed");
    const before = q.battle.player.hp;
    const r = await reply(b, s.battle_id, q.question.id, "ATP");
    expect(r.effects.ticked).toEqual([expect.objectContaining({ id: "poison", damage: 1 })]);
    expect(r.effects.damage).toBe(1);
    expect(r.battle.player.hp).toBeLessThanOrEqual(before - 1);                     // (the creature's own rule may add to it)
    // a stun locks one move (never Guard): asking for it is refused
    await db().prepare("UPDATE arena_battles SET player_hp = 10, player_max_hp = 10 WHERE id = ?").bind(s.battle_id).run();
    await setIntent(s.battle_id, blow("stun", "Stun"));
    const q2 = await ask(b, s.battle_id, "guard");
    const r2 = await reply(b, s.battle_id, q2.question.id, "DNA");
    const locked = r2.battle.locked_moves as string[];
    expect(locked).toHaveLength(1);
    expect(locked[0]).not.toBe("guard");
    const refused = await question.GET(b.request(`/api/v1/arena/battles/${s.battle_id}/question?move=${locked[0]}`), params({ id: s.battle_id }));
    expect((await json(refused)).error.code).toBe("move_locked");
  });

  it("enraged: the clock runs shorter, and every third turn is the creature's signature blow with one of its own effects", async () => {
    const b = await person(mail, "fx3@example.com", "free");
    const id = await uploadPdf(b, "Bio.pdf", BIO);
    const s = await start(b, id);
    await bigBoss(s.battle_id);
    let q = await ask(b, s.battle_id, "strike");
    const calm = q.question.time_limit;
    await reply(b, s.battle_id, q.question.id, "ATP");
    await db().prepare("UPDATE arena_battles SET boss_json = json_set(boss_json, '$.rage', json('true'), '$.phase', 2), phase = 2, answered = 4 WHERE id = ?").bind(s.battle_id).run();
    q = await ask(b, s.battle_id, "strike");
    expect(q.question.time_limit).toBe(Math.max(6, Math.round(calm * 0.85)));
    const r = await reply(b, s.battle_id, q.question.id, "ATP");           // the 5th answer: turn 6 comes next
    const species = s.boss.species as string;
    expect(r.next_intent).toMatchObject({ kind: "fury", special: true });
    expect(UNIQUE[species].map((e) => e.id)).toContain(r.next_intent.effect.id);
  });
});

describe("what a fight promises", () => {
  /** A fight against a big boss with this kit, its next blow a plain one. */
  async function fight(name: string, kit: kits.KitState, more: Record<string, unknown> = {}) {
    const b = await person(mail, `${name}@example.com`, name);
    const id = await uploadPdf(b, "Bio.pdf", BIO);
    const s = await start(b, id);
    const boss = JSON.stringify({ current_hp: 999, max_hp: 999, kit, ...more });
    await db().prepare("UPDATE arena_battles SET boss_json = json_patch(json_remove(boss_json, '$.kit'), ?), boss_hp = 999, boss_max_hp = 999, focus = 5, player_hp = 9, player_max_hp = 10, intent_json = ? WHERE id = ?")
      .bind(boss, JSON.stringify({ kind: "attack", name: "Bite", value: 2, description: "2." }), s.battle_id).run();
    return { b, id: s.battle_id as string };
  }
  const hero = (o: Partial<Parameters<typeof kits.initHeroKit>[0]>) => kits.initHeroKit({ name: "H", style: "apprentice", passive: "second_wind", ultimate: "rally", perks: [], weaknesses: [], tree: {}, ...o } as never);

  it("a flying mount gives its 3 seconds to the first question, and the clock on screen says so", async () => {
    const { b, id } = await fight("flyer", kits.initKit("kaien"), { mount: "bird" });
    const first = await ask(b, id, "strike");
    expect(first.question.seconds_left).toBeGreaterThan(first.question.time_limit - 2);
    await reply(b, id, first.question.id, "ATP");
    const second = await ask(b, id, "strike");
    expect(first.question.time_limit - second.question.time_limit).toBe(3);
  });

  it("taunting the boss with a question open doesn't change that question's clock", async () => {
    const { b, id } = await fight("taunter", kits.initKit("kaien"));
    const q = await ask(b, id, "strike");
    await tauntRoute.POST(post(b, `/api/v1/arena/battles/${id}/taunt`), params({ id }));
    expect((await ask(b, id, "strike")).question.time_limit).toBe(q.question.time_limit);
    await reply(b, id, q.question.id, "ATP");
    expect((await ask(b, id, "strike")).question.time_limit).toBeLessThan(q.question.time_limit);          // (the next one feels the rage)
  });

  it("Clarity casts Insight and no Timewarp; Arcane Library casts both", async () => {
    const cast = async (name: string, kit: kits.KitState) => {
      const { b, id } = await fight(name, { ...kit, meter: 100 });
      const q = await ask(b, id, "strike");
      const u = await json(await ultimate.POST(post(b, `/api/v1/arena/battles/${id}/ultimate`), params({ id })));
      return { options: u.question.options.length, more: u.question.time_limit - q.question.time_limit };
    };
    expect(await cast("clear", hero({ ultimate: "clarity" }))).toEqual({ options: 2, more: 0 });
    expect(await cast("library", kits.initKit("mira"))).toEqual({ options: 2, more: 15 });
  });

  it("an Aegis covers the first miss whole, the heart Glass Edge costs too; Thick Skin does the same", async () => {
    for (const [name, kit, more] of [["aegis", kits.initKit("kaien"), { mods: { relics: ["aegis"] } }], ["thick", hero({ passive: "thick_skin", style: "katana" }), {}]] as const) {
      const { b, id } = await fight(name, kit, more);
      const heavy = async () => { const q = await ask(b, id, "heavy"); return (await reply(b, id, q.question.id, "DNA")).battle.player.hp; };
      expect(await heavy(), name).toBe(9);
      await db().prepare("UPDATE arena_battles SET focus = 5, boss_json = json_set(boss_json, '$.player_effects', json('[]')), intent_json = ? WHERE id = ?").bind(JSON.stringify({ kind: "shield", name: "Wall", value: 1, description: "" }), id).run();
      expect(await heavy(), name).toBeLessThan(9);                                                           // the second miss costs what it says
    }
  });

  it("a burn ends with the boss: it never takes the last heart from a fight that is won", async () => {
    const { b, id } = await fight("burning", kits.initKit("asha"), { current_hp: 1, player_effects: [{ id: "burn", name: "Burn", kind: "dot", power: 1, turns: 2, text: "" }] });
    await db().prepare("UPDATE arena_battles SET player_hp = 1, boss_hp = 1 WHERE id = ?").bind(id).run();
    const q = await ask(b, id, "strike");
    const r = await reply(b, id, q.question.id, "ATP");
    expect(r.battle).toMatchObject({ status: "won", player: { hp: 1 } });
  });
});

describe("seasonal events", () => {
  it("a season's limited boss: made of this month's concepts, on its own stage, its bonus once a season; admins can preview one", async () => {
    const b = await person(mail, "season-admin@example.com", "free");
    const plain = await json(await seasonRoute.GET(b.request("/api/v1/arena/season?preview=finals")));
    expect(plain.season?.id ?? null).toBe(activeSeason()?.id ?? null);             // only admins preview
    await db().prepare("UPDATE user SET role = 'admin' WHERE email = ?").bind("season-admin@example.com").run();
    const id = await uploadPdf(b, "Bio.pdf", BIO);
    const look = async () => json(await seasonRoute.GET(b.request(`/api/v1/arena/season?session_id=${id}&preview=finals`)));
    const quiet = await look();
    expect(quiet).toMatchObject({ season: { id: "finals", boss: "sphinx", boss_name: "The Exam Warden", stage: "exam-hall" }, ready: false, beaten: false });
    const tmp = await start(b, id);
    const row = (await db().prepare("SELECT user_id AS u, doc_hash AS h FROM arena_battles WHERE id = ?").bind(tmp.battle_id).first<{ u: number; h: string }>())!;
    await forfeit.POST(post(b, `/api/v1/arena/battles/${tmp.battle_id}/forfeit`), params({ id: tmp.battle_id }));
    for (const [k, c] of [["atp", "ATP"], ["mitochondria", "Mitochondria"], ["nucleus", "Nucleus"]]) {
      await db().prepare("INSERT INTO concept_mastery (user_id, doc_hash, concept_key, concept, seen, correct, wrong_streak, last_seen_at) VALUES (?, ?, ?, ?, 3, 2, 0, ?)").bind(row.u, row.h, k, c, new Date().toISOString()).run();
    }
    expect((await look()).ready).toBe(true);
    const s = await start(b, id, { mode: "season", preview: "finals" });
    expect(s.battle).toMatchObject({ stage: "exam-hall", season: "finals", boss: { species: "sphinx", name: "The Exam Warden" } });
    expect(s.battle.topic).toMatch(/^Finals Week: /);
    await db().prepare("UPDATE arena_battles SET boss_json = json_set(boss_json, '$.current_hp', 1), boss_hp = 1, shield = 0, intent_json = ? WHERE id = ?")
      .bind(JSON.stringify({ kind: "attack", name: "Bite", value: 1, description: "1." }), s.battle_id).run();
    const q = await ask(b, s.battle_id, "strike");
    const won = await reply(b, s.battle_id, q.question.id, "ATP");
    expect(won.battle.result.season).toMatchObject({ season: "finals", xp: 200, coins: 250 });
    expect((await look()).beaten).toBe(true);
  });
});

describe("Study's focus mode charges Insight", () => {
  it("each finished focus session: +20 Insight and a little XP, four a day", async () => {
    const b = await person(mail, "focus@example.com", "free");
    const done = async () => json(await focusRoute.POST(post(b, "/api/v1/focus-session")));
    const first = await done();
    expect(first).toMatchObject({ counted: true, capped: false, sessions_today: 1, xp: 10, insight: 20 });
    for (let i = 2; i <= 4; i++) expect(await done()).toMatchObject({ counted: true, sessions_today: i, insight: 20 * i });
    expect(await done()).toMatchObject({ counted: false, capped: true, sessions_today: 4, insight: 80 });
  });
});

describe("the bridges between the worlds", () => {
  const userOf = async (battle: string) => (await db().prepare("SELECT user_id AS u, doc_hash AS h FROM arena_battles WHERE id = ?").bind(battle).first<{ u: number; h: string }>())!;
  const winNow = async (b: Browser, battle: string) => {
    await db().prepare("UPDATE arena_battles SET boss_json = json_set(boss_json, '$.current_hp', 1), boss_hp = 1, shield = 0, intent_json = ? WHERE id = ?")
      .bind(JSON.stringify({ kind: "attack", name: "Bite", value: 1, description: "1." }), battle).run();
    const q = await ask(b, battle, "strike");
    return reply(b, battle, q.question.id, "ATP");
  };

  it("full Insight (from studying) gives the next fight an edge, once: +1 Focus and a free 50/50", async () => {
    const b = await person(mail, "insight@example.com", "free");
    const id = await uploadPdf(b, "Bio.pdf", BIO);
    const plain = await start(b, id);
    expect(plain.battle.insight).toBeNull();
    const base = plain.battle.focus;
    const { u } = await userOf(plain.battle_id);
    await forfeit.POST(post(b, `/api/v1/arena/battles/${plain.battle_id}/forfeit`), params({ id: plain.battle_id }));
    await db().prepare("UPDATE user_progress SET insight = 100 WHERE user_id = ?").bind(u).run();
    const edged = await start(b, id, { topic: "ribosomes" });
    expect(edged.battle.insight).toMatchObject({ fifty: true, focus: 1 });
    expect(edged.battle.focus).toBe(base + 1);
    expect((await db().prepare("SELECT insight FROM user_progress WHERE user_id = ?").bind(u).first<{ insight: number }>())!.insight).toBe(0);
    // the free 50/50, though the bag has none
    await db().prepare("DELETE FROM user_inventory WHERE user_id = ?").bind(u).run();
    await ask(b, edged.battle_id, "strike");
    const used = await json(await items.POST(post(b, `/api/v1/arena/battles/${edged.battle_id}/items`, { item: "fifty_fifty" }), params({ id: edged.battle_id })));
    expect(used.question.options).toHaveLength(2);
    expect(used.battle.insight).toMatchObject({ fifty: false });
  });

  it("the weekly invasion: a boss made of what you studied this week; repelled once a week for a bonus", async () => {
    const b = await person(mail, "invade@example.com", "free");
    const id = await uploadPdf(b, "Bio.pdf", BIO);
    const look = async () => json(await invasionRoute.GET(b.request(`/api/v1/arena/invasion?session_id=${id}`)));
    const quiet = await look();
    expect(quiet).toMatchObject({ ready: false, concepts: [], needed: 3, repelled: false });
    expect(quiet.species).toBeTruthy();
    expect((await start(b, id, { mode: "invasion" }) as { error: { code: string } }).error.code).toBe("invasion_quiet");
    const tmp = await start(b, id);
    const { u, h } = await userOf(tmp.battle_id);
    await forfeit.POST(post(b, `/api/v1/arena/battles/${tmp.battle_id}/forfeit`), params({ id: tmp.battle_id }));
    const now = new Date().toISOString();
    for (const [k, c] of [["atp", "ATP"], ["mitochondria", "Mitochondria"], ["nucleus", "Nucleus"]]) {
      await db().prepare("INSERT INTO concept_mastery (user_id, doc_hash, concept_key, concept, seen, correct, wrong_streak, last_seen_at) VALUES (?, ?, ?, ?, 3, 2, 0, ?)").bind(u, h, k, c, now).run();
    }
    const ready = await look();
    expect(ready).toMatchObject({ ready: true, repelled: false });
    expect(ready.concepts).toHaveLength(3);
    const s = await start(b, id, { mode: "invasion" });
    expect(s.battle.topic).toMatch(/^Invasion: /);
    expect(s.battle.boss.species).toBe(ready.species);
    const won = await winNow(b, s.battle_id);
    expect(won.battle.result.invasion).toMatchObject({ xp: 120, coins: 150 });
    expect((await look()).repelled).toBe(true);
    const again = await start(b, id, { mode: "invasion" });
    const twice = await winNow(b, again.battle_id);
    expect(twice.battle.result.invasion).toBeNull();                          // once a week
  });
});

describe("the pause menu pauses a fight", () => {
  it("an open question's clock stops while paused (no answers meanwhile); resumed, it has the seconds it had, dealt again; 3 a fight", async () => {
    const b = await person(mail, "pause@example.com", "free");
    const id = await uploadPdf(b, "Bio.pdf", BIO);
    const s = await start(b, id);
    const pause = async () => pauseRoute.POST(post(b, `/api/v1/arena/battles/${s.battle_id}/pause`), params({ id: s.battle_id }));
    const resume = async () => json(await resumeRoute.POST(post(b, `/api/v1/arena/battles/${s.battle_id}/resume`), params({ id: s.battle_id })));
    // nothing open: nothing to stop
    expect(await json(await pause())).toMatchObject({ paused: false, battle: { paused: false, pauses_left: 3 } });
    const q = await ask(b, s.battle_id, "strike");
    const left = q.question.seconds_left;
    const p = await json(await pause());
    expect(p).toMatchObject({ paused: true, battle: { paused: true, pauses_left: 2 } });
    const refused = await answerRoute.POST(post(b, `/api/v1/arena/battles/${s.battle_id}/answer`, { question_id: q.question.id, answer: "ATP" }), params({ id: s.battle_id }));
    expect(refused.status).toBe(409);
    expect((await json(refused)).error.code).toBe("battle_paused");
    // a long pause: the clock is parked, so nothing runs out
    await db().prepare("UPDATE arena_battles SET boss_json = json_set(boss_json, '$.paused.at', ?) WHERE id = ?").bind(new Date(Date.now() - 120_000).toISOString(), s.battle_id).run();
    const r = await resume();
    expect(r.battle).toMatchObject({ paused: false, status: "active" });
    const again = await ask(b, s.battle_id);
    expect(again.question.id).toBe(q.question.id);
    expect(again.question.seconds_left).toBeGreaterThan(left - 3);
    expect(again.question.seconds_left).toBeLessThanOrEqual(left + 0.5);
    expect([...again.question.options].sort()).toEqual([...q.question.options].sort());
    const ok = await reply(b, s.battle_id, q.question.id, "ATP");
    expect(ok.correct).toBe(true);
    // three pauses a fight
    for (let i = 0; i < 2; i++) { await ask(b, s.battle_id, "strike"); expect(await json(await pause())).toMatchObject({ paused: true }); await resume(); const cur = await ask(b, s.battle_id); await reply(b, s.battle_id, cur.question.id, "ATP"); }
    await ask(b, s.battle_id, "strike");
    const none = await pause();
    expect(none.status).toBe(409);
    expect((await json(none)).error.code).toBe("no_pauses");
  });
});

describe("power level, Boss Rush and Survival", () => {
  const ready = (b: Browser, battle: string) => prepareRoute.POST(post(b, `/api/v1/arena/battles/${battle}/prepare`), params({ id: battle })).then(json);
  /** Win the fight in one blow: 1 HP left, a calm boss, a right answer. */
  const winIt = async (b: Browser, battle: string) => {
    await ready(b, battle);
    await db().prepare("UPDATE arena_battles SET boss_json = json_set(boss_json, '$.current_hp', 1), boss_hp = 1, shield = 0, intent_json = ? WHERE id = ?")
      .bind(JSON.stringify({ kind: "attack", name: "Bite", value: 1, description: "1." }), battle).run();
    const q = await ask(b, battle, "strike");
    return reply(b, battle, q.question.id, "ATP");
  };
  const begin = async (b: Browser, id: string, kind: string) => gauntlets.POST(post(b, "/api/v1/arena/gauntlets", { kind, session_id: id, topic: "mitochondria" }));
  const overview = async (b: Browser) => json(await powerRoute.GET(b.request("/api/v1/arena/power")));
  const hunt = (b: Browser, battle: string, species: string[]) => Promise.all(species.map((s) =>
    db().prepare("INSERT INTO bestiary_records (user_id, species, fights, wins, updated_at) VALUES ((SELECT user_id FROM arena_battles WHERE id = ?), ?, 1, 1, '2026-11-12')").bind(battle, s).run()));

  it("Survival: bosses matched to your power, hearts carried, a chest every 5, and it ends when a fight is lost", { timeout: 120_000 }, async () => {
    const b = await person(mail, "survive@example.com", "free");
    const id = await uploadPdf(b, "Bio.pdf", BIO);
    const before = await overview(b);
    expect(before.power).toMatchObject({ power: 10, hunted: [] });
    expect(before.rush).toMatchObject({ unlocked: false, hunted: 0, need: 3 });
    const s = await json(await begin(b, id, "survival"));
    expect(s.gauntlet).toMatchObject({ kind: "survival", stage: 0, power: 10, next_power: 7, next_chest_at: 5 });
    expect(s.battle).toMatchObject({ gauntlet_id: s.gauntlet.gauntlet_id, prepared: false, mode: "survival" });
    const gid = s.gauntlet.gauntlet_id;
    // a second one on the same document waits
    expect((await begin(b, id, "survival")).status).toBe(409);

    let r = await winIt(b, s.battle_id);
    expect(r.battle.status).toBe("won");
    expect(r.battle.result.gauntlet).toMatchObject({ stage: 1, over: false, chest: null, next: { power: 8 } });
    expect(r.rewards.boss_defeat).toBeTruthy();                                // each boss pays as a fight does
    // hearts carry: lose some before the next fight
    await db().prepare("UPDATE arena_gauntlets SET hearts = 3 WHERE id = ?").bind(gid).run();
    let n = await json(await gauntletNext.POST(post(b, `/api/v1/arena/gauntlets/${gid}/next`), params({ id: gid })));
    expect(n.battle.player.hp).toBe(3);
    expect(n.battle.boss.species).not.toBe(s.battle.boss.species);              // never the same creature twice in a row
    // the champion is set after the first boss
    expect((await rearmRoute.POST(post(b, `/api/v1/arena/battles/${n.battle_id}/rearm`), params({ id: n.battle_id }))).status).toBe(409);
    // to boss 5: a chest
    for (let i = 2; i <= 5; i++) {
      r = await winIt(b, n.battle_id);
      expect(r.battle.result.gauntlet.stage).toBe(i);
      if (i < 5) n = await json(await gauntletNext.POST(post(b, `/api/v1/arena/gauntlets/${gid}/next`), params({ id: gid })));
    }
    expect(r.battle.result.gauntlet.chest).toMatchObject({ size: "chest", at: 5, coins: expect.any(Number), xp: 60 });
    expect(r.battle.result.gauntlet.next_chest_at).toBe(10);
    // a lost fight ends it
    n = await json(await gauntletNext.POST(post(b, `/api/v1/arena/gauntlets/${gid}/next`), params({ id: gid })));
    const lost = await json(await forfeit.POST(post(b, `/api/v1/arena/battles/${n.battle_id}/forfeit`), params({ id: n.battle_id })));
    expect(lost.battle.result.gauntlet).toMatchObject({ over: true, status: "lost", result: { stage: 5, chests: 1 } });
    const done = await json(await gauntletOne.GET(b.request(`/api/v1/arena/gauntlets/${gid}`), params({ id: gid })));
    expect(done.gauntlet).toMatchObject({ status: "lost", stage: 5 });
    const after = await overview(b);
    expect(after.survival.best).toMatchObject({ stage: 5 });
    expect(after.power.power).toBeGreaterThan(10);                              // score cards and hunts raised it
  });

  it("Boss Rush opens after 3 creatures hunted: your 3 strongest, weakest first; beat all 3 for the big chest", { timeout: 120_000 }, async () => {
    const b = await person(mail, "rush@example.com", "free");
    const id = await uploadPdf(b, "Bio.pdf", BIO);
    const locked = await begin(b, id, "rush");
    expect(locked.status).toBe(409);
    expect((await json(locked)).error.code).toBe("rush_locked");
    const tmp = await start(b, id);                                             // a battle row, to find the player's id
    await forfeit.POST(post(b, `/api/v1/arena/battles/${tmp.battle_id}/forfeit`), params({ id: tmp.battle_id }));
    await db().prepare("DELETE FROM bestiary_records WHERE user_id = (SELECT user_id FROM arena_battles WHERE id = ?)").bind(tmp.battle_id).run();
    await hunt(b, tmp.battle_id, ["minotaur", "naga", "hydra", "cyclops"]);
    const o = await overview(b);
    expect(o.rush).toMatchObject({ unlocked: true, hunted: 4 });
    expect(o.rush.bosses.map((x: { species: string }) => x.species)).toEqual(["hydra", "naga", "cyclops"]);   // by tier, then wins, then name
    const s = await json(await begin(b, id, "rush"));
    const gid = s.gauntlet.gauntlet_id;
    expect(s.gauntlet.plan.map((p: { species: string }) => p.species)).toEqual(["cyclops", "naga", "hydra"]);
    expect(s.battle.boss.species).toBe("cyclops");
    let r = await winIt(b, s.battle_id);
    expect(r.battle.result.gauntlet).toMatchObject({ stage: 1, over: false, next: { species: "naga" } });
    let n = await json(await gauntletNext.POST(post(b, `/api/v1/arena/gauntlets/${gid}/next`), params({ id: gid })));
    // asking again for the next fight gives the same one
    const same = await json(await gauntletNext.POST(post(b, `/api/v1/arena/gauntlets/${gid}/next`), params({ id: gid })));
    expect(same.battle_id).toBe(n.battle_id);
    r = await winIt(b, n.battle_id);
    n = await json(await gauntletNext.POST(post(b, `/api/v1/arena/gauntlets/${gid}/next`), params({ id: gid })));
    expect(n.battle.boss.species).toBe("hydra");
    r = await winIt(b, n.battle_id);
    expect(r.battle.result.gauntlet).toMatchObject({ over: true, status: "won", chest: { size: "big", xp: 200 } });
    expect(r.battle.result.gauntlet.chest.items.filter((i: { kind: string }) => i.kind === "potion")).toHaveLength(2);
    expect((await overview(b)).rush.wins).toBe(1);
  });

  const play = (b: Browser, id: string) => champion.PUT(b.request("/api/v1/avatar/champion", { method: "PUT", body: { champion_id: id } }));
  const joined = (battle: string, id: string) => db().prepare("INSERT INTO champion_unlocks (user_id, champion_id, source, unlocked_at) VALUES ((SELECT user_id FROM arena_battles WHERE id = ?), ?, 'tier1', '2026-11-08')").bind(battle, id).run();

  it("the champion picked for the first boss fights every boss of the run, whoever the account plays meanwhile", { timeout: 60_000 }, async () => {
    const b = await person(mail, "same@example.com", "free");
    const id = await uploadPdf(b, "Bio.pdf", BIO);
    const s = await json(await begin(b, id, "survival"));
    const gid = s.gauntlet.gauntlet_id;
    expect(s.gauntlet.champion).toBe("Kaien");
    await joined(s.battle_id, "asha"); await joined(s.battle_id, "thorne");
    // picked on the character select screen, before the first question
    await play(b, "asha");
    const armed = await json(await rearmRoute.POST(post(b, `/api/v1/arena/battles/${s.battle_id}/rearm`), params({ id: s.battle_id })));
    expect(armed.battle.kit.champion).toBe("asha");
    await winIt(b, s.battle_id);
    await play(b, "thorne");
    const n = await json(await gauntletNext.POST(post(b, `/api/v1/arena/gauntlets/${gid}/next`), params({ id: gid })));
    expect(n.gauntlet.champion).toBe("Asha");
    expect(n.battle.kit).toMatchObject({ champion: "asha", meter: 0 });
    const r = await winIt(b, n.battle_id);
    expect(r.battle.result.champion.id).toBe("asha");                          // and the XP is hers
    // a single fight is the account's champion again
    await gauntletAbandon.POST(post(b, `/api/v1/arena/gauntlets/${gid}/abandon`), params({ id: gid }));
    expect((await start(b, id)).battle.kit.champion).toBe("thorne");
  });

  it("an expedition is fought by the champion who set out", async () => {
    const b = await person(mail, "setout@example.com", "free");
    const id = await uploadPdf(b, "Bio.pdf", BIO);
    const s = await json(await runs.POST(post(b, "/api/v1/arena/runs", { session_id: id, difficulty: "easy" })));
    expect(s.run.champion).toBe("Kaien");
    await play(b, "hero");
    const t = await json(await travel.POST(post(b, `/api/v1/arena/runs/${s.run.run_id}/travel`, { node_id: s.run.reachable[0] }), params({ id: s.run.run_id })));
    expect(t.battle.kit.champion).toBe("kaien");
    expect(t.battle.player.max_hp).toBe(s.run.max_hearts);
  });

  it("giving up ends the run and loses the fight in progress", async () => {
    const b = await person(mail, "giveup@example.com", "free");
    const id = await uploadPdf(b, "Bio.pdf", BIO);
    const s = await json(await begin(b, id, "survival"));
    const gid = s.gauntlet.gauntlet_id;
    const out = await json(await gauntletAbandon.POST(post(b, `/api/v1/arena/gauntlets/${gid}/abandon`), params({ id: gid })));
    expect(out.gauntlet.status).not.toBe("active");
    const fight = await json(await battleOne.GET(b.request(`/api/v1/arena/battles/${s.battle_id}`), params({ id: s.battle_id })));
    expect(fight.battle.status).toBe("lost");
  });
});

describe("character select while the questions are written", () => {
  it("a start makes the battle at once; .../prepare writes its questions; .../rearm fights as the champion picked, until the first question", async () => {
    const b = await person(mail, "select@example.com", "free");
    const id = await uploadPdf(b, "Bio.pdf", BIO);
    const s = await json(await battles.POST(post(b, "/api/v1/arena/battles", { session_id: id, topic: "mitochondria", difficulty: "easy" })));
    expect(s).toMatchObject({ ok: true, resumed: false });
    expect(s.battle).toMatchObject({ prepared: false, answered: 0, kit: { champion: "kaien" } });
    const pool = async () => (await db().prepare("SELECT COUNT(*) AS n FROM arena_questions WHERE battle_id = ?").bind(s.battle_id).first<{ n: number }>())!.n;
    expect(await pool()).toBe(0);

    // the player picks Asha (joined) on the character select screen while the questions are written
    await db().prepare("INSERT INTO champion_unlocks (user_id, champion_id, source, unlocked_at) VALUES ((SELECT user_id FROM arena_battles WHERE id = ?), 'asha', 'tier1', '2026-11-08')").bind(s.battle_id).run();
    const [ready, picked] = await Promise.all([
      prepareRoute.POST(post(b, `/api/v1/arena/battles/${s.battle_id}/prepare`), params({ id: s.battle_id })).then(json),
      champion.PUT(b.request("/api/v1/avatar/champion", { method: "PUT", body: { champion_id: "asha" } }))
        .then(() => rearmRoute.POST(post(b, `/api/v1/arena/battles/${s.battle_id}/rearm`), params({ id: s.battle_id }))).then(json),
    ]);
    expect(picked.battle.kit).toMatchObject({ champion: "asha" });
    expect(ready.battle.prepared).toBe(true);
    expect(await pool()).toBeGreaterThanOrEqual(5);
    const again = await json(await prepareRoute.POST(post(b, `/api/v1/arena/battles/${s.battle_id}/prepare`), params({ id: s.battle_id })));
    expect(again.battle).toMatchObject({ prepared: true, kit: { champion: "asha" } });  // prepared once; the pick kept

    // once a question is out, the champion is set
    const q = await ask(b, s.battle_id, "strike");
    expect(q.battle.kit).toMatchObject({ champion: "asha" });
    const late = await rearmRoute.POST(post(b, `/api/v1/arena/battles/${s.battle_id}/rearm`), params({ id: s.battle_id }));
    expect(late.status).toBe(409);
    expect((await json(late)).error.code).toBe("battle_started");
  });

  it("a page that died while its questions were being written doesn't leave the fight stuck: the next visit writes them", async () => {
    const b = await person(mail, "stuck@example.com", "free");
    const id = await uploadPdf(b, "Bio.pdf", BIO);
    const s = await json(await battles.POST(post(b, "/api/v1/arena/battles", { session_id: id, topic: "mitochondria", difficulty: "easy" })));
    // its mark, 89 of its 90 seconds old
    await db().prepare("UPDATE arena_battles SET boss_json = json_set(boss_json, '$.writing', json_object('0', ?)) WHERE id = ?").bind(new Date(Date.now() - 89_000).toISOString(), s.battle_id).run();
    const ready = await json(await prepareRoute.POST(post(b, `/api/v1/arena/battles/${s.battle_id}/prepare`), params({ id: s.battle_id })));
    expect(ready.battle.prepared).toBe(true);
  });
});

describe("the combo, the final move, the score card and CONTINUE", () => {
  const big = (battle: string, hp = 999) => db().prepare("UPDATE arena_battles SET boss_json = json_set(boss_json, '$.current_hp', ?, '$.max_hp', 999), boss_hp = ?, boss_max_hp = 999, shield = 0 WHERE id = ?").bind(hp, hp, battle).run();
  const calm = (battle: string) => db().prepare("UPDATE arena_battles SET intent_json = ? WHERE id = ?").bind(JSON.stringify({ kind: "attack", name: "Bite", value: 1, description: "1." }), battle).run();
  const owner = async (battle: string) => (await db().prepare("SELECT user_id AS u FROM arena_battles WHERE id = ?").bind(battle).first<{ u: number }>())!.u;
  const keepGoing = (b: Browser, battle: string, by: string) =>
    continueRoute.POST(post(b, `/api/v1/arena/battles/${battle}/continue`, { with: by }), params({ id: battle }));

  it("the combo climbs to x5 and hits harder; at x5 the next right answer is a combo special; points add up", async () => {
    const b = await person(mail, "combo@example.com", "free");
    const id = await uploadPdf(b, "Bio.pdf", BIO);
    const s = await start(b, id);
    await big(s.battle_id);
    await calm(s.battle_id);
    let q = await ask(b, s.battle_id, "strike");
    let r = await reply(b, s.battle_id, q.question.id, "ATP");
    expect(r).toMatchObject({ combo: 1, combo_level: 1, combo_special: false });
    expect(r.points).toBeGreaterThan(0);
    const first = r.score;
    await db().prepare("UPDATE arena_battles SET combo = 5 WHERE id = ?").bind(s.battle_id).run();
    q = await ask(b, s.battle_id, "strike");
    r = await reply(b, s.battle_id, q.question.id, "ATP");
    expect(r).toMatchObject({ combo: 6, combo_level: 5, combo_special: false });
    q = await ask(b, s.battle_id, "strike");
    r = await reply(b, s.battle_id, q.question.id, "ATP");
    expect(r).toMatchObject({ combo: 7, combo_level: 5, combo_special: true });
    expect(r.score).toBeGreaterThan(first);
    expect(r.battle.combo_level).toBe(5);
  });

  it("on its knees the boss gives a FINAL MOVE: one quick question; right ends it with your finisher, wrong lets it stagger back up", async () => {
    const b = await person(mail, "finale@example.com", "free");
    const id = await uploadPdf(b, "Bio.pdf", BIO);
    const s = await start(b, id);
    await big(s.battle_id, 160);                                              // 16%: one more hit puts it under 15%
    await calm(s.battle_id);
    let q = await ask(b, s.battle_id, "strike");
    let r = await reply(b, s.battle_id, q.question.id, "ATP");
    expect(r.finale_armed).toBe(true);
    expect(r.next_intent).toMatchObject({ kind: "finale" });
    // a miss: it staggers back up (+10%) and the final move is spent
    q = await ask(b, s.battle_id, "strike");
    expect(q.question).toMatchObject({ finale: true });
    expect(q.question.time_limit).toBeLessThanOrEqual(12);
    const before = q.battle.boss.hp;
    r = await reply(b, s.battle_id, q.question.id, "DNA");
    expect(r).toMatchObject({ finale_missed: true, damage_taken: 0 });
    expect(r.battle.boss.hp).toBe(before + 100);
    expect(r.battle.finale).toBe(false);
    // down low again: this time the final move lands, whatever HP is left
    await big(s.battle_id, 140);
    q = await ask(b, s.battle_id, "strike");
    r = await reply(b, s.battle_id, q.question.id, "ATP");
    expect(r.finale_armed).toBe(true);
    q = await ask(b, s.battle_id, "strike");
    r = await reply(b, s.battle_id, q.question.id, "ATP");
    expect(r.finisher).toMatchObject({ name: expect.any(String) });
    expect(r.battle.status).toBe("won");
    expect(r.battle.result.score).toMatchObject({ finisher: 1000, rank: expect.stringMatching(/^[SABCD]$/) });
    expect(r.battle.result.score.total).toBeGreaterThanOrEqual(1000);
  });

  it("knocked down: CONTINUE with a potion or coins (price doubles, 3 at most) or the countdown loses it", async () => {
    const b = await person(mail, "cont@example.com", "free");
    const id = await uploadPdf(b, "Bio.pdf", BIO);
    const s = await start(b, id);
    const me = await owner(s.battle_id);
    await big(s.battle_id);
    const knock = async () => {
      await db().prepare("UPDATE arena_battles SET player_hp = 1, intent_json = ? WHERE id = ?")
        .bind(JSON.stringify({ kind: "attack", name: "Bite", value: 3, description: "3." }), s.battle_id).run();
      const q = await ask(b, s.battle_id, "strike");
      return reply(b, s.battle_id, q.question.id, "DNA");
    };
    let r = await knock();
    expect(r.knocked_down).toBe(true);
    expect(r.battle).toMatchObject({ status: "active", player: { hp: 0 }, down: { continues: 0, max: 3, coins: 100, can_continue: true } });
    const refused = await question.GET(b.request(`/api/v1/arena/battles/${s.battle_id}/question?move=strike`), params({ id: s.battle_id }));
    expect((await json(refused)).error.code).toBe("knocked_down");
    // no coins yet: refused, nothing changes
    expect((await keepGoing(b, s.battle_id, "coins")).status).toBe(402);
    await db().prepare("UPDATE user_progress SET coins = 1000 WHERE user_id = ?").bind(me).run();
    let c = await json(await keepGoing(b, s.battle_id, "coins"));
    expect(c.battle).toMatchObject({ player: { hp: c.battle.player.max_hp }, down: null });
    expect(Number((await db().prepare("SELECT coins FROM user_progress WHERE user_id = ?").bind(me).first<{ coins: number }>())!.coins)).toBe(900);
    // a potion next time
    await db().prepare("INSERT INTO user_inventory (user_id, item_id, quantity) VALUES (?, 'potion_health_small', 1) ON CONFLICT DO UPDATE SET quantity = 1").bind(me).run();
    r = await knock();
    expect(r.battle.down.coins).toBe(200);
    // pressed in two tabs at once: one continue, one potion
    await db().prepare("UPDATE user_inventory SET quantity = 2 WHERE user_id = ? AND item_id = 'potion_health_small'").bind(me).run();
    const both = await Promise.all([keepGoing(b, s.battle_id, "potion").then(json), keepGoing(b, s.battle_id, "potion").then(json)]);
    c = both.find((x) => x.ok)!;
    expect(c.continued).toEqual({ by: "potion", continues: 2 });
    expect(both.filter((x) => x.ok)).toHaveLength(1);
    expect(await db().prepare("SELECT quantity FROM user_inventory WHERE user_id = ? AND item_id = 'potion_health_small'").bind(me).first("quantity")).toBe(1);
    // the third knock-down: too slow, the countdown runs out and the fight is lost
    r = await knock();
    await db().prepare("UPDATE arena_battles SET boss_json = json_set(boss_json, '$.down.deadline', '2000-01-01T00:00:00.000Z') WHERE id = ?").bind(s.battle_id).run();
    const after = await json(await battleOne.GET(b.request(`/api/v1/arena/battles/${s.battle_id}`), params({ id: s.battle_id })));
    expect(after.battle.status).toBe("lost");
    expect(after.battle.result.score.continues).toBe(2);
  });
});

describe("a battle", () => {
  it("never shows an answer; grades on the server; the first answer is final; a refresh resumes it", async () => {
    const b = await person(mail, "free@example.com", "free");
    const id = await uploadPdf(b, "Bio.pdf", BIO);
    const s = await start(b, id);
    expect(s).toMatchObject({ ok: true, resumed: false, battle: { status: "active", player: { hp: 10, max_hp: 10 }, focus: 0, intent: expect.any(Object) } });
    expect(JSON.stringify(s)).not.toContain("correct_answer");
    // a new player's Bestiary has tier I open only: the topic's creature, or the closest open one standing in
    expect(s.boss.species).toBe((await summon("mitochondria", openSpecies(new Map()))).species);
    const again = await start(b, id);
    expect(again).toMatchObject({ resumed: true, battle_id: s.battle_id });
    expect((await battles.POST(post(b, "/api/v1/arena/battles", { session_id: id, topic: "membranes", difficulty: "easy" }))).status).toBe(409);

    const q = await ask(b, s.battle_id);
    expect(q.question).toMatchObject({ id: expect.any(Number), move: "strike", time_limit: 30 });
    expect(q.question).not.toHaveProperty("correct_answer");
    expect(q.stock).toEqual({ heal: 0, fifty_fifty: 0 });
    expect((await ask(b, s.battle_id)).question.id).toBe(q.question.id);                 // asking again: the same one
    const r = await reply(b, s.battle_id, q.question.id, "atp");
    expect(r).toMatchObject({ ok: true, correct: true, correct_answer: "ATP", replayed: false, combo: 1, focus_gained: 1 });
    expect(r.damage_dealt + r.shield_absorbed).toBeGreaterThan(0);
    expect((await reply(b, s.battle_id, q.question.id, "DNA"))).toMatchObject({ replayed: true, correct: true });
    const act = await json(await battleActive.GET(b.request(`/api/v1/arena/battles/active?session_id=${id}`)));
    expect(act.battle).toMatchObject({ battle_id: s.battle_id, answered: 1, correct: 1 });
  });

  it("Heavy costs Focus; Insight takes two wrong options; potions are only what you own; time runs out on the server", async () => {
    const b = await person(mail, "free@example.com", "free");
    const id = await uploadPdf(b, "Bio.pdf", BIO);
    const s = await start(b, id);
    expect((await json(await question.GET(b.request(`/api/v1/arena/battles/${s.battle_id}/question?move=heavy`), params({ id: s.battle_id })))).error.code).toBe("not_enough_focus");
    const q1 = await ask(b, s.battle_id, "jab");
    expect(q1.question).toMatchObject({ move: "jab", time_limit: 15 });
    await reply(b, s.battle_id, q1.question.id, "ATP");                                    // a right Jab: +2 Focus
    const q2 = await ask(b, s.battle_id);
    const spell = await json(await spells.POST(post(b, `/api/v1/arena/battles/${s.battle_id}/spells`, { spell: "insight" }), params({ id: s.battle_id })));
    expect(spell).toMatchObject({ ok: true, cost: 1, question: { fifty_used: true } });
    expect(spell.question.options).toHaveLength(2);
    expect(spell.question.options).toContain("ATP");
    expect((await json(await items.POST(post(b, `/api/v1/arena/battles/${s.battle_id}/items`, { item: "fifty_fifty" }), params({ id: s.battle_id })))).error.code).toBe("already_used");
    expect((await json(await items.POST(post(b, `/api/v1/arena/battles/${s.battle_id}/items`, { item: "heal" }), params({ id: s.battle_id })))).error.code).toMatch(/hp_full|no_stock/);
    expect((await json(await ultimate.POST(post(b, `/api/v1/arena/battles/${s.battle_id}/ultimate`), params({ id: s.battle_id })))).error.code).toBe("ultimate_not_ready");
    await db().prepare("UPDATE arena_questions SET deadline_at = '2000-01-01T00:00:00.000Z' WHERE battle_id = ? AND seq = ?").bind(s.battle_id, q2.question.id).run();
    const after = await json(await battleOne.GET(b.request(`/api/v1/arena/battles/${s.battle_id}`), params({ id: s.battle_id })));
    expect(after.battle).toMatchObject({ answered: 2, correct: 1, combo: 0, question_issued: false });
  });

  it("a hint from the gear worn takes one wrong answer; a 50/50 after it leaves two; nothing is spent on a question with two left", async () => {
    const b = await person(mail, "hint@example.com", "free");
    const id = await uploadPdf(b, "Bio.pdf", BIO);
    await profileRoute.GET(b.request("/api/v1/profile"));
    await db().prepare("UPDATE user_avatar SET owned_json = ?, equipped_json = ?").bind(JSON.stringify(["title_legend"]), JSON.stringify({ title: "title_legend" })).run();
    const s = await start(b, id);
    expect(s.battle.hints).toBe(2);
    const use = async (item: string) => { const r = await items.POST(post(b, `/api/v1/arena/battles/${s.battle_id}/items`, { item }), params({ id: s.battle_id })); return { status: r.status, body: await json(r) }; };
    expect((await use("hint")).body.error.code).toBe("no_question");
    await ask(b, s.battle_id);
    const one = await use("hint");
    expect(one.body.battle.hints).toBe(1);
    expect(one.body.question.options).toHaveLength(3);
    expect(one.body.question).toMatchObject({ fifty_used: false });
    expect(one.body.question.options).toContain("ATP");
    await db().prepare("INSERT INTO user_inventory (user_id, item_id, quantity) SELECT user_id, 'fifty_fifty', 1 FROM arena_battles WHERE id = ?").bind(s.battle_id).run();
    const half = await use("fifty_fifty");
    expect(half.body.question.options).toHaveLength(2);
    expect(half.body.question.options).toContain("ATP");
    expect((await use("hint")).body.error.code).toBe("already_used");
    expect((await json(await battleOne.GET(b.request(`/api/v1/arena/battles/${s.battle_id}`), params({ id: s.battle_id })))).battle.hints).toBe(1);
  });

  it("two hints pressed at once take two answers for two hints, and never the right one", async () => {
    const b = await person(mail, "hints@example.com", "free");
    const id = await uploadPdf(b, "Bio.pdf", BIO);
    await profileRoute.GET(b.request("/api/v1/profile"));
    await db().prepare("UPDATE user_avatar SET owned_json = ?, equipped_json = ?").bind(JSON.stringify(["title_legend"]), JSON.stringify({ title: "title_legend" })).run();
    const s = await start(b, id);
    await ask(b, s.battle_id);
    await Promise.all([1, 2, 3].map(() => items.POST(post(b, `/api/v1/arena/battles/${s.battle_id}/items`, { item: "hint" }), params({ id: s.battle_id }))));
    const now = await ask(b, s.battle_id);
    expect(now.battle.hints).toBe(0);
    expect(now.question.options).toHaveLength(2);
    expect(now.question.options).toContain("ATP");
  });

  it("a spell and an ultimate pressed twice at once count once", async () => {
    const b = await person(mail, "twice@example.com", "free");
    const id = await uploadPdf(b, "Bio.pdf", BIO);
    const s = await start(b, id);
    await db().prepare("UPDATE arena_battles SET focus = 3, boss_json = json_set(boss_json, '$.kit.meter', 100) WHERE id = ?").bind(s.battle_id).run();
    await ask(b, s.battle_id);
    const cast = () => spells.POST(post(b, `/api/v1/arena/battles/${s.battle_id}/spells`, { spell: "insight" }), params({ id: s.battle_id }));
    const press = () => ultimate.POST(post(b, `/api/v1/arena/battles/${s.battle_id}/ultimate`), params({ id: s.battle_id }));
    const casts = await Promise.all([cast(), cast()]);
    expect(casts.map((r) => r.status).sort()).toEqual([200, 409]);
    expect((await db().prepare("SELECT focus FROM arena_battles WHERE id = ?").bind(s.battle_id).first<{ focus: number }>())!.focus).toBe(2);
    expect((await Promise.all([press(), press()])).map((r) => r.status).sort()).toEqual([200, 409]);
  });

  it("winning pays boss_defeat once, writes the board and levels the champion; retreating loses", async () => {
    const b = await person(mail, "free@example.com", "free");
    const id = await uploadPdf(b, "Bio.pdf", BIO);
    const s = await start(b, id);
    await db().prepare("UPDATE arena_battles SET boss_json = json_set(boss_json, '$.current_hp', 999, '$.max_hp', 999), boss_hp = 999, boss_max_hp = 999 WHERE id = ?").bind(s.battle_id).run();
    for (let i = 0; i < 5; i++) {
      const q = await ask(b, s.battle_id);
      if (i === 4) await db().prepare("UPDATE arena_battles SET boss_json = json_set(boss_json, '$.current_hp', 1), boss_hp = 1, shield = 0 WHERE id = ?").bind(s.battle_id).run();
      const r = await reply(b, s.battle_id, q.question.id, "ATP");
      if (r.battle.status !== "active") break;
    }
    const done = await json(await battleOne.GET(b.request(`/api/v1/arena/battles/${s.battle_id}`), params({ id: s.battle_id })));
    expect(done.battle).toMatchObject({ status: "won", result: { grade: "S+", accuracy: 100, champion: { id: "kaien", xp_gained: 10 * done.battle.correct + 50 } } });
    expect(done.battle.rewards.boss_defeat).toMatchObject({ ok: true, action_type: "boss_defeat" });
    expect(done.battle.rewards.arena_round_complete).toMatchObject({ ok: true });
    const lb = await json(await board.GET(b.request(`/api/v1/arena/leaderboard?difficulty=easy&topic=Mitochondria&session_id=${id}`)));
    expect(lb.entries).toEqual([expect.objectContaining({ rank: 1, username: "free", grade: "S+", is_me: true })]);
    expect((await json(await board.GET(b.request("/api/v1/arena/leaderboard?difficulty=easy&scope=global")))).entries[0].topic).toBe("mitochondria");
    expect((await json(await champion.GET(b.request("/api/v1/avatar/champion")))).progress.kaien).toMatchObject({ xp: 10 * done.battle.correct + 50, battles: 1, wins: 1 });

    const s2 = await start(b, id, { topic: "membranes" });
    const lost = await json(await forfeit.POST(post(b, `/api/v1/arena/battles/${s2.battle_id}/forfeit`), params({ id: s2.battle_id })));
    expect(lost.battle).toMatchObject({ status: "lost" });
    expect((await json(await forfeit.POST(post(b, `/api/v1/arena/battles/${s2.battle_id}/forfeit`), params({ id: s2.battle_id })))).battle.status).toBe("lost");
  }, 30_000);

  it("a Nemesis needs missed concepts first", async () => {
    const b = await person(mail, "free@example.com", "free");
    const id = await uploadPdf(b, "Bio.pdf", BIO);
    const r = await battles.POST(post(b, "/api/v1/arena/battles", { session_id: id, mode: "nemesis", difficulty: "easy" }));
    expect((await json(r)).error).toMatchObject({ code: "not_enough_data", details: { needed: 3 } });
    expect(await json(await weak.GET(b.request(`/api/v1/arena/weak-concepts?session_id=${id}`)))).toMatchObject({ nemesis_ready: false, missed_total: 0 });
  });
});

describe("the relaxed clock (an accessibility setting)", () => {
  it("is off until asked for; on, every answer clock runs half again as long, and speed still counts from the usual clock", async () => {
    const b = await person(mail, "slow@example.com", "slowreader");
    const id = await uploadPdf(b, "Bio.pdf", BIO);
    expect((await json(await hudRoute.GET(b.request("/api/v1/hud")))).progress.relaxed_clock).toBe(false);
    expect((await clockRoute.POST(post(b, "/api/v1/arena/clock", { relaxed: "yes" }))).status).toBe(400);
    expect(await json(await clockRoute.POST(post(b, "/api/v1/arena/clock", { relaxed: true })))).toEqual({ ok: true, relaxed_clock: true });
    expect((await json(await hudRoute.GET(b.request("/api/v1/hud")))).progress.relaxed_clock).toBe(true);

    const s = await start(b, id);
    const jab = await ask(b, s.battle_id, "jab");
    expect(jab.question.time_limit).toBe(23);                                       // 15 s, half again
    // answered at 20 s: past the usual 15, inside the relaxed clock. It counts, and earns no speed bonus.
    await db().prepare("UPDATE arena_questions SET issued_at = ?, deadline_at = ? WHERE battle_id = ? AND seq = ?")
      .bind(new Date(Date.now() - 20_000).toISOString(), new Date(Date.now() + 3_000).toISOString(), s.battle_id, jab.question.id).run();
    const slow = await reply(b, s.battle_id, jab.question.id, "ATP");
    expect(slow).toMatchObject({ correct: true, timed_out: false, points: 100 });  // an easy question's points, nothing for speed
    const strike = await ask(b, s.battle_id, "strike");
    expect(strike.question.time_limit).toBe(45);
    const quick = await reply(b, s.battle_id, strike.question.id, "ATP");
    expect(quick.points).toBeGreaterThan(200);                                      // answered at once: the full speed bonus, as ever

    // a fight keeps the clock it started with; the next one follows the setting
    await clockRoute.POST(post(b, "/api/v1/arena/clock", { relaxed: false }));
    expect((await ask(b, s.battle_id, "strike")).question.time_limit).toBe(45);
    await forfeit.POST(post(b, `/api/v1/arena/battles/${s.battle_id}/forfeit`), params({ id: s.battle_id }));
    const next = await start(b, id);
    expect((await ask(b, next.battle_id, "strike")).question.time_limit).toBe(30);
  }, 60_000);

  it("needs an account", async () => {
    expect((await clockRoute.POST(post(new Browser(), "/api/v1/arena/clock", { relaxed: true }))).status).toBe(401);
  });
});

describe("a Hunt (the Bestiary's Hunt button)", () => {
  it("summons the creature asked for when its page is open, and refuses a sealed one", async () => {
    const b = await person(mail, "free@example.com", "free");
    const id = await uploadPdf(b, "Bio.pdf", BIO);
    const sealed = await battles.POST(post(b, "/api/v1/arena/battles", { session_id: id, topic: "mitochondria", difficulty: "easy", species: "hydra" }));
    expect(sealed.status).toBe(409);
    expect((await json(sealed)).error).toMatchObject({ code: "creature_sealed", details: { species: "hydra" } });
    const want = (await summon("mitochondria", openSpecies(new Map()))).species === "oni" ? "kitsune" : "oni";   // not what the topic calls
    const s = await start(b, id, { species: want });
    expect(s.boss.species).toBe(want);
  });
});

describe("an expedition", () => {
  it("starts with your hero's hearts: Glass Body costs three there too", async () => {
    const b = await person(mail, "glass@example.com", "glass");
    const id = await uploadPdf(b, "Bio.pdf", BIO);
    expect((await champion.PUT(b.request("/api/v1/avatar/champion", { method: "PUT", body: { champion_id: "hero" } }))).status).toBe(200);
    expect((await heroBuild.PUT(b.request("/api/v1/hero/build", { method: "PUT", body: { build: { ...STARTER_BUILD, weaknesses: ["glass_body"] } } }))).status).toBe(200);
    const r = await json(await runs.POST(post(b, "/api/v1/arena/runs", { session_id: id, difficulty: "easy" })));
    expect(r.run).toMatchObject({ hearts: 7, max_hearts: 7 });
  }, 60_000);

  it("a fight that can't be made leaves you where you were (an act's boss leads nowhere else)", async () => {
    const b = await person(mail, "stuck@example.com", "stuck");
    const id = await uploadPdf(b, "Bio.pdf", BIO);
    const { run } = await json(await runs.POST(post(b, "/api/v1/arena/runs", { session_id: id, difficulty: "easy" })));
    const go = () => travel.POST(post(b, `/api/v1/arena/runs/${run.run_id}/travel`, { node_id: run.reachable[0] }), params({ id: run.run_id }));
    await db().prepare("CREATE TRIGGER no_battles BEFORE INSERT ON arena_battles BEGIN SELECT RAISE(ABORT, 'the database is away'); END").run();
    try { expect((await go()).status).toBe(500); } finally { await db().prepare("DROP TRIGGER no_battles").run(); }
    const now = (await json(await runActive.GET(b.request("/api/v1/arena/runs/active")))).run;
    expect(now).toMatchObject({ node_id: null, visited: [], reachable: run.reachable });
    expect((await go()).status).toBe(200);
  });

  it("draws three acts once; a fight node starts a run battle; abandoning ends both", async () => {
    const b = await person(mail, "free@example.com", "free");
    const id = await uploadPdf(b, "Bio.pdf", BIO);
    const r = await json(await runs.POST(post(b, "/api/v1/arena/runs", { session_id: id, difficulty: "easy" })));
    expect(r).toMatchObject({ ok: true, resumed: false, run: { act: 1, acts_total: 3, hearts: 10, gold: 0 } });
    expect(r.run.acts.map((a: any) => a.topic)).toEqual(["cell membrane", "mitochondria ATP", "cell membrane"]);
    expect(r.run.reachable.length).toBeGreaterThanOrEqual(2);
    expect((await json(await runs.POST(post(b, "/api/v1/arena/runs", { session_id: id, difficulty: "hard" })))).error.code).toBe("run_in_progress");
    const node = r.run.reachable[0];
    const t = await json(await travel.POST(post(b, `/api/v1/arena/runs/${r.run.run_id}/travel`, { node_id: node }), params({ id: r.run.run_id })));
    expect(t).toMatchObject({ ok: true, battle_id: expect.any(String), battle: { mode: "expedition", run_id: r.run.run_id } });
    expect((await json(await travel.POST(post(b, `/api/v1/arena/runs/${r.run.run_id}/travel`, { node_id: node }), params({ id: r.run.run_id })))).error.code).toBe("battle_in_progress");
    const gone = await json(await abandon.POST(post(b, `/api/v1/arena/runs/${r.run.run_id}/abandon`), params({ id: r.run.run_id })));
    expect(gone.run).toMatchObject({ status: "abandoned", battle_id: null });
    expect((await json(await battleOne.GET(b.request(`/api/v1/arena/battles/${t.battle_id}`), params({ id: t.battle_id })))).battle.status).toBe("lost");
    expect((await json(await runActive.GET(b.request("/api/v1/arena/runs/active")))).run).toBeNull();
  });
});
