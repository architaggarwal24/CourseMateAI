// A quest scroll moving on: the one statement that advances every open scroll waiting on an event, and the events a
// won fight sets off. Apart from the quest board (scrolls.ts), which reads progression's daily quests, because
// progression.ts moves the weekly trials on.
import { and, inArray, isNull, eq, sql } from "drizzle-orm";
import type { RequestContext } from "../context";
import { questScrolls } from "../db/schema";
import { nowIso } from "./store";

/** Something happened: every open scroll waiting on these events moves on (one statement). */
export async function scrollEvent(ctx: RequestContext, userId: number, events: string[], amount = 1): Promise<void> {
  if (!events.length) return;
  const t = nowIso();
  await ctx.db.update(questScrolls).set({
    progress: sql`MIN(${questScrolls.target}, ${questScrolls.progress} + ${amount})`,
    completedAt: sql`CASE WHEN ${questScrolls.progress} + ${amount} >= ${questScrolls.target} THEN ${t} ELSE NULL END`,
  }).where(and(eq(questScrolls.userId, userId), inArray(questScrolls.event, events), isNull(questScrolls.completedAt), isNull(questScrolls.claimedAt)));
}

/** The events a finished, won fight sets off (the arena calls this). */
export function fightEvents(o: { species: string; difficulty: string; champion: string }): string[] {
  const hard = o.difficulty === "hard" || o.difficulty === "nightmare";
  return [
    `win:${o.species}`, `win_as:${o.champion}`,
    ...(o.difficulty === "nightmare" ? [`nightmare_win:${o.species}`] : []),
    ...(hard ? ["hard_win", `hard_win_as:${o.champion}`] : []),
  ];
}
