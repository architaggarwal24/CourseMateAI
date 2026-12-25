/** @vitest-environment node */
// What a player has earned is paid, kept and counted, whatever else is going on at the same moment.
import { describe, expect, it } from "vitest";
import * as battles from "@/app/api/v1/arena/battles/route";
import * as question from "@/app/api/v1/arena/battles/[id]/question/route";
import * as answerRoute from "@/app/api/v1/arena/battles/[id]/answer/route";
import * as runs from "@/app/api/v1/arena/runs/route";
import * as travelRoute from "@/app/api/v1/arena/runs/[id]/travel/route";
import * as quests from "@/app/api/v1/daily-quests/route";
import { LEVEL_UP_COINS } from "@/lib/game/level";
import { requestContext, requireUser, type RequestContext } from "../context";
import { settleBackground } from "../env";
import { type Browser, json } from "../test/auth-helpers";
import { params, person, uploadPdf } from "../test/flows";
import { BIO, gameScript, serverTest } from "../test/server";
import * as arena from "./arena";
import * as build from "./build";
import * as questions from "./battle-questions";
import { applyBuff } from "./progression";
import { localDate, recordRewardEvent } from "./store";
import { callerFor } from "../ai/run";

const world = serverTest({ script: gameScript() });
const one = <T,>(sql: string, ...bind: unknown[]) => world.db.prepare(sql).bind(...bind).first<T>();
const run = (sql: string, ...bind: unknown[]) => world.db.prepare(sql).bind(...bind).run();

async function player(name = "fair") {
  const b = await person(world.mail, `${name}@example.com`, name);
  const id = (await one<{ id: number }>("SELECT id FROM user WHERE username = ?", name))!.id;
  const ctx = await requestContext(b.request("/api/v1/hud"));
  return { b, id, ctx, p: { id, tz: null } };
}
const start = async (b: Browser, session: string, body = {}) =>
  json(await battles.POST(b.request("/api/v1/arena/battles", { body: { session_id: session, topic: "mitochondria", difficulty: "hard", ...body } })));
const ask = async (b: Browser, id: string) => json(await question.GET(b.request(`/api/v1/arena/battles/${id}/question?move=strike`), params({ id })));
const reply = async (b: Browser, id: string, q: number, answer: string) =>
  json(await answerRoute.POST(b.request(`/api/v1/arena/battles/${id}/answer`, { body: { question_id: q, answer } }), params({ id })));
/** The next right answer ends the fight. */
const almostBeaten = (id: string) => run("UPDATE arena_battles SET boss_json = json_set(boss_json, '$.current_hp', 1), boss_hp = 1 WHERE id = ?", id);
const strike = async (b: Browser, id: string, answer = "ATP") => reply(b, id, (await ask(b, id)).question.id, answer);
const pay = (ctx: RequestContext, id: number, xp: number, coins: number) => recordRewardEvent(ctx, id, "test", xp, coins, null, `t:${Math.random()}`);

describe("levels and quests", () => {
  it("every level reached pays its coins once, whatever the XP came from", async () => {
    const { ctx, id } = await player();
    const r = await pay(ctx, id, 700, 0);                                    // straight to level 4
    expect(r.level).toBe(4);
    expect(r.coins).toBe(LEVEL_UP_COINS * (2 + 3 + 4));
    expect((await pay(ctx, id, 0, 0)).coins).toBe(r.coins);
  });

  it("after a quest reset, no quest comes back whose reward was already claimed today", async () => {
    const { b, ctx, p } = await player();
    const today = localDate(null);
    const first = (await json(await quests.GET(b.request("/api/v1/daily-quests")))).quests.map((q: { quest_type: string }) => q.quest_type);
    for (const q of first) await recordRewardEvent(ctx, p.id, "quest_claim", 1, 1, q, `u${p.id}:quest:${today}:${q}`);
    for (let i = 0; i < 6; i++) {
      await applyBuff(ctx, p, "reset_daily_quests");
      const again = (await json(await quests.GET(b.request("/api/v1/daily-quests")))).quests.map((q: { quest_type: string }) => q.quest_type);
      expect(again.filter((q: string) => first.includes(q))).toEqual([]);
    }
  });

  it("two things bought for the hero at the same moment are both kept", async () => {
    const { ctx, id } = await player();
    await pay(ctx, id, 1300, 5000);
    await Promise.all([build.buy(ctx, id, "perk:lucky_coin"), build.buy(ctx, id, "perk:scholar")]);
    const owned = (await one<{ o: string }>("SELECT owned_json AS o FROM hero_state WHERE user_id = ?", id))!.o;
    expect(JSON.parse(owned).sort()).toEqual(["perk:lucky_coin", "perk:scholar"]);
  });

  it("hero XP earned side by side adds up", async () => {
    const { ctx, id } = await player();
    await Promise.all([build.addXp(ctx, id, 30), build.addXp(ctx, id, 40), build.addXp(ctx, id, 50)]);
    expect(await one("SELECT xp FROM hero_state WHERE user_id = ?", id)).toEqual({ xp: 120 });
  });
});

