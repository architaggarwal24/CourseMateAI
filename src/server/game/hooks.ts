// What the study tools pay out. A failure here never fails the study action itself: the answer was already given.
import * as log from "../log";
import type { RequestContext } from "../context";
import { award, markActive, moveQuests, questsOnAction, updateStreak } from "./progression";
import { incrementProgress, localDate, type Player } from "./store";
import { recordStudy, type StudyEvent } from "./mastery";

/** Studying moves the equipped champion's study challenges (and the streak one); never fails the study action. */
const studied = (ctx: RequestContext, p: Player, event: StudyEvent | null) => safely("mastery", () => recordStudy(ctx, p.id, event));

type Reward = Awaited<ReturnType<typeof award>> | null;

async function safely<T>(what: string, fn: () => Promise<T>): Promise<T | null> {
  try { return await fn(); } catch (e) { log.warn(`[coursemate-game] ${what} failed`, e instanceof Error ? e.message : e); return null; }
}

/** What the "detailed questions" quest counts (its text in content/quests.json says the same). */
const DETAILED_WORDS = 20;

/** A real chat question: counts for the "ask questions" quest; every 5th answered one pays a bundle. */
export function onChatAnswered(ctx: RequestContext, p: Player, question: string, clarifying: boolean): Promise<Reward> {
  return safely("chat reward", async () => {
    const q = question.trim();
    if (q.length < 3 || !/\p{L}/u.test(q)) return null;
    await markActive(ctx, p);
    await questsOnAction(ctx, p, "chat_question");
    if (q.split(/\s+/).length >= DETAILED_WORDS) await moveQuests(ctx, p, "deep_question");
    if (clarifying) return null;
    const total = await incrementProgress(ctx, p.id, "totalChatQuestions");
    return total % 5 === 0 ? award(ctx, p, "chat_bundle_5") : null;
  });
}

export const onFlashcards = (ctx: RequestContext, p: Player, replay: boolean) => safely("flashcards reward", async () => { const r = await award(ctx, p, "flashcard_complete", { replay }); await studied(ctx, p, null); return r; });
export const onNotes = (ctx: RequestContext, p: Player, replay: boolean) => safely("notes reward", async () => { const r = await award(ctx, p, "notes_generation", { replay }); await studied(ctx, p, null); return r; });
export const onQuizStarted = (ctx: RequestContext, p: Player) => safely("quiz start", async () => { await markActive(ctx, p); return null; });

export const onQuizFinished = (ctx: RequestContext, p: Player, quizId: string, accuracy: number) =>
  safely("quiz reward", async () => {
    const r = await award(ctx, p, "quiz_complete", { accuracy, difficulty: 1.2, sourceId: quizId });
    // (a quiz finishes once, so this comes once; past the day's paid ones it still counts for mastery)
    if (r) await studied(ctx, p, accuracy >= 0.8 ? "quiz80" : null);
    return r;
  });

const EXAM_DIFFICULTY: Record<string, number> = { easy: 1, medium: 1.25, hard: 1.5, mixed: 1.25 };
export const onExamGraded = (ctx: RequestContext, p: Player, examId: string, accuracy: number, difficulty: string) =>
  safely("exam reward", async () => {
    const r = await award(ctx, p, "exam_complete", { accuracy, difficulty: EXAM_DIFFICULTY[difficulty] ?? 1, sourceId: `exam:${examId}` });
    await studied(ctx, p, null);
    return r;
  });

/** A graded review card: streak and quests; clearing the queue (once a day) pays review_complete. */
export function onReviewGraded(ctx: RequestContext, p: Player, stats: { due: number; reviewed_today: number }): Promise<Reward> {
  return safely("review reward", async () => {
    await updateStreak(ctx, p);
    await markActive(ctx, p);
    await questsOnAction(ctx, p, "review_card");
    await studied(ctx, p, "review_card");
    if (stats.due !== 0 || stats.reviewed_today <= 0) return null;
    const r = await award(ctx, p, "review_complete", { sourceId: `review:${localDate(p.tz)}` });
    return r && r.ok ? r : null;
  });
}

