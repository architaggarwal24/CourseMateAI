/** @vitest-environment node */
// The quest board: weekly trials picked for the week, Bestiary hunts that find lost pages, the champion's
// story, every seal broken once.
import { beforeEach, describe, expect, it } from "vitest";
import * as questsRoute from "@/app/api/v1/quests/route";
import * as claimRoute from "@/app/api/v1/quests/claim/route";
import * as bestiary from "@/app/api/v1/bestiary/route";
import * as question from "@/app/api/v1/arena/battles/[id]/question/route";
import * as answerRoute from "@/app/api/v1/arena/battles/[id]/answer/route";
import { requestContext } from "../context";
import { type Browser, fakeMailer, json } from "../test/auth-helpers";
import { type LocalPlatform } from "../test/platform";
import { params, person, uploadPdf } from "../test/flows";
import { onChatAnswered, onReviewGraded } from "./hooks";
import { HUNT_REWARD, STORIES, huntsWanted } from "./scrolls";
import { TRIALS, trialsFor, weekOf } from "./trials";
import { markActive } from "./progression";
import { localDate } from "./store";
import { fightEvents, scrollEvent } from "./scroll-events";
import { gameScript, serverTest, startFight } from "../test/server";

const rec = (wins: number, extra: Record<string, unknown> = {}) => ({ wins, flawlessWins: 0, nightmareWins: 0, baneFound: false, lostPage: false, ...extra });
const recs = (m: Record<string, number>) => new Map(Object.entries(m).map(([s, w]) => [s, rec(w)])) as never;

describe("the rules", () => {
  it("a week runs Monday to Sunday (ISO weeks)", () => {
    expect(weekOf("2026-11-08")).toBe("2026-W45");             // a Sunday
    expect(weekOf("2026-11-09")).toBe("2026-W46");             // the Monday after
    expect(weekOf("2027-01-01")).toBe("2026-W53");             // a Friday that still belongs to 2026's last week
    expect(weekOf("2026-01-01")).toBe("2026-W01");
  });

  it("three different trials per week, the same all week, different from week to week", () => {
    const a = trialsFor(7, "2026-W45");
    expect(a).toHaveLength(3);
    expect(new Set(a.map((t) => t.id)).size).toBe(3);
    expect(trialsFor(7, "2026-W45")).toEqual(a);
    const weeks = ["2026-W46", "2026-W47", "2026-W48", "2026-W49"].map((w) => trialsFor(7, w).map((t) => t.id).join());
    expect(new Set([a.map((t) => t.id).join(), ...weeks]).size).toBeGreaterThan(1);
  });

  it("hunts: open creatures never beaten first, then Elder forms whose lost page is still missing; never the Nemesis", () => {
    expect(huntsWanted(recs({}))).toEqual(["hunt:minotaur", "hunt:cyclops", "hunt:oni", "hunt:kitsune"]);
    const some = huntsWanted(recs({ minotaur: 1 }));
    expect(some.slice(0, 3)).toEqual(["hunt:cyclops", "hunt:oni", "hunt:kitsune"]);
    expect(some).toContain("hunt:elder:minotaur");
    const found = new Map([["minotaur", rec(1, { lostPage: true })]]) as never;
    expect(huntsWanted(found)).not.toContain("hunt:elder:minotaur");
    expect(huntsWanted(recs({ minotaur: 1, oni: 1, naga: 1, sphinx: 1 }))).not.toContain("hunt:ammit");
  });

  it("a won fight sets off its creature, its champion and (on hard) the trials of iron", () => {
    expect(fightEvents({ species: "oni", difficulty: "easy", champion: "asha" })).toEqual(["win:oni", "win_as:asha"]);
    expect(fightEvents({ species: "oni", difficulty: "nightmare", champion: "asha" })).toEqual(
      ["win:oni", "win_as:asha", "nightmare_win:oni", "hard_win", "hard_win_as:asha"]);
  });

  it("every champion has a three-chapter story", () => {
    for (const s of Object.values(STORIES)) expect(s).toHaveLength(3);
  });
});