describe("a fight", () => {
  it("is flawless only if no heart was lost, healed since or not", async () => {
    const { b, id } = await player();
    const doc = await uploadPdf(b, "Bio.pdf", BIO);
    const s = await start(b, doc);
    await run("UPDATE arena_battles SET intent_json = ? WHERE id = ?", JSON.stringify({ kind: "attack", name: "Bite", value: 2, description: "" }), s.battle_id);
    await strike(b, s.battle_id, "DNA");
    await run("UPDATE arena_battles SET player_hp = player_max_hp, boss_json = json_set(boss_json, '$.player_effects', json('[]')) WHERE id = ?", s.battle_id);      // a potion, or CONTINUE
    await almostBeaten(s.battle_id);
    expect((await strike(b, s.battle_id)).battle.status).toBe("won");
    expect(await one("SELECT SUM(flawless_wins) AS n FROM bestiary_records WHERE user_id = ?", id)).toEqual({ n: 0 });
  });

  it("won past the day's paid few still counts as a win", async () => {
    const { b, id } = await player();
    const doc = await uploadPdf(b, "Bio.pdf", BIO);
    await run("INSERT INTO daily_action_counts (user_id, action_date, action_type, count, last_ts) VALUES (?, ?, 'boss_defeat', 5, '')", id, localDate(null));
    const s = await start(b, doc, { difficulty: "nightmare" });
    await run("INSERT OR REPLACE INTO daily_quests (user_id, quest_date, quest_type, target_count, reward_xp, reward_coins) VALUES (?, ?, 'defeat_boss', 1, 1, 1)", id, localDate(null));
    await almostBeaten(s.battle_id);
    const r = await strike(b, s.battle_id);
    expect(r.rewards.boss_defeat).toMatchObject({ capped: true });
    expect(await one("SELECT total_bosses_defeated AS wins, nightmare_bosses_defeated AS nightmare FROM user_progress WHERE user_id = ?", id)).toEqual({ wins: 1, nightmare: 1 });
    expect(await one("SELECT completed FROM daily_quests WHERE user_id = ? AND quest_type = 'defeat_boss'", id)).toEqual({ completed: 1 });
  });

  it("keeps a heart healed while the answer was being worked out", async () => {
    const { b, ctx, id, p } = await player();
    const doc = await uploadPdf(b, "Bio.pdf", BIO);
    const s = await start(b, doc);
    await run("UPDATE arena_battles SET player_hp = 4, intent_json = ? WHERE id = ?", JSON.stringify({ kind: "shield", name: "Barrier", value: 1, description: "" }), s.battle_id);
    await run("INSERT INTO user_inventory (user_id, item_id, quantity) VALUES (?, 'potion_health_small', 1)", id);
    const q = (await ask(b, s.battle_id)).question.id;
    const [, healed] = await Promise.all([reply(b, s.battle_id, q, "ATP"), arena.useItem(ctx, p, s.battle_id, "heal")]);
    expect(healed.ok).toBe(true);
    expect(await one("SELECT player_hp AS hp, answered FROM arena_battles WHERE id = ?", s.battle_id)).toEqual({ hp: 5, answered: 1 });
  });

  it("never names the false answer a creature slipped in", async () => {
    const { b } = await player();
    const doc = await uploadPdf(b, "Bio.pdf", BIO);
    const s = await start(b, doc);
    await run("UPDATE arena_battles SET boss_json = json_set(boss_json, '$.mech', json('{\"illusion\":{\"seq\":1,\"option\":\"FAKE\"}}')) WHERE id = ?", s.battle_id);
    const again = await start(b, doc);
    expect(again.resumed).toBe(true);
    expect(JSON.stringify(again)).not.toContain("FAKE");
  });

  it("asks a batch of questions of the model once, however many requests want it", async () => {
    const { b, ctx, id } = await player();
    const doc = await uploadPdf(b, "Bio.pdf", BIO);
    const s = await start(b, doc);
    await settleBackground();
    const caller = await callerFor(ctx, await requireUser(b.request("/api/v1/hud"), ctx));
    const before = world.llm.calls.length;
    await Promise.all([1, 2, 3].map(() => questions.fillOnce(ctx, caller, s.battle_id, id, 1)));
    expect(world.llm.calls.length - before).toBe(1);
  });
});

describe("an expedition's fight", () => {
  it("counts as a win, and taunting its boss pays more gold", async () => {
    const gold = async (name: string, taunted: boolean) => {
      const { b, id } = await player(name);
      const doc = await uploadPdf(b, "Bio.pdf", BIO);
      const r = await json(await runs.POST(b.request("/api/v1/arena/runs", { body: { session_id: doc, difficulty: "easy" } })));
      const t = await json(await travelRoute.POST(b.request(`/api/v1/arena/runs/${r.run.run_id}/travel`, { body: { node_id: r.run.reachable[0] } }), params({ id: r.run.run_id })));
      if (taunted) await run("UPDATE arena_battles SET boss_json = json_set(boss_json, '$.mods.taunted', json('true')) WHERE id = ?", t.battle_id);
      await almostBeaten(t.battle_id);
      const won = await strike(b, t.battle_id);
      expect(await one("SELECT total_bosses_defeated AS n FROM user_progress WHERE user_id = ?", id)).toEqual({ n: 1 });
      return won.battle.result.run.gold_gained as number;
    };
    const plain = await gold("calm", false);
    expect(await gold("loud", true)).toBe(Math.round(plain * 1.25));
  });
});
