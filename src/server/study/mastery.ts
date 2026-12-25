// Concept mastery: which concepts of a document a user
// keeps getting wrong. Written by quiz answers, flashcard and review grades, exams and the arena. A wrong
// answer keeps the question for the review deck and puts it in the review queue.
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import type { CurrentUser, RequestContext } from "../context";
import { conceptMastery, courses, documents, missedQuestions } from "../db/schema";
import { batched, conceptKey, grade, queueCard, reviewAllowed, roomFor } from "./review";
import { questionKey } from "./text";
import { DAY_MS, stamp } from "../time";
import { courseHash, studiedOn } from "./hash";

const MAX_CONCEPT_CHARS = 200;
const RECENCY_HALF_LIFE_DAYS = 7;

/** The content hash of the user's document, or `course:<id>` for a course of theirs; null if not theirs. */
export async function docHashFor(ctx: RequestContext, userId: number, sessionId: string): Promise<string | null> {
  const d = await ctx.db.select({ h: documents.fileHash }).from(documents).where(and(eq(documents.id, sessionId), eq(documents.userId, userId))).get();
  if (d) return d.h;
  const c = await ctx.db.select({ id: courses.id }).from(courses).where(and(eq(courses.id, sessionId), eq(courses.userId, userId))).get();
  return c ? courseHash(c.id) : null;
}

export interface MissedQuestion { question?: unknown; correct_answer?: unknown; explanation?: unknown }

export interface Answer { concept: unknown; correct: boolean; question?: MissedQuestion | null }

/**
 * Count answers, in order (a concept's wrong streak depends on it): the concept's counters, and a miss kept for the
 * review deck and put in the review queue. The counters now, by concept key. A handful of round trips for a whole
 * exam (each is a hop from the Worker to the database).
 */
export async function recordAll(ctx: RequestContext, userId: number, docHash: string, answers: Answer[],
  { source = "arena", now = new Date() }: { source?: string; now?: Date } = {}) {
  const t = stamp(now);
  const counted = !docHash ? [] : answers.flatMap(({ concept: raw, correct, question }) => {
    const concept = String(raw ?? "").split(/\s+/).filter(Boolean).join(" ").slice(0, MAX_CONCEPT_CHARS);
    const key = conceptKey(concept);
    if (!key) return [];
    const text = String(question?.question ?? "").trim();
    return [{ key, concept, correct, missed: correct || !text ? null : {
      text, textKey: questionKey(text).slice(0, 500) || key, back: String(question?.correct_answer ?? ""), explanation: String(question?.explanation ?? ""),
      card: queueCard(ctx, userId, docHash, { front: text, back: question?.correct_answer, explanation: question?.explanation, concept,
        source: ["arena", "quiz", "exam"].includes(source) ? source : "arena" }, now),
    } }];
  });
  type Counters = { key: string; concept: string; seen: number; correct: number; wrong_streak: number };
  if (!counted.length) return new Map<string, Counters>();
  const misses = counted.flatMap((c) => c.missed ?? []);
  const room = await roomFor(ctx, userId, docHash, {
    concepts: counted.map((c) => c.key), missed: misses.map((m) => m.textKey), items: misses.flatMap((m) => m.card?.key ?? []),
  });
  const kept = counted.filter((c) => room.concepts.ok.has(c.key));
  const keys = [...new Set(kept.map((c) => c.key))];
  const writes = kept.flatMap(({ key, concept, correct, missed }) => [
    ctx.db.insert(conceptMastery).values({
      userId, docHash, conceptKey: key, concept, seen: 1, correct: correct ? 1 : 0, wrongStreak: correct ? 0 : 1,
      lastSeenAt: t, lastWrongAt: correct ? null : t,
    }).onConflictDoUpdate({
      target: [conceptMastery.userId, conceptMastery.docHash, conceptMastery.conceptKey],
      set: {
        concept, seen: sql`${conceptMastery.seen} + 1`, correct: sql`${conceptMastery.correct} + excluded.correct`,
        wrongStreak: sql`CASE WHEN excluded.correct = 1 THEN 0 ELSE ${conceptMastery.wrongStreak} + 1 END`,
        lastSeenAt: t, lastWrongAt: sql`COALESCE(excluded.last_wrong_at, ${conceptMastery.lastWrongAt})`,
      },
    }),
    ...(missed && room.missed.ok.has(missed.textKey) ? [ctx.db.insert(missedQuestions).values({
      userId, docHash, textKey: missed.textKey, conceptKey: key, concept, source,
      question: missed.text.slice(0, 2000), correctAnswer: missed.back.slice(0, 1000), explanation: missed.explanation.slice(0, 2000) || null, missedAt: t,
    }).onConflictDoUpdate({ target: [missedQuestions.userId, missedQuestions.docHash, missedQuestions.textKey], set: { missedAt: t, source } })] : []),
    ...(missed?.card && room.items.ok.has(missed.card.key) ? [missed.card.statement] : []),
  ]);
  const counters = ctx.db.select({ key: conceptMastery.conceptKey, concept: conceptMastery.concept, seen: conceptMastery.seen, correct: conceptMastery.correct, wrong_streak: conceptMastery.wrongStreak })
    .from(conceptMastery).where(and(eq(conceptMastery.userId, userId), eq(conceptMastery.docHash, docHash), inArray(conceptMastery.conceptKey, keys)));
  if (!keys.length) return new Map<string, Counters>();
  const rows = (await batched(ctx, [...writes, counters])).at(-1) as Counters[];
  return new Map(rows.map((r) => [r.key, r]));
}

