// The Today page's numbers, from what the app already has: the review queue's stats and the daily quests. Pure functions, so the page stays a thin view.
import { EXAM_WINDOW_DAYS } from "@/lib/study/courses";
import type { ReviewStats } from "@/lib/study/review";

export function greeting(now = new Date()): string {
  const h = now.getHours();
  if (h >= 5 && h < 12) return "Good morning";
  if (h >= 12 && h < 17) return "Good afternoon";
  return "Good evening";
}

/** Seconds a card takes, on average, for the "about N min left" estimate. */
const SECONDS_PER_CARD = 15;

export interface ReviewProgress { locked: boolean; due: number; done: number; total: number; pct: number; minutes: number }

/** Due now, done today, and how far through today's cards that is (the goal-gradient bar). */
export function reviewProgress(stats: Pick<ReviewStats, "due" | "reviewed_today" | "locked"> | null): ReviewProgress {
  const due = stats?.due ?? 0;
  const done = stats?.reviewed_today ?? 0;
  const total = due + done;
  return {
    locked: !!stats?.locked,
    due, done, total,
    pct: total === 0 ? 100 : Math.round((done / total) * 100),
    minutes: Math.ceil((due * SECONDS_PER_CARD) / 60),
  };
}

const WORDS = ["No", "One", "Two"];

/** One line: how many things are left today, and what they are; then the exam, if one is near. */
export function todaySummary({ due, questsLeft, exam }: { due: number; questsLeft: number; exam?: { name: string; days: number } | null }): string {
  const parts = [due > 0 && "your review", questsLeft > 0 && `${questsLeft} ${questsLeft === 1 ? "quest" : "quests"}`].filter(Boolean) as string[];
  const left = parts.length ? `${WORDS[parts.length]} ${parts.length === 1 ? "thing" : "things"} left today: ${parts.join(" and ")}.` : "You're all caught up today.";
  if (!exam || exam.days < 0 || exam.days > EXAM_WINDOW_DAYS) return left;
  return `${left} ${exam.name} exam ${exam.days === 0 ? "today" : exam.days === 1 ? "tomorrow" : `in ${exam.days} days`}.`;
}
