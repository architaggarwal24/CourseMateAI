// The spaced-repetition review queue, scheduled with FSRS
// (ts-fsrs, default parameters, 90% retention). ONE queue per user across documents. Cards come from a missed
// arena / quiz / exam question (mastery.record) and from flashcards (first grade, or "Add deck to review").
// Grades: 1 Again, 2 Hard, 3 Good, 4 Easy. New cards per (UTC) day are limited; a learning card due within
// LEARN_AHEAD shows now, so a session can finish. A grade names the card's `reps` as the client saw it: a double
// submit is refused with 409 review_stale instead of counting twice. In the two weeks before a course's exam date,
// the course's cards that would not come back until the exam or after are brought up too (examCourses, below).
import { and, count, desc, eq, getTableColumns, gt, gte, inArray, isNull, lte, sql, sum } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import { createEmptyCard, fsrs, generatorParameters, type Card, type Grade, type State } from "ts-fsrs";
import type { CurrentUser, RequestContext } from "../context";
import { conceptMastery, courseDocuments, courses, documents, missedQuestions, reviewItems, reviewLogs } from "../db/schema";
import { HttpError } from "../http";
import { cleanText, questionKey } from "./text";
import { courseMembers } from "./documents";
import { tierFor, needFeature } from "../plans";
import { has } from "@/lib/account/plan-tiers";
import { DAY_MS, stamp, utcDay } from "../time";
import { courseHash, courseHashSql, courseIdOf, isCourseHash } from "./hash";
import { EXAM_WINDOW_DAYS } from "@/lib/study/courses";


const NEW_PER_DAY = 20;
// How much study history one account may keep: flashcard grades and answers
// can come from the client at up to 120 a minute, so without a ceiling one account could fill the database. A real
// student stays far below these; past one, new cards and concepts are simply not added (existing ones still update),
// and grading stops for the day.
const MAX_REVIEW_ITEMS = 5000;
const MAX_CONCEPTS = 5000;
const MAX_MISSED_QUESTIONS = 5000;
const MAX_GRADES_PER_DAY = 1000;

/** What of a student's study history is kept, by which key a row is found again, and its ceiling. */
const KEPT = {
  items: { table: reviewItems, key: reviewItems.itemKey, cap: MAX_REVIEW_ITEMS },
  concepts: { table: conceptMastery, key: conceptMastery.conceptKey, cap: MAX_CONCEPTS },
  missed: { table: missedQuestions, key: missedQuestions.textKey, cap: MAX_MISSED_QUESTIONS },
};
type Kept = keyof typeof KEPT;
/** D1 takes at most 100 bound values a statement: the keys (or rows) of one. */
const PER_STATEMENT = 90;

type Statement = BatchItem<"sqlite">;
/** Several statements in one round trip: each one is a hop from the Worker to the database, so nothing here runs once per question. */
export async function batched(ctx: RequestContext, statements: Statement[]): Promise<unknown[]> {
  return statements.length ? ctx.db.batch(statements as [Statement, ...Statement[]]) : [];
}

/**
 * For each kind of row wanted: the keys already there, and the ones that may be written (those, and new ones while the
 * account's ceiling has room). Two round trips at most, however many keys.
 */
