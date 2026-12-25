// The spaced-repetition review queue (server/study/review.ts, FSRS) and the plan entitlements.
import { api, at, rawApi } from "@/lib/api/client";
import type * as Api from "@/lib/api/types";

export type ReviewItem = Api.ReviewItem;
export type ReviewStats = Api.ReviewStats;
export type Entitlements = Api.EntitlementsResponse;
export type Rating = 1 | 2 | 3 | 4;

/**
 * A card forgotten this often is a "leech": it takes far more reviews than the rest (Anki flags them at 8 lapses and
 * suggests rewording, or leaving the card for a while). Here the card stays, and Review offers the tutor.
 */
const LEECH_LAPSES = 4;
export const isLeech = (item: Pick<ReviewItem, "lapses">) => Number(item.lapses ?? 0) >= LEECH_LAPSES;
/** What Review hands to the tutor for a leech (it is typed into Chat, not sent). */
export const leechQuestion = (item: Pick<ReviewItem, "front" | "back">) =>
  `I keep forgetting this. Explain it another way: "${item.front.slice(0, 300)}" (the answer is "${item.back.slice(0, 200)}")`;
export type Feature = "review_queue" | "exam_mode";

export const RATINGS: ReadonlyArray<{ rating: Rating; label: string; key: string; hint: string }> = [
  { rating: 1, label: "Again", key: "1", hint: "Forgot it" },
  { rating: 2, label: "Hard", key: "2", hint: "Got it, with effort" },
  { rating: 3, label: "Good", key: "3", hint: "Got it" },
  { rating: 4, label: "Easy", key: "4", hint: "Instant" },
];

export const SOURCE_LABEL: Record<string, string> = {
  flashcard: "Flashcard", arena: "Study scroll", quiz: "Quiz mistake", exam: "Exam mistake",
};

export async function fetchReviewQueue(opts: { sessionId?: string; } = {}) {
  return api.GET<Api.ReviewQueueResponse>("/review/queue", {
    query: { limit: 20, ...(opts.sessionId ? { session_id: opts.sessionId } : {}) },
  });
}

/** Grade a card. `reps` is the card as it was shown: a second grade of the same view is refused (409 review_stale). */
export async function gradeReview(item: Pick<ReviewItem, "id" | "reps">, rating: Rating, durationMs?: number) {
  return api.POST<Api.ReviewGradeResponse>("/review/grade", {
    body: { item_id: item.id, rating, reps: item.reps, ...(durationMs !== undefined ? { duration_ms: Math.round(durationMs) } : {}) },
  });
}

export async function addToReview(sessionId: string, cards: { front: string; back: string; explanation?: string | null; concept?: string | null }[]) {
  return api.POST<Api.ReviewAddResponse>("/review/cards", { body: { session_id: sessionId, cards } });
}

export async function removeFromReview(id: number) {
  await api.DELETE(at`/review/cards/${id}`);
}

/** Undo a remove. */
export async function restoreToReview(id: number) {
  await api.POST(at`/review/cards/${id}`);
}

/** The due count for the nav badge. Never throws (null when signed out or offline). */
export async function fetchReviewStats(): Promise<ReviewStats | null> {
  try {
    const { data, response } = await rawApi.GET("/review/stats");
    return response.ok && data ? (data as ReviewStats) : null;
  } catch { return null; }
}

export async function fetchEntitlements(): Promise<Entitlements | null> {
  try {
    const { data, response } = await rawApi.GET("/entitlements");
    return response.ok && data ? (data as Entitlements) : null;
  } catch { return null; }
}

/** "<1m", "10m", "5h", "4d", "3mo", "1.2y": how long until a card comes back. */
export function formatInterval(seconds: number): string {
  const m = seconds / 60, h = m / 60, d = h / 24;
  if (m < 1) return "<1m";
  if (h < 1) return `${Math.round(m)}m`;
  if (d < 1) return `${Math.round(h)}h`;
  if (d < 31) return `${Math.round(d)}d`;
  if (d < 365) return `${Math.round(d / 30)}mo`;
  const y = d / 365;
  return `${y < 10 ? Math.round(y * 10) / 10 : Math.round(y)}y`;
}

/** The same, in words ("10 min", "5 hours", "4 days"): for a place with room for them. */
export function spellInterval(seconds: number): string {
  const m = seconds / 60, h = m / 60, d = h / 24;
  const n = (v: number, one: string) => { const r = Math.round(v); return `${r} ${one}${r === 1 ? "" : "s"}`; };
  if (m < 1) return "a moment";
  if (h < 1) return `${Math.round(m)} min`;
  if (d < 1) return n(h, "hour");
  if (d < 31) return n(d, "day");
  if (d < 365) return n(d / 30, "month");
  return n(d / 365, "year");
}

/** "in 3h", "now", or null: when the next card is due. */
export function nextDueText(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const secs = (new Date(iso).getTime() - Date.now()) / 1000;
  return secs <= 0 ? "now" : `in ${formatInterval(secs)}`;
}
