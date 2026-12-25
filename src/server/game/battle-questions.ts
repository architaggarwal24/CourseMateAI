// A fight's questions. A fight is PREPARED before it starts (prepare: the whole fight's questions, normal and enraged,
// written side by side), so it never stops to wait for the model. Long fights are topped up in the background
// (ctx.waitUntil) well before they run low; a model failure never decides a fight: the request is retryable.
import type { Caller } from "../ai/run";
import type { RequestContext } from "../context";
import { arenaBattles, arenaQuestions } from "../db/schema";
import { background } from "../env";
import { HttpError } from "../http";
import * as log from "../log";
import { questionKey } from "../study/text";
import { and, asc, count, eq, ne, sql } from "drizzle-orm";
import { bossFlavor, generateBattleQuiz, questionTier, type BattleQuestion } from "./arena-ai";
import { BATCH_SIZE, J, LOW_WATER, MAX_BATCHES_PER_PHASE, PREPARED, TIER_ORDER, type Row } from "./arena-rules";
import { changeBoss, docsFor, need, row } from "./battle";
import { mergeFlavor, type Boss } from "./boss";

export const attempts = (b: Row, phase: number) => (phase === 1 ? b.genAttempts1 : b.genAttempts2);
export async function poolSize(ctx: RequestContext, battleId: string, phase: number) {
  return (await ctx.db.select({ n: count() }).from(arenaQuestions).where(and(eq(arenaQuestions.battleId, battleId), eq(arenaQuestions.phase, phase), eq(arenaQuestions.status, "queued"))).get())?.n ?? 0;
}

/** Add a batch to the pool: one question per concept (and never the same text twice). */
async function storeBatch(ctx: RequestContext, battleId: string, phase: number, questions: BattleQuestion[]) {
  const b = await ctx.db.select({ boss: arenaBattles.bossJson, difficulty: arenaBattles.difficulty }).from(arenaBattles).where(eq(arenaBattles.id, battleId)).get();
  const nemesis = !!(b && J<Boss>(b.boss, {}).target_concepts);
  const rows = await ctx.db.select({ c: arenaQuestions.conceptKey, t: arenaQuestions.textKey, seq: arenaQuestions.seq }).from(arenaQuestions).where(eq(arenaQuestions.battleId, battleId)).all();
  const concepts = new Set(rows.map((r) => r.c)), texts = new Set(rows.map((r) => r.t));
  let next = Math.max(0, ...rows.map((r) => r.seq)) + 1;
  const fresh: [string, string, BattleQuestion][] = [], repeats: [string, string, BattleQuestion][] = [];
  for (const raw of questions) {
    const q = { ...raw, difficulty: questionTier(raw.difficulty, b?.difficulty ?? "medium") };
    const tk = questionKey(q.question), ck = questionKey(q.concept) || tk;
    if (!tk || texts.has(tk)) continue;
    (concepts.has(ck) && !nemesis ? repeats : fresh).push([ck, tk, q]);
    concepts.add(ck); texts.add(tk);
  }
  // The new questions in one round trip (a D1 batch), one statement each (D1 allows 100 bound parameters per statement).
  const inserts = (fresh.length ? fresh : repeats).map(([ck, tk, q]) =>
    ctx.db.insert(arenaQuestions).values({ battleId, seq: next++, phase, conceptKey: ck, textKey: tk, questionJson: JSON.stringify(q) }).onConflictDoNothing());
  if (inserts.length) await ctx.db.batch(inserts as [typeof inserts[number], ...typeof inserts]);
  const col = phase === 1 ? arenaBattles.genAttempts1 : arenaBattles.genAttempts2;
  await ctx.db.update(arenaBattles).set({ [phase === 1 ? "genAttempts1" : "genAttempts2"]: sql`${col} + 1` }).where(eq(arenaBattles.id, battleId));
}

/** How long a batch may take before another request writes it instead (a Worker that died mid-way never says so). */
const WRITING_MS = 90_000;
/** The opening batches, written together by prepare(). */
const OPENING = 0;

const writing = (boss: Boss, phase: number) => Date.now() - Date.parse(boss.writing?.[phase] ?? "") < WRITING_MS;

/** Say "this batch is being written" (false: it already is, by another request; every batch costs the player an AI call). */
async function startWriting(ctx: RequestContext, battleId: string, userId: number, phase: number): Promise<boolean> {
  let mine = false;
  await changeBoss(ctx, battleId, userId, (boss, b) => {
    mine = b.status === "active" && !writing(boss, phase);
    if (!mine) return null;
    (boss.writing ??= {})[phase] = new Date().toISOString();
    return {};
  });
  return mine;
}
const doneWriting = (ctx: RequestContext, battleId: string, userId: number, phase: number) =>
  changeBoss(ctx, battleId, userId, (boss) => { if (!boss.writing?.[phase]) return null; delete boss.writing[phase]; return {}; });