export async function roomFor<K extends Kept>(ctx: RequestContext, userId: number, docHash: string, want: Record<K, string[]>) {
  const kinds = Object.keys(want) as K[];
  const parts = kinds.flatMap((kind) => {
    const keys = [...new Set(want[kind])];
    return Array.from({ length: Math.ceil(keys.length / PER_STATEMENT) }, (_, i) => ({ kind, keys: keys.slice(i * PER_STATEMENT, (i + 1) * PER_STATEMENT) }));
  });
  const found = await batched(ctx, parts.map(({ kind, keys }) => {
    const { table, key } = KEPT[kind];
    return ctx.db.select({ key }).from(table).where(and(eq(table.userId, userId), eq(table.docHash, docHash), inArray(key, keys)));
  })) as { key: string }[][];
  const out = Object.fromEntries(kinds.map((k) => [k, { known: new Set<string>(), ok: new Set<string>() }])) as Record<K, { known: Set<string>; ok: Set<string> }>;
  parts.forEach(({ kind }, i) => { for (const r of found[i]) out[kind].known.add(r.key); });
  const growing = kinds.filter((k) => want[k].some((key) => !out[k].known.has(key)));
  const totals = await batched(ctx, growing.map((k) => ctx.db.select({ n: count() }).from(KEPT[k].table).where(eq(KEPT[k].table.userId, userId)))) as { n: number }[][];
  for (const k of kinds) {
    const at = growing.indexOf(k);
    let left = at < 0 ? 0 : KEPT[k].cap - Number(totals[at][0]?.n ?? 0);
    for (const key of new Set(want[k])) if (out[k].known.has(key) || left-- > 0) out[k].ok.add(key);
  }
  return out;
}
const LEARN_AHEAD_MS = 20 * 60_000;
export const MAX_CARDS_PER_ADD = 100;
const MAX_FRONT = 2000, MAX_BACK = 1000, MAX_EXPLANATION = 2000, MAX_CONCEPT = 200;
const SOURCES = ["flashcard", "arena", "quiz", "exam"] as const;
const STATE_NAMES: Record<number, string> = { 1: "learning", 2: "review", 3: "relearning" };

const scheduler = fsrs(generatorParameters({ enable_fuzz: true }));
const preview = fsrs(generatorParameters({ enable_fuzz: false }));

type Row = typeof reviewItems.$inferSelect;
const itemKey = (front: string) => questionKey(front).slice(0, 500);
export const conceptKey = (concept: unknown) => questionKey(String(concept ?? "")).slice(0, MAX_CONCEPT);

interface NewCard { front: unknown; back: unknown; source: string; explanation?: unknown; concept?: unknown }

/**
 * A card for the queue: its key, and the statement that puts it there or, if it is already there, brings it due now (a
 * fresh miss). Null when it isn't a card (no question, no answer).
 * `revive`: a card the student removed comes back (a miss: true, the default). A card that is only seen again (a
 * flashcard got right) stays removed.
 */
export function queueCard(ctx: RequestContext, userId: number, docHash: string, card: NewCard, now = new Date(), revive = true) {
  const front = cleanText(card.front, MAX_FRONT), back = cleanText(card.back, MAX_BACK);
  const key = itemKey(front);
  if (!front || !back || !key || !docHash || !(SOURCES as readonly string[]).includes(card.source)) return null;
  const concept = cleanText(card.concept, MAX_CONCEPT, true) || null;
  const explanation = cleanText(card.explanation, MAX_EXPLANATION) || null;
  const t = stamp(now);
  const statement = ctx.db.insert(reviewItems).values({
    userId, docHash, itemKey: key, source: card.source, concept, conceptKey: concept ? conceptKey(concept) : null,
    front, back, explanation, due: t, createdAt: t, updatedAt: t,
  }).onConflictDoUpdate({
    target: [reviewItems.userId, reviewItems.docHash, reviewItems.itemKey],
    set: {
      back, updatedAt: t,
      explanation: sql`COALESCE(excluded.explanation, ${reviewItems.explanation})`,
      concept: sql`COALESCE(excluded.concept, ${reviewItems.concept})`,
      conceptKey: sql`COALESCE(excluded.concept_key, ${reviewItems.conceptKey})`,
      due: sql`MIN(${reviewItems.due}, excluded.due)`,
      ...(revive ? { removedAt: null } : {}),
    },
  }).returning({ id: reviewItems.id });
  return { key, statement };
}

/** Put one card in the queue (queueCard). Its id; null when it isn't a card, or the queue is full. */
export async function upsertItem(ctx: RequestContext, userId: number, docHash: string, card: NewCard, now = new Date(), revive = true): Promise<number | null> {
  const made = queueCard(ctx, userId, docHash, card, now, revive);
  if (!made || !(await roomFor(ctx, userId, docHash, { items: [made.key] })).items.ok.has(made.key)) return null;
  return (await made.statement.get())?.id ?? null;
}