/** Count one answer about `concept`. Its new counters, or null when there is no usable concept. */
export async function record(ctx: RequestContext, userId: number, docHash: string, concept: unknown, correct: boolean,
  { question, ...how }: { question?: MissedQuestion | null; source?: string; now?: Date } = {}) {
  const [row] = (await recordAll(ctx, userId, docHash, [{ concept, correct, question }], how)).values();
  return row ? { concept: row.concept, seen: row.seen, correct: row.correct, wrong_streak: row.wrong_streak } : null;
}

/** How much a concept needs work: its misses, and more for the ones in a row right now. */
export const weakness = (misses: number, wrongStreak: number) => misses + 1.5 * wrongStreak;

/** Concepts answered wrong at least once (a course's: on it or on any of its PDFs), weakest first (misses, the current wrong streak, how recent). */
export async function weakConcepts(ctx: RequestContext, userId: number, docHash: string, limit = 8, now = new Date()) {
  const rows = await ctx.db.select({
    concept: sql<string>`max(${conceptMastery.concept})`, seen: sql<number>`sum(${conceptMastery.seen})`, correct: sql<number>`sum(${conceptMastery.correct})`,
    wrongStreak: sql<number>`max(${conceptMastery.wrongStreak})`, lastWrongAt: sql<string | null>`max(${conceptMastery.lastWrongAt})`,
  }).from(conceptMastery).where(and(eq(conceptMastery.userId, userId), studiedOn(conceptMastery.docHash, docHash)))
    .groupBy(conceptMastery.conceptKey).having(sql`sum(${conceptMastery.seen}) > sum(${conceptMastery.correct})`).all();
  const out = rows.map((r) => {
    const days = r.lastWrongAt ? Math.max(0, (now.getTime() - new Date(r.lastWrongAt).getTime()) / DAY_MS) : null;
    const recency = days === null ? 0 : Math.pow(0.5, days / RECENCY_HALF_LIFE_DAYS);
    const misses = r.seen - r.correct;
    return { concept: r.concept, seen: r.seen, correct: r.correct, misses, wrong_streak: r.wrongStreak, last_wrong_at: r.lastWrongAt,
             score: Math.round((weakness(misses, r.wrongStreak) + 2 * recency) * 1000) / 1000 };
  });
  out.sort((a, b) => b.score - a.score || b.misses - a.misses || a.concept.localeCompare(b.concept));
  return out.slice(0, Math.max(1, limit));
}

/** Flashcards from the stored missed questions (front = the question, back = its answer). No AI call. */
export async function reviewDeck(ctx: RequestContext, userId: number, docHash: string, limit = 50) {
  const rows = await ctx.db.select().from(missedQuestions)
    .where(and(eq(missedQuestions.userId, userId), studiedOn(missedQuestions.docHash, docHash)))
    .orderBy(desc(missedQuestions.missedAt)).limit(Math.max(1, Math.min(limit, 100))).all();
  return rows.map((r) => ({ front: r.question, back: r.correctAnswer, explanation: r.explanation, concept: r.concept, topic: r.concept,
                            difficulty: "medium", source: r.source, missed_at: r.missedAt }));
}

/** How well a concept is known, from its counters. */
export function heat(seen: number, correct: number, wrongStreak: number): "new" | "weak" | "learning" | "strong" {
  if (!seen) return "new";
  const acc = correct / seen;
  if (wrongStreak >= 2 || acc < 0.5) return "weak";
  if (seen >= 2 && acc >= 0.8 && !wrongStreak) return "strong";
  return "learning";
}

/** Grade a card of the review queue: when it comes back, and what it says about its concept. */
export async function gradeCard(ctx: RequestContext, user: CurrentUser, itemId: number, rating: unknown, opts: { reps?: number | null; durationMs?: number | null }) {
  await reviewAllowed(ctx, user);
  const { item, of } = await grade(ctx, user.id, itemId, rating, opts);
  return { item, mastery: of.concept ? await record(ctx, user.id, of.docHash, of.concept, of.right, { source: "review" }) : null };
}
