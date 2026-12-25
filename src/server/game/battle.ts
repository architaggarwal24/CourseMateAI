// A battle as it is stored, and the parts of it a player may see.
import type { RequestContext } from "../context";
import { arenaBattles, arenaQuestions, courseDocuments, courses, documents } from "../db/schema";
import { HttpError } from "../http";
import { and, eq } from "drizzle-orm";
import { questionTier, type BattleQuestion } from "./arena-ai";
import { err, iso, MAX_PAUSES, comboLevel, continueCoins, DEFAULT_MOVE, heavyCost, INSIGHT_FOCUS, isWeakness, J, lockedMoves, MAX_CONTINUES, mechanicHud, questionLimit, relicsOf, spellCost, type Row, type QRow } from "./arena-rules";
import type { Boss, Intent } from "./boss";
import * as effects from "./effects";
import * as kits from "./kits";
import * as tome from "./tome";
import type { BossProfile } from "@/lib/arena/types";

export const row = (ctx: RequestContext, id: string, userId: number) =>
  ctx.db.select().from(arenaBattles).where(and(eq(arenaBattles.id, String(id)), eq(arenaBattles.userId, userId))).get();
export async function need(ctx: RequestContext, id: string, userId: number): Promise<Row> {
  const b = await row(ctx, id, userId);
  if (!b) throw new HttpError(404, "battle_not_found", "We couldn't find that battle.");
  return b;
}
export const qrow = (ctx: RequestContext, battleId: string, seq: number) =>
  ctx.db.select().from(arenaQuestions).where(and(eq(arenaQuestions.battleId, battleId), eq(arenaQuestions.seq, seq))).get();

type BattleChange = Omit<Partial<Row>, "bossJson">;

/** Nobody changed the battle since `b` was read (the turn, a potion, another tab, the boss's lines landing). */
export const unchanged = (b: Row) =>
  and(eq(arenaBattles.id, b.id), eq(arenaBattles.updatedAt, b.updatedAt), eq(arenaBattles.bossJson, b.bossJson), eq(arenaBattles.playerHp, b.playerHp), eq(arenaBattles.focus, b.focus));

/**
 * Write a battle back after changing its boss record, only if it is `unchanged`. False: nothing was written.
 */
async function saveBoss(ctx: RequestContext, b: Row, boss: Boss, set: BattleChange = {}): Promise<boolean> {
  const done = await ctx.db.update(arenaBattles).set({ updatedAt: iso(), ...set, bossJson: JSON.stringify(boss) })
    .where(unchanged(b)).returning({ id: arenaBattles.id }).all();
  return done.length > 0;
}

/**
 * Change a battle's boss record: `change` edits it and says what else to set (null: leave everything as it is). When
 * the battle changed meanwhile, again from a fresh read. Returns the battle as it is afterwards.
 */
export async function changeBoss(ctx: RequestContext, battleId: string, userId: number,
  change: (boss: Boss, b: Row) => Promise<BattleChange | null> | BattleChange | null): Promise<Row> {
  for (let i = 0; i < 5; i++) {
    const b = await need(ctx, battleId, userId);
    const boss: Boss = J(b.bossJson, {});
    const set = await change(boss, b);
    if (!set) return b;
    if (await saveBoss(ctx, b, boss, set)) return need(ctx, battleId, userId);
  }
  throw err("battle_busy", "The fight changed meanwhile. Try again.");
}