function toCard(r: Row): Card {
  return {
    due: new Date(r.due), stability: r.stability, difficulty: r.difficulty, elapsed_days: r.elapsedDays,
    scheduled_days: r.scheduledDays, learning_steps: r.step, reps: r.reps, lapses: r.lapses, state: r.state as State,
    last_review: r.lastReview ? new Date(r.lastReview) : undefined,
  };
}

function intervals(r: Row, now: Date): Record<string, number> {
  const card = r.reps ? toCard(r) : { ...createEmptyCard(now), due: new Date(r.due) };
  const out: Record<string, number> = {};
  for (const g of [1, 2, 3, 4] as Grade[]) out[String(g)] = Math.max(0, Math.round((preview.next(card, now, g).card.due.getTime() - now.getTime()) / 1000));
  return out;
}

type DocRef = { session_id: string | null; name: string | null };

/** The card's document: the user's latest one with that content, or its course. */
async function docRefs(ctx: RequestContext, userId: number, hashes: string[]): Promise<Map<string, DocRef>> {
  const out = new Map<string, DocRef>();
  const fileHashes = hashes.filter((h) => !isCourseHash(h));
  const courseIds = hashes.filter(isCourseHash).map(courseIdOf);
  if (fileHashes.length) {
    const rows = await ctx.db.select({ id: documents.id, name: documents.filename, hash: documents.fileHash }).from(documents)
      .where(and(eq(documents.userId, userId), inArray(documents.fileHash, fileHashes))).orderBy(desc(documents.lastUsedAt)).all();
    for (const r of rows) if (!out.has(r.hash)) out.set(r.hash, { session_id: r.id, name: r.name });
  }
  if (courseIds.length) {
    const rows = await ctx.db.select({ id: courses.id, name: courses.name }).from(courses)
      .where(and(eq(courses.userId, userId), inArray(courses.id, courseIds))).all();
    for (const r of rows) out.set(courseHash(r.id), { session_id: r.id, name: r.name });
  }
  return out;
}

async function publicItems(ctx: RequestContext, userId: number, rows: Row[], now: Date, withIntervals = true) {
  const refs = await docRefs(ctx, userId, [...new Set(rows.map((r) => r.docHash))]);
  return rows.map((r) => publicItem(r, now, refs.get(r.docHash), withIntervals));
}

function publicItem(r: Row, now: Date, doc: DocRef | undefined, withIntervals: boolean) {
  return {
    id: r.id, front: r.front, back: r.back, explanation: r.explanation, concept: r.concept, source: r.source,
    state: r.reps ? STATE_NAMES[r.state] ?? "learning" : "new", due: r.due, reps: r.reps, lapses: r.lapses,
    document: doc ?? { session_id: null, name: null },
    ...(withIntervals ? { intervals: intervals(r, now) } : {}),
  };
}

const countsTodayQuery = (ctx: RequestContext, userId: number, now: Date) =>
  ctx.db.select({ n: count(), fresh: sum(sql`${reviewLogs.wasNew}`) }).from(reviewLogs)
    .where(and(eq(reviewLogs.userId, userId), eq(reviewLogs.localDate, utcDay(now))));
const countsFrom = (r: { n: number; fresh: string | null } | undefined) => ({ reviewed: Number(r?.n ?? 0), new: Number(r?.fresh ?? 0) });

async function getItem(ctx: RequestContext, userId: number, id: number): Promise<Row> {
  const row = Number.isInteger(id) ? await ctx.db.select().from(reviewItems).where(and(eq(reviewItems.id, id), eq(reviewItems.userId, userId))).get() : undefined;
  if (!row) throw new HttpError(404, "review_item_not_found", "That card isn't in your review queue.");
  return row;
}

// ── an exam near ─────────────────────────────────────────────────────────────────────────────
// Spacing does the most good when there is a date to aim at (docs/research-notes.md). In the two weeks before a
// course's exam (courses.exam_date), Review also brings up the course's learned cards that are not due until the exam
// day or after: each of them once, the soonest due first, a fair share each day so the last days are not a pile.
// A card seen inside those two weeks is left to its own schedule. Days are UTC days, like the rest of the queue.
//
// Both reads below are one statement however many courses have an exam near: nothing here may run once per course.

