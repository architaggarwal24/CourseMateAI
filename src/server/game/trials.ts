// The quest board's weekly trials: three for the player's week (Monday to Sunday in their time zone). They are posted by
// the week's first deed, whatever it is (progression.ts), so a week counts from its start and not from the first look at
// the board (scrolls.ts).
import type { RequestContext } from "../context";
import { questScrolls } from "../db/schema";
import { localDate, nowIso, type Player } from "./store";

export interface Reward { xp: number; coins: number }
/** Where "Answer the call" goes: a place in the app (the client turns it into a link). */
export interface Call { place: string; topic?: string }

interface TrialDef { id: string; title: string; text: string; event: string; target: number; reward: Reward; call: Call }
export const TRIALS: TrialDef[] = [
  { id: "trial_bosses", title: "Trial of the Arena", text: "Defeat 5 creatures in the arena.", event: "boss_defeat", target: 5, reward: { xp: 400, coins: 250 }, call: { place: "arena" } },
  { id: "trial_quizzes", title: "Trial of Questions", text: "Complete 6 quizzes.", event: "quiz_complete", target: 6, reward: { xp: 300, coins: 150 }, call: { place: "quiz" } },
  { id: "trial_reviews", title: "Trial of Memory", text: "Review 80 cards.", event: "review_card", target: 80, reward: { xp: 300, coins: 150 }, call: { place: "review" } },
  { id: "trial_exam", title: "Trial of the Examiners", text: "Finish 2 mock exams.", event: "exam_complete", target: 2, reward: { xp: 350, coins: 175 }, call: { place: "exam" } },
  { id: "trial_banes", title: "Trial of Weakness", text: "Land 3 banes on Bestiary creatures.", event: "bane_landed", target: 3, reward: { xp: 350, coins: 200 }, call: { place: "arena" } },
  { id: "trial_hard", title: "Trial of Iron", text: "Win a fight on hard or nightmare.", event: "hard_win", target: 1, reward: { xp: 400, coins: 250 }, call: { place: "arena" } },
  { id: "trial_notes", title: "Trial of Ink", text: "Make notes 4 times.", event: "notes_generation", target: 4, reward: { xp: 250, coins: 120 }, call: { place: "notes" } },
  { id: "trial_cards", title: "Trial of Cards", text: "Study 5 flashcard decks.", event: "flashcard_complete", target: 5, reward: { xp: 250, coins: 120 }, call: { place: "flashcards" } },
];
const WEEKLY_COUNT = 3;

/** The player's week, as an ISO week key (2026-W45), from their local date. */
export function weekOf(day: string): string {
  const d = new Date(`${day}T00:00:00Z`);
  const dow = d.getUTCDay() || 7;                          // Monday 1 ... Sunday 7
  d.setUTCDate(d.getUTCDate() + 4 - dow);                  // the Thursday of this week decides the year
  const start = Date.UTC(d.getUTCFullYear(), 0, 1);
  const week = Math.ceil(((d.getTime() - start) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

/** This week's three trials: the same for the whole week (picked from the week and the player, not at random). */
export function trialsFor(userId: number, week: string): TrialDef[] {
  let h = 2166136261;
  for (const ch of `${userId}:${week}`) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  const pool = [...TRIALS];
  const out: TrialDef[] = [];
  while (out.length < WEEKLY_COUNT && pool.length) {
    h = Math.imul(h ^ (h >>> 13), 0x5bd1e995) >>> 0;
    out.push(pool.splice(h % pool.length, 1)[0]);
  }
  return out;
}

/** This week's trials as rows of the board. */
export const trialRows = (userId: number, week: string, createdAt: string): (typeof questScrolls.$inferInsert)[] =>
  trialsFor(userId, week).map((tr) => ({ userId, scrollId: tr.id, period: week, kind: "weekly", event: tr.event, target: tr.target, createdAt }));

/** Put this week's trials on the board (the ones already there stay as they are). */
export async function postTrials(ctx: RequestContext, p: Player) {
  await ctx.db.insert(questScrolls).values(trialRows(p.id, weekOf(localDate(p.tz)), nowIso())).onConflictDoNothing();
}