/** Wait for the batch another request is writing. (Every look is a D1 query, and how many a request may make is limited.) */
async function awaitWriting(ctx: RequestContext, battleId: string, userId: number, phase: number) {
  while (writing(J<Boss>((await need(ctx, battleId, userId)).bossJson, {}), phase)) await new Promise((r) => setTimeout(r, 4000));
}

/** Write ONE batch for a phase, or wait for the one being written. Returns the failure instead of throwing (the caller decides). */
export async function fillOnce(ctx: RequestContext, caller: Caller, battleId: string, userId: number, phase: number, force = false): Promise<unknown> {
  try {
    if (!await startWriting(ctx, battleId, userId, phase)) { await awaitWriting(ctx, battleId, userId, phase); return null; }
    const failed = await writeBatch(ctx, caller, battleId, userId, phase, force);
    await doneWriting(ctx, battleId, userId, phase);
    return failed;
  } catch (e) { return e; }
}

async function writeBatch(ctx: RequestContext, caller: Caller, battleId: string, userId: number, phase: number, force: boolean): Promise<unknown> {
  try {
    const b = await row(ctx, battleId, userId);
    if (!b || b.status !== "active" || (attempts(b, phase) >= MAX_BATCHES_PER_PHASE && !force)) return null;
    const docs = await docsFor(ctx, userId, b.sessionId);
    if (!docs.length) return new HttpError(400, "session_expired", "Your document session has expired. Please upload your PDF again.", "reupload");
    const asked = (await ctx.db.select({ q: arenaQuestions.questionJson }).from(arenaQuestions).where(eq(arenaQuestions.battleId, battleId)).all())
      .map((r) => J<BattleQuestion>(r.q, {} as BattleQuestion).concept).filter(Boolean);
    const boss: Boss = J(b.bossJson, {});
    const quiz = await generateBattleQuiz(ctx, caller, docs, {
      topic: b.topic, difficulty: b.difficulty, n: BATCH_SIZE, asked, phase, targets: boss.target_concepts ?? [], riddles: boss.species === "sphinx",
    });
    await storeBatch(ctx, battleId, phase, quiz);
    return null;
  } catch (e) {
    log.warn(`[coursemate-arena] battle ${battleId}: phase ${phase} questions failed: ${e instanceof Error ? e.message.slice(0, 160) : e}`);
    return e;
  }
}

/**
 * Write the fight's questions before it starts: two phase-1 batches (reading different passages, so they ask about
 * different things) and the enraged phase's batch, side by side. Once this returns the fight never waits for the
 * model again. Safe to call again: a prepared battle returns at once, and one being prepared is waited for. Throws a
 * retryable error only when not even the opening questions could be written (the battle stays; asking again resumes it).
 */
export async function prepare(ctx: RequestContext, caller: Caller, battleId: string, userId: number): Promise<void> {
  const ready = async () => { const b = await need(ctx, battleId, userId); return b.status !== "active" || !!J<Boss>(b.bossJson, {}).prepared; };
  while (!await ready()) {
    if (!await startWriting(ctx, battleId, userId, OPENING)) {
      // somebody is writing them: done, given up, or (its mark ran out) gone. Not ready then: it is this request's turn
      await awaitWriting(ctx, battleId, userId, OPENING);
      continue;
    }
    const work = writeOpening(ctx, caller, battleId, userId).finally(() => doneWriting(ctx, battleId, userId, OPENING));
    background(() => work.catch(() => {}));             // (closing the page doesn't stop it halfway: the next visit finds them written)
    return work;
  }
}