/** A card of the course in the outer query: its own cards and its documents'. Stamps and exam days compare as text. */
const inCourse = sql`(${reviewItems.docHash} = ${courseHashSql} or ${reviewItems.docHash} in (select ${documents.fileHash} from ${courseDocuments} inner join ${documents} on ${eq(documents.id, courseDocuments.documentId)} where ${eq(courseDocuments.courseId, courses.id)}))`;
const inScope = (scope: string[] | null | undefined) => (scope?.length ? inArray(reviewItems.docHash, scope) : undefined);
/** A learned card of that course that will not come back before its exam, and has not been seen in its two weeks. */
const waitsFor = (scope: string[] | null | undefined) => and(
  eq(reviewItems.userId, courses.userId), isNull(reviewItems.removedAt), gt(reviewItems.reps, 0), eq(reviewItems.state, 2), inCourse, inScope(scope),
  sql`${reviewItems.due} >= ${courses.examDate} || 'T00:00:00Z'`,
  sql`(${reviewItems.lastReview} is null or ${reviewItems.lastReview} < date(${courses.examDate}, ${`-${EXAM_WINDOW_DAYS} days`}) || 'T00:00:00Z')`,
)!;
/** The user's courses whose exam is today or within the two weeks after. */
const examNear = (userId: number, now: Date) => and(
  eq(courses.userId, userId), gte(courses.examDate, utcDay(now)), lte(courses.examDate, utcDay(new Date(now.getTime() + EXAM_WINDOW_DAYS * DAY_MS))),
);

/**
 * For each course with an exam near: how many cards wait past it, and how many were brought forward today already
 * (review_logs.early; the day's ordinary reviews are not part of the share). Read with the queue's own first reads.
 */
const examCourses = (ctx: RequestContext, userId: number, now: Date, scope?: string[] | null) => ctx.db.select({
  id: courses.id, examDate: courses.examDate,
  waiting: sql<number>`(select count(*) from ${reviewItems} where ${waitsFor(scope)})`,
  done: sql<number>`(select count(*) from ${reviewLogs} inner join ${reviewItems} on ${eq(reviewItems.id, reviewLogs.itemId)} where ${and(eq(reviewLogs.userId, courses.userId), eq(reviewLogs.localDate, utcDay(now)), eq(reviewLogs.early, true), inCourse, inScope(scope))})`,
}).from(courses).where(examNear(userId, now));

/** Today's share for each of those courses: what was waiting this morning over the days left (today included), less what is done. */
function examShares(near: { id: string; examDate: string | null; waiting: number; done: number }[], now: Date): { id: string; share: number }[] {
  const dayStart = Date.parse(`${utcDay(now)}T00:00:00Z`);
  return near.map((c) => {
    const daysLeft = Math.round((Date.parse(`${c.examDate}T00:00:00Z`) - dayStart) / DAY_MS);
    const waiting = Number(c.waiting), done = Number(c.done);
    return { id: c.id, share: Math.min(waiting, Math.max(0, Math.ceil((waiting + done) / (daysLeft + 1)) - done)) };
  }).filter((c) => c.share > 0);
}

/** The cards of today's shares, at most `room`: the nearest exam's first, and within a course the soonest due first. */
async function examCards(ctx: RequestContext, userId: number, shares: { id: string; share: number }[], now: Date, scope: string[] | null | undefined, room: number): Promise<Row[]> {
  if (!shares.length || room <= 0) return [];
  const ranked = ctx.db.select({
    ...getTableColumns(reviewItems),
    courseId: sql<string>`${courses.id}`.as("course_id"), examDate: sql<string>`${courses.examDate}`.as("exam_date"),
    rank: sql<number>`row_number() over (partition by ${courses.id} order by ${reviewItems.due}, ${reviewItems.id})`.as("rank"),
  }).from(courses).innerJoin(reviewItems, waitsFor(scope)).where(examNear(userId, now)).as("ranked");
  const share = sql`case ${ranked.courseId} ${sql.join(shares.map((s) => sql`when ${s.id} then ${s.share}`), sql` `)} else 0 end`;
  const rows = await ctx.db.select().from(ranked).where(sql`${ranked.rank} <= ${share}`)
    .orderBy(sql`${ranked.examDate}`, sql`${ranked.courseId}`, ranked.due, ranked.id).limit(room).all();
  // a PDF in two courses can come up for both: once is enough
  return [...new Map(rows.map(({ courseId: _c, examDate: _e, rank: _r, ...row }) => [row.id, row as Row])).values()];
}

