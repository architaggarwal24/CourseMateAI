/** @vitest-environment node */
// The taunt: once a fight the boss rages, the ultimate charges +50, and the win pays +25%. And the victory
// emotes: free ones, shop ones, achievement ones.
import { beforeEach, describe, expect, it } from "vitest";
import * as battleOne from "@/app/api/v1/arena/battles/[id]/route";
import * as question from "@/app/api/v1/arena/battles/[id]/question/route";
import * as answerRoute from "@/app/api/v1/arena/battles/[id]/answer/route";
import * as tauntRoute from "@/app/api/v1/arena/battles/[id]/taunt/route";
import * as emotesRoute from "@/app/api/v1/emotes/route";
import { requestContext } from "../context";
import { type Browser, fakeMailer, json } from "../test/auth-helpers";
import { type LocalPlatform } from "../test/platform";
import { params, person, uploadPdf } from "../test/flows";
import { gameScript, serverTest, startFight } from "../test/server";

let p: LocalPlatform;
let mail: ReturnType<typeof fakeMailer>;
const BIO = [{ page: 1, text: "Graph algorithms. Breadth first search visits neighbours level by level." }];

const world = serverTest({ script: gameScript() });
beforeEach(() => { ({ p, mail } = world); });

const db = () => p.env.DB;
const uid = async (b: Browser) => {
  const req = b.request("/api/v1/emotes");
  const ctx = await requestContext(req);
  return Number((await ctx.auth.api.getSession({ headers: req.headers }))!.user.id);
};
const start = async (b: Browser, id: string) =>
  startFight(b, { session_id: id, topic: "graph algorithms", difficulty: "easy" });
const doTaunt = (b: Browser, id: string) => tauntRoute.POST(b.request(`/api/v1/arena/battles/${id}/taunt`, { body: {} }), params({ id }));
async function win(b: Browser, id: string) {
  await db().prepare("UPDATE arena_battles SET boss_json = json_set(boss_json, '$.current_hp', 1), boss_hp = 1, shield = 0 WHERE id = ?").bind(id).run();
  const q = await json(await question.GET(b.request(`/api/v1/arena/battles/${id}/question?move=strike`), params({ id })));
  return json(await answerRoute.POST(b.request(`/api/v1/arena/battles/${id}/answer`, { body: { question_id: q.question.id, answer: "ATP" } }), params({ id })));
}

describe("the taunt", () => {
  it("once a fight: the boss rages, the ultimate charges, and the win pays a quarter more", async () => {
    const b = await person(mail, "t@example.com", "taunter");
    const id = await uploadPdf(b, "Graphs.pdf", BIO);
    const s = await start(b, id);
    expect(s.battle).toMatchObject({ taunted: false, rage: false });
    const t = await json(await doTaunt(b, s.battle_id));
    expect(t).toMatchObject({ ok: true, taunt: { meter_gain: 50, enraged: true, bonus_pct: 25 }, battle: { taunted: true, rage: true, phase: 2 } });
    expect(t.battle.kit.meter).toBe(50);
    const again = await doTaunt(b, s.battle_id);
    expect(again.status).toBe(409);
    expect((await json(again)).error.code).toBe("taunt_used");

    await win(b, s.battle_id);
    const done = await json(await battleOne.GET(b.request(`/api/v1/arena/battles/${s.battle_id}`), params({ id: s.battle_id })));
    const paid = done.battle.rewards.boss_defeat;
    expect(done.battle.result.taunt_bonus).toEqual({ xp: Math.round(paid.xp_gained * 0.25), coins: Math.round(paid.coins_gained * 0.25) });
    expect((await doTaunt(b, s.battle_id)).status).toBe(409);                        // the fight is over
  }, 60_000);

  it("a fight without a taunt pays no bonus", async () => {
    const b = await person(mail, "n@example.com", "calm");
    const id = await uploadPdf(b, "Graphs.pdf", BIO);
    const s = await start(b, id);
    await win(b, s.battle_id);
    const done = await json(await battleOne.GET(b.request(`/api/v1/arena/battles/${s.battle_id}`), params({ id: s.battle_id })));
    expect(done.battle.result.taunt_bonus).toBeUndefined();
  }, 60_000);
});

describe("victory emotes", () => {
  it("three free, three in the shop, four from achievements", async () => {
    const b = await person(mail, "e@example.com", "emoter");
    const e0 = await json(await emotesRoute.GET(b.request("/api/v1/emotes")));
    const owned = (e: { emotes: { id: string; owned: boolean }[] }) => e.emotes.filter((x) => x.owned).map((x) => x.id).sort();
    expect(e0.emotes).toHaveLength(10);
    expect(owned(e0)).toEqual(["emote_bow", "emote_flex", "emote_gg"]);
    const me = await uid(b);
    await db().prepare("UPDATE user_avatar SET owned_json = '[\"emote_dance\"]' WHERE user_id = ?").bind(me).run();
    await db().prepare("INSERT INTO user_achievements (user_id, achievement_id, unlocked_at) VALUES (?, 'first_boss', '2026-11-08')").bind(me).run();
    const e1 = await json(await emotesRoute.GET(b.request("/api/v1/emotes")));
    expect(owned(e1)).toEqual(["emote_bow", "emote_dance", "emote_flex", "emote_gg", "emote_heart"]);
    expect(e1.emotes.find((x: { id: string }) => x.id === "emote_crown")).toMatchObject({ owned: false, how: "Defeat 10 bosses" });
  }, 60_000);
});