// ── through the routes ────────────────────────────────────────────────────────────────────────────────────────
let p: LocalPlatform;
let mail: ReturnType<typeof fakeMailer>;
const BIO = [{ page: 1, text: "Graph algorithms. Breadth first search visits neighbours level by level." }];

const world = serverTest({ script: gameScript() });
beforeEach(() => { ({ p, mail } = world); });

const board = async (b: Browser) => json(await questsRoute.GET(b.request("/api/v1/quests")));
const claim = (b: Browser, id: string) => claimRoute.POST(b.request("/api/v1/quests/claim", { body: { id } }));
const uid = async (b: Browser) => {
  const req = b.request("/api/v1/quests");
  const ctx = await requestContext(req);
  const s = await ctx.auth.api.getSession({ headers: req.headers });
  return Number(s!.user.id);
};
const happen = async (b: Browser, events: string[], amount = 1) => {
  const ctx = await requestContext(b.request("/api/v1/quests"));
  await scrollEvent(ctx, await uid(b), events, amount);
};

describe("the board in play", () => {
  it("posts today's quests, three trials, two hunts and the champion's first chapter", async () => {
    const b = await person(mail, "a@example.com", "alpha");
    const q = await board(b);
    expect(q.daily.length).toBeGreaterThan(0);
    expect(q.weekly).toHaveLength(3);
    expect(q.weekly[0]).toMatchObject({ kind: "weekly", completed: false, claimed: false, progress: 0 });
    expect(q.hunts.map((h: { id: string }) => h.id)).toEqual(["hunt:minotaur", "hunt:cyclops"]);
    expect(q.hunts[0]).toMatchObject({ reward: HUNT_REWARD[1], call: { place: "arena", topic: "graph algorithms" }, lost_page: "minotaur" });
    expect(q.story).toMatchObject({ champion: "kaien", chapters_done: 0, scroll: { id: "story:kaien:1", kind: "story", target: 1 } });
    // reading it again posts nothing new
    const again = await board(b);
    expect(again.weekly.map((w: { id: string }) => w.id)).toEqual(q.weekly.map((w: { id: string }) => w.id));
  }, 60_000);

  it("a hunt's seal breaks once: its reward, and the creature's lost page in the book", async () => {
    const b = await person(mail, "h@example.com", "hunter");
    await board(b);
    expect((await json(await claim(b, "hunt:minotaur"))).error.code).toBe("scroll_not_done");
    await happen(b, ["win:minotaur"]);
    expect((await board(b)).hunts[0]).toMatchObject({ id: "hunt:minotaur", completed: true, progress: 1 });
    const c = await json(await claim(b, "hunt:minotaur"));
    expect(c).toMatchObject({ ok: true, kind: "hunt", reward: HUNT_REWARD[1], lost_page: "minotaur" });
    expect((await json(await claim(b, "hunt:minotaur"))).error.code).toBe("scroll_claimed");
    const book = await json(await bestiary.GET(b.request("/api/v1/bestiary")));
    expect(book.creatures.find((x: { species: string }) => x.species === "minotaur").lost_page).toBe(true);
    // the claimed hunt leaves the board and another takes its place
    expect((await board(b)).hunts.map((h: { id: string }) => h.id)).toEqual(["hunt:cyclops", "hunt:oni"]);
    expect((await claim(b, "nonsense")).status).toBe(404);
  }, 60_000);

  it("a weekly trial counts its action; the champion's story moves to the next chapter once claimed", async () => {
    const b = await person(mail, "w@example.com", "weekly");
    const q = await board(b);
    const trial = TRIALS.find((t) => t.id === q.weekly[0].id)!;
    await happen(b, [trial.event], trial.target - 1);
    expect((await board(b)).weekly[0]).toMatchObject({ completed: false, progress: trial.target - 1 });
    await happen(b, [trial.event], 5);
    expect((await board(b)).weekly[0]).toMatchObject({ completed: true, progress: trial.target });
    expect(await json(await claim(b, trial.id))).toMatchObject({ ok: true, reward: trial.reward });

    await happen(b, ["win_as:kaien"]);
    expect((await json(await claim(b, "story:kaien:1"))).ok).toBe(true);
    expect((await board(b)).story).toMatchObject({ chapters_done: 1, scroll: { id: "story:kaien:2", progress: 0, target: 2 } });
  }, 60_000);

  it("the week's trials count from its first deed, before the board is ever opened", async () => {
    const b = await person(mail, "early@example.com", "early");
    const ctx = await requestContext(b.request("/api/v1/quests")), id = (await p.env.DB.prepare("SELECT id FROM user WHERE email = 'early@example.com'").first<{ id: number }>())!.id;
    const mine = trialsFor(id, weekOf(localDate(null)));
    for (const t of mine) { await markActive(ctx, { id, tz: null }); await scrollEvent(ctx, id, [t.event]); }
    const board = await json(await questsRoute.GET(b.request("/api/v1/quests")));
    expect(board.weekly.map((q: { progress: number }) => q.progress)).toEqual([1, 1, 1]);
  });

  it("a graded review card moves the week's Trial of Memory on", async () => {
    const b = await person(mail, "r@example.com", "reviewer");
    const trial = (await board(b)).weekly[0].id;
    await p.env.DB.prepare("UPDATE quest_scrolls SET event = 'review_card' WHERE scroll_id = ?").bind(trial).run();
    await onReviewGraded(await requestContext(b.request("/api/v1/quests")), { id: await uid(b), tz: "UTC" }, { due: 3, reviewed_today: 1 });
    expect((await board(b)).weekly.find((w: { id: string }) => w.id === trial)).toMatchObject({ progress: 1 });
  }, 60_000);

  it("a question of 20 words or more counts for the daily quest that asks for detailed ones; a short one doesn't", async () => {
    const b = await person(mail, "d@example.com", "deepasker");
    const ctx = await requestContext(b.request("/api/v1/quests")), me = { id: await uid(b), tz: "UTC" };
    await onChatAnswered(ctx, me, "What is BFS?", false);
    await p.env.DB.prepare("UPDATE daily_quests SET quest_type = 'ask_deep_questions', current_count = 0, completed = 0, target_count = 5 WHERE rowid = (SELECT MIN(rowid) FROM daily_quests)").run();
    const count = async () => (await p.env.DB.prepare("SELECT current_count AS n FROM daily_quests WHERE quest_type = 'ask_deep_questions'").first<{ n: number }>())!.n;
    await onChatAnswered(ctx, me, "What is BFS?", false);
    expect(await count()).toBe(0);
    await onChatAnswered(ctx, me, `Why does ${"breadth first search visit every neighbour level by level ".repeat(3)}?`, false);
    expect(await count()).toBe(1);
  }, 60_000);

  it("a real won fight sets off the hunt for its creature and the champion's chapter", async () => {
    const b = await person(mail, "f@example.com", "fighter");
    const id = await uploadPdf(b, "Graphs.pdf", BIO);
    await board(b);
    const s = await startFight(b, { session_id: id, topic: "graph algorithms", difficulty: "easy" });
    expect(s.boss.species).toBe("minotaur");
    await p.env.DB.prepare("UPDATE arena_battles SET boss_json = json_set(boss_json, '$.current_hp', 1), boss_hp = 1, shield = 0 WHERE id = ?").bind(s.battle_id).run();
    const qn = await json(await question.GET(b.request(`/api/v1/arena/battles/${s.battle_id}/question?move=strike`), params({ id: s.battle_id })));
    const r = await json(await answerRoute.POST(b.request(`/api/v1/arena/battles/${s.battle_id}/answer`, { body: { question_id: qn.question.id, answer: "ATP" } }), params({ id: s.battle_id })));
    expect(r.battle.status).toBe("won");
    const q = await board(b);
    expect(q.hunts.find((h: { id: string }) => h.id === "hunt:minotaur")).toMatchObject({ completed: true });
    expect(q.story.scroll).toMatchObject({ id: "story:kaien:1", completed: true });
  }, 60_000);
});