/**
 * Learning cards (incl. those due within LEARN_AHEAD), then due reviews (most overdue first), then the cards an exam
 * brings forward (marked `early`), then today's new cards.
 */
/** The review queue comes with a plan (its cards are kept on every plan). */
export const reviewAllowed = (ctx: RequestContext, user: CurrentUser) => needFeature(ctx.db, user, "review_queue");

export async function queue(ctx: RequestContext, user: CurrentUser, { limit = 20, hashes, now = new Date() }: { limit?: number; hashes?: string[] | null; now?: Date } = {}) {
  await reviewAllowed(ctx, user);
  const userId = user.id;
  const n = Math.max(1, Math.min(Math.trunc(limit) || 20, 100));
  const scope = hashes?.length ? inArray(reviewItems.docHash, hashes) : undefined;
  const base = (...c: unknown[]) => and(eq(reviewItems.userId, userId), isNull(reviewItems.removedAt), ...(c as never[]), ...(scope ? [scope] : []));
  // Learning, due reviews, today's counts and the exams that are near in one round trip (a D1 batch); the new cards
  // depend on the counts.
  const [learning, review, todayRows, near] = await ctx.db.batch([
    ctx.db.select().from(reviewItems)
      .where(base(gt(reviewItems.reps, 0), inArray(reviewItems.state, [1, 3]), lte(reviewItems.due, stamp(new Date(now.getTime() + LEARN_AHEAD_MS)))))
      .orderBy(reviewItems.due).limit(n),
    ctx.db.select().from(reviewItems)
      .where(base(gt(reviewItems.reps, 0), eq(reviewItems.state, 2), lte(reviewItems.due, stamp(now))))
      .orderBy(reviewItems.due).limit(n),
    countsTodayQuery(ctx, userId, now),
    examCourses(ctx, userId, now, hashes),
  ]);
  const newLeft = Math.max(0, NEW_PER_DAY - countsFrom(todayRows[0]).new);
  const due = [...learning, ...review];
  const early = (await examCards(ctx, userId, examShares(near, now), now, hashes, n - due.length)).filter((r) => !due.some((d) => d.id === r.id));
  const picked = [...due, ...early];
  const fresh = newLeft && picked.length < n ? await ctx.db.select().from(reviewItems)
    .where(base(eq(reviewItems.reps, 0), lte(reviewItems.due, stamp(now))))
    .orderBy(reviewItems.due, reviewItems.id).limit(Math.min(n, newLeft)).all() : [];
  const isEarly = new Set(early.map((r) => r.id));
  const items: (Awaited<ReturnType<typeof publicItems>>[number] & { early?: boolean })[] = await publicItems(ctx, userId, [...picked, ...fresh].slice(0, n), now);
  for (const i of items) if (isEarly.has(i.id)) i.early = true;
  return items;
}