export function state(b: Row) {
  const boss: Boss = J(b.bossJson, {});
  return {
    battle_id: b.id, status: b.status, session_id: b.sessionId, topic: b.topic, difficulty: b.difficulty, phase: b.phase, rage: !!boss.rage, prepared: !!boss.prepared,
    boss: { name: boss.name, hp: b.bossHp, max_hp: b.bossMaxHp, species: boss.species, title: boss.title, origin: boss.origin },
    /** a season's boss fights on its own stage. */
    stage: boss.stage ?? null, season: boss.season ?? null,
    player: { hp: b.playerHp, max_hp: b.playerMaxHp }, combo: b.combo, max_combo: b.maxCombo, answered: b.answered, correct: b.correct,
    heals_used: b.healsUsed, fifty_used: b.fiftyUsed, gear: boss.gear ?? {}, mode: b.mode, run_id: b.runId, gauntlet_id: b.gauntletId ?? null, focus: b.focus,
    focus_cap: b.focusCap, shield: b.shield, intent: b.intentJson && b.status === "active" ? J(b.intentJson, null) : null,
    relics: [...relicsOf(boss)].sort(), heavy_cost: heavyCost(boss), question_issued: b.status === "active" && b.currentSeq !== null,
    spell_cost: { insight: spellCost("insight", boss), timewarp: spellCost("timewarp", boss) }, mechanic: mechanicHud(boss, b.difficulty),
    kit: boss.kit ? kits.kitHud(boss.kit) : null, tier: boss.tier ?? 1, bane: tome.baneHud(boss), taunted: !!boss.mods?.taunted,
    effects: effects.hud(boss), locked_moves: lockedMoves(boss), silenced: effects.silenced(boss), cursed: effects.cursed(boss),
    combo_level: comboLevel(b.combo), score: boss.score?.total ?? 0, finale: !!boss.finale?.armed,
    paused: !!boss.paused, pauses_left: Math.max(0, MAX_PAUSES - Number(boss.pauses ?? 0)),
    hints: Number(boss.hints ?? 0),
    insight: boss.mods?.insight ? { fifty: !!boss.mods.insight.fifty, focus: INSIGHT_FOCUS } : null,
    down: b.status === "active" && boss.down ? { deadline: boss.down.deadline, continues: Number(boss.continues ?? 0), max: MAX_CONTINUES,
      coins: continueCoins(Number(boss.continues ?? 0)), can_continue: Number(boss.continues ?? 0) < MAX_CONTINUES } : null,
    ...(b.status !== "active" ? { result: J(b.resultJson, {}), rewards: J(b.rewardsJson, null) } : {}),
  };
}

const PROFILE = ["name", "species", "origin", "title", "target_concepts", "tagline", "personality", "special_ability", "weakness", "phase2_taunts", "intro_taunt"] as const satisfies readonly (keyof BossProfile)[];
/** What the player is told about the boss: named field by field, as the record also holds what would give an answer away. */
export function publicBoss(b: Row): BossProfile {
  const boss = J<Boss>(b.bossJson, {});
  return Object.fromEntries(PROFILE.filter((k) => boss[k] !== undefined).map((k) => [k, boss[k]])) as unknown as BossProfile;
}

export function publicQuestion(q: QRow, b: Row) {
  const question = J<BattleQuestion>(q.questionJson, {} as BattleQuestion);
  const removed: string[] = J(q.removedJson, []);
  const boss: Boss = J(b.bossJson, {});
  const intent: Partial<Intent> = J(b.intentJson, {});
  return {
    special: intent.special ? intent.kind : null, riddle: intent.kind === "riddle", id: q.seq, number: b.answered + 1,
    question: question.question, options: J<string[]>(q.optionsJson, []).filter((o) => !removed.includes(o)), concept: question.concept,
    difficulty: question.difficulty, phase: q.phase, move: q.move || DEFAULT_MOVE, tier: questionTier(question.difficulty, b.difficulty),
    weakness: isWeakness(boss, question), fifty_used: removed.length >= 2, timewarped: !!q.timewarped, time_limit: questionLimit(boss, q),
    effects: q.status === "issued" ? effects.questionFx(boss) : null, finale: boss.finale?.seq === q.seq,
    expires_at: q.deadlineAt, seconds_left: Math.round(Math.max(0, (Date.parse(q.deadlineAt!) - Date.now()) / 1000) * 10) / 10,
  };
}

/** The documents a battle's questions come from (a document, or a course's ready ones). */
export async function docsFor(ctx: RequestContext, userId: number, sessionId: string) {
  const d = await ctx.db.select().from(documents).where(and(eq(documents.id, sessionId), eq(documents.userId, userId), eq(documents.status, "ready"))).get();
  if (d) return [{ id: d.id, name: d.filename }];
  const c = await ctx.db.select().from(courses).where(and(eq(courses.id, sessionId), eq(courses.userId, userId))).get();
  if (!c) return [];
  const rows = await ctx.db.select({ d: documents }).from(courseDocuments).innerJoin(documents, eq(documents.id, courseDocuments.documentId))
    .where(eq(courseDocuments.courseId, c.id)).orderBy(courseDocuments.position).all();
  return rows.filter((r) => r.d.status === "ready").map((r) => ({ id: r.d.id, name: r.d.filename }));
}