async function writeOpening(ctx: RequestContext, caller: Caller, battleId: string, userId: number): Promise<void> {
  const b = await need(ctx, battleId, userId);
  const docs = await docsFor(ctx, userId, b.sessionId);
  if (!docs.length) throw new HttpError(400, "session_expired", "Your document session has expired. Please upload your PDF again.", "reupload");
  const boss: Boss = J(b.bossJson, {});
  const opts = { topic: b.topic, difficulty: b.difficulty, asked: [], targets: boss.target_concepts ?? [], riddles: boss.species === "sphinx" };
  // the batches land one at a time (each numbers its questions after the last)
  let saving: Promise<void> = Promise.resolve();
  const write = (phase: number, n: number, angle: string) => generateBattleQuiz(ctx, caller, docs, { ...opts, n, phase, angle })
    .then((qs) => { saving = saving.then(() => storeBatch(ctx, battleId, phase, qs)); return saving; });
  const half = Math.ceil(PREPARED.phase1 / 2);
  const results = await Promise.allSettled([
    write(1, half, ""), write(1, PREPARED.phase1 - half, "examples applications details"), write(2, PREPARED.phase2, "advanced tricky"),
  ]);
  await saving.catch(() => {});
  const failure = results.find((r): r is PromiseRejectedResult => r.status === "rejected")?.reason;
  if (failure) log.warn(`[coursemate-arena] battle ${battleId}: a prepared batch failed: ${failure instanceof Error ? failure.message.slice(0, 160) : failure}`);
  // short on openers: one more try, then give up retryably (an expired document says so instead)
  if (await poolSize(ctx, battleId, 1) < PREPARED.minToStart) {
    const again = await fillOnce(ctx, caller, battleId, userId, 1, true);
    if (await poolSize(ctx, battleId, 1) === 0) {
      if (again instanceof HttpError && again.code !== "generation_failed") throw again;
      if (failure instanceof HttpError && failure.code !== "generation_failed") throw failure;
      throw retryable();
    }
  }
  if (await poolSize(ctx, battleId, 2) === 0) await fillOnce(ctx, caller, battleId, userId, 2, true);
  await changeBoss(ctx, battleId, userId, (now) => { if (now.prepared) return null; now.prepared = true; return {}; });
}

/** Background batches: the current phase when it runs low, and phase 2 early so the rage phase never waits. Nothing while the opening ones are still being written. */
export function prefetch(ctx: RequestContext, caller: Caller, battleId: string, userId: number): void {
  background(async () => {
    const b = await row(ctx, battleId, userId);
    if (!b || b.status !== "active" || writing(J(b.bossJson, {}), OPENING)) return;
    if (await poolSize(ctx, battleId, b.phase) <= LOW_WATER && attempts(b, b.phase) < MAX_BATCHES_PER_PHASE) await fillOnce(ctx, caller, battleId, userId, b.phase);
    const fresh = (await row(ctx, battleId, userId))!;
    if (fresh.phase === 1 && fresh.genAttempts2 === 0 && await poolSize(ctx, battleId, 1) > 0) await fillOnce(ctx, caller, battleId, userId, 2);
  });
}

/** The boss's topic lines, in the background: until they land (or if they fail) the creature's own lines are used. */
export function enrich(ctx: RequestContext, caller: Caller, battleId: string, userId: number): void {
  background(async () => {
    const b = await row(ctx, battleId, userId);
    if (!b || b.status !== "active") return;
    const boss: Boss = J(b.bossJson, {});
    if (!boss.flavor_pending) return;
    const docs = await docsFor(ctx, userId, b.sessionId);
    if (!docs.length) return;
    const flavor = await bossFlavor(ctx, caller, docs, boss.species ?? "", b.topic);
    await changeBoss(ctx, battleId, userId, (now, { status }) => { if (status !== "active") return null; mergeFlavor(now, flavor); return {}; });
  });
}

export async function pickQuestion(ctx: RequestContext, battleId: string, phase: number, tier: string, difficulty: string, riddle: boolean) {
  let queued = await ctx.db.select().from(arenaQuestions).where(and(eq(arenaQuestions.battleId, battleId), eq(arenaQuestions.phase, phase), eq(arenaQuestions.status, "queued"))).orderBy(asc(arenaQuestions.seq)).all();
  if (riddle) { const r = queued.filter((q) => J<BattleQuestion>(q.questionJson, {} as BattleQuestion).riddle === true); queued = [...r, ...queued.filter((q) => !r.includes(q))]; }
  for (const wanted of TIER_ORDER[tier]) {
    const q = queued.find((x) => questionTier(J<BattleQuestion>(x.questionJson, {} as BattleQuestion).difficulty, difficulty) === wanted);
    if (q) return q;
  }
  return null;
}

export const poolAnswers = async (ctx: RequestContext, battleId: string, seq: number) =>
  (await ctx.db.select({ q: arenaQuestions.questionJson }).from(arenaQuestions).where(and(eq(arenaQuestions.battleId, battleId), ne(arenaQuestions.seq, seq))).all())
    .map((r) => J<BattleQuestion>(r.q, {} as BattleQuestion).correct_answer || "");
export const poolConcepts = async (ctx: RequestContext, battleId: string) =>
  (await ctx.db.select({ q: arenaQuestions.questionJson }).from(arenaQuestions).where(and(eq(arenaQuestions.battleId, battleId), eq(arenaQuestions.status, "queued"))).all())
    .map((r) => J<BattleQuestion>(r.q, {} as BattleQuestion).concept || "");

/** Not even one question could be written: nothing is lost, and asking again carries on. */
export const retryable = () => new HttpError(503, "battle_generation_failed", "The boss is gathering its thoughts. Please try again in a moment.", "retry", { retryable: true });