async function stats(ctx: RequestContext, userId: number, now = new Date()) {
  const t = stamp(now);
  const learnBy = stamp(new Date(now.getTime() + LEARN_AHEAD_MS));
  const n = (cond: ReturnType<typeof sql>) => sql<number>`COALESCE(SUM(CASE WHEN ${cond} THEN 1 ELSE 0 END), 0)`;
  // One round trip (a D1 batch): today's counts, the due counts and the next due card in
  // one pass over the user's cards, and the cards per source.
  const [todayRows, dueRows, sourceRows, near] = await ctx.db.batch([
    countsTodayQuery(ctx, userId, now),
    ctx.db.select({
      newReady: n(sql`${reviewItems.reps} = 0 AND ${reviewItems.due} <= ${t}`),
      learning: n(sql`${reviewItems.reps} > 0 AND ${reviewItems.state} IN (1, 3) AND ${reviewItems.due} <= ${learnBy}`),
      review: n(sql`${reviewItems.reps} > 0 AND ${reviewItems.state} = 2 AND ${reviewItems.due} <= ${t}`),
      next: sql<string | null>`MIN(CASE WHEN ${reviewItems.due} > ${t} THEN ${reviewItems.due} END)`,
    }).from(reviewItems).where(and(eq(reviewItems.userId, userId), isNull(reviewItems.removedAt))),
    ctx.db.select({ source: reviewItems.source, n: count() }).from(reviewItems)
      .where(and(eq(reviewItems.userId, userId), isNull(reviewItems.removedAt))).groupBy(reviewItems.source),
    examCourses(ctx, userId, now),
  ]);
  const todayCounts = countsFrom(todayRows[0]);
  const newLeft = Math.max(0, NEW_PER_DAY - todayCounts.new);
  const d = dueRows[0];
  const newReady = Number(d?.newReady ?? 0), learning = Number(d?.learning ?? 0), review = Number(d?.review ?? 0);
  const bySource: Record<string, number> = Object.fromEntries(SOURCES.map((s) => [s, 0]));
  for (const r of sourceRows) bySource[r.source] = Number(r.n);
  const examAheadToday = examShares(near, now).reduce((sum, c) => sum + c.share, 0);
  return {
    due: learning + review + Math.min(newReady, newLeft) + examAheadToday, learning, review, new: Math.min(newReady, newLeft), exam_ahead: examAheadToday,
    new_waiting: newReady, new_left_today: newLeft, reviewed_today: todayCounts.reviewed,
    total: Object.values(bySource).reduce((a, b) => a + b, 0), by_source: bySource, next_due_at: d?.next ?? null,
  };
}

export async function addCards(ctx: RequestContext, user: CurrentUser, docHash: string, cards: Record<string, unknown>[], now = new Date()) {
  await reviewAllowed(ctx, user);
  const userId = user.id;
  const made = cards.slice(0, MAX_CARDS_PER_ADD).map((c) => queueCard(ctx, userId, docHash,
    { front: c.front, back: c.back, explanation: c.explanation, concept: c.concept ?? c.topic, source: "flashcard" }, now));
  const { items } = await roomFor(ctx, userId, docHash, { items: made.flatMap((c) => c?.key ?? []) });
  let existing = 0, skipped = 0;
  const seen = new Set(items.known);
  const fresh: Statement[] = [];
  for (const c of made) {
    if (!c) skipped++;
    else if (seen.has(c.key)) existing++;
    else if (!items.ok.has(c.key)) skipped++;
    else { seen.add(c.key); fresh.push(c.statement); }
  }
  await batched(ctx, fresh);
  return { added: fresh.length, existing, skipped };
}

/** Apply one grade (mastery.ts gradeCard also counts it for the concept). `reps` (what the client saw) guards against counting a grade twice. */
export async function grade(ctx: RequestContext, userId: number, itemId: number, rating: unknown, opts: {
  reps?: number | null; durationMs?: number | null; now?: Date;
} = {}) {
  const r = Number(rating);
  if (![1, 2, 3, 4].includes(r)) throw new HttpError(400, "invalid_input", "Grade must be 1 (Again), 2 (Hard), 3 (Good) or 4 (Easy).");
  const now = opts.now ?? new Date();
  const row = await getItem(ctx, userId, itemId);
  if (opts.reps !== undefined && opts.reps !== null && Number(opts.reps) !== row.reps) {
    throw new HttpError(409, "review_stale", "This card was already graded.", null, { item: (await publicItems(ctx, userId, [row], now))[0] });
  }
  const graded = await ctx.db.select({ n: count() }).from(reviewLogs)
    .where(and(eq(reviewLogs.userId, userId), eq(reviewLogs.localDate, utcDay(now)))).get();
  if (Number(graded?.n ?? 0) >= MAX_GRADES_PER_DAY) {
    throw new HttpError(429, "review_daily_limit", `That's ${MAX_GRADES_PER_DAY} reviews today: the queue opens again tomorrow.`);
  }
  const wasNew = row.reps === 0;
  const before = wasNew ? { ...createEmptyCard(now), due: new Date(row.due) } : toCard(row);
  const { card } = scheduler.next(before, now, r as Grade);
  const changed = await ctx.db.update(reviewItems).set({
    state: card.state, step: card.learning_steps, stability: card.stability, difficulty: card.difficulty,
    elapsedDays: card.elapsed_days, scheduledDays: card.scheduled_days, due: stamp(card.due), lastReview: stamp(now),
    reps: row.reps + 1, lapses: card.lapses, updatedAt: stamp(now),
  }).where(and(eq(reviewItems.id, row.id), eq(reviewItems.reps, row.reps))).returning({ id: reviewItems.id }).all();
  if (changed.length !== 1) throw new HttpError(409, "review_stale", "This card was already graded.");
  const ms = opts.durationMs;
  await ctx.db.insert(reviewLogs).values({
    userId, itemId: row.id, rating: r, wasNew, reviewedAt: stamp(now), localDate: utcDay(now),
    durationMs: ms === undefined || ms === null ? null : Math.max(0, Math.min(Math.trunc(Number(ms)) || 0, 3_600_000)),
    early: row.state === 2 && Date.parse(row.due) > now.getTime(),
  });
  const fresh = await getItem(ctx, userId, row.id);
  return { item: (await publicItems(ctx, userId, [fresh], now, false))[0], of: { docHash: row.docHash, concept: row.concept, right: r > 1 } };
}

/** A flashcard graded in the Flashcards tab joins the queue; the first time only, that grade is its first review. */
export async function gradeFirst(ctx: RequestContext, userId: number, docHash: string, card: Record<string, unknown>, correct: boolean, now = new Date()) {
  const id = await upsertItem(ctx, userId, docHash, { front: card.front, back: card.back, explanation: card.explanation, concept: card.concept, source: "flashcard" }, now, !correct);
  if (id === null) return null;
  const row = await getItem(ctx, userId, id);
  if (row.reps === 0) return (await grade(ctx, userId, id, correct ? 3 : 1, { reps: 0, now })).item;
  return (await publicItems(ctx, userId, [row], now, false))[0];
}

/** Out of the queue until the question is missed again (a deleted row would come straight back). */
export async function removeItem(ctx: RequestContext, user: CurrentUser, id: number, now = new Date()) {
  await reviewAllowed(ctx, user);
  const userId = user.id;
  await getItem(ctx, userId, id);
  await ctx.db.update(reviewItems).set({ removedAt: stamp(now), updatedAt: stamp(now) })
    .where(and(eq(reviewItems.id, id), eq(reviewItems.userId, userId)));
}

/** Undo a remove. */
export async function restoreItem(ctx: RequestContext, user: CurrentUser, id: number, now = new Date()) {
  await reviewAllowed(ctx, user);
  const userId = user.id;
  await getItem(ctx, userId, id);
  await ctx.db.update(reviewItems).set({ removedAt: null, updatedAt: stamp(now) })
    .where(and(eq(reviewItems.id, id), eq(reviewItems.userId, userId)));
}


// ── for the routes ───────────────────────────────────────────────────────────────────────────────────────────

/** The cards a review of this document covers: one document's, or a course's own and its documents'. */
export async function scopeHashes(ctx: RequestContext, user: CurrentUser, sessionId: string): Promise<string[]> {
  const d = await ctx.db.select({ h: documents.fileHash }).from(documents).where(and(eq(documents.id, sessionId), eq(documents.userId, user.id))).get();
  if (d) return [d.h];
  const c = await ctx.db.select({ id: courses.id }).from(courses).where(and(eq(courses.id, sessionId), eq(courses.userId, user.id))).get();
  if (!c) throw new HttpError(404, "document_not_found", "That document couldn't be found. It may have been deleted.", "reupload");
  return [courseHash(c.id), ...(await courseMembers(ctx, c.id)).map((m) => m.fileHash)];
}

/** The due counts, with `locked` saying whether this plan has the review queue. */
export async function statsFor(ctx: RequestContext, user: CurrentUser) {
  return { ...(await stats(ctx, user.id)), locked: !has(await tierFor(ctx.db, user), "review_queue") };
}
