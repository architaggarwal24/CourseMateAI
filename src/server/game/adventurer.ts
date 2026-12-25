// The Adventurer card: one shareable card of who you are in the Hero world - your champion,
// level, power level, best Survival, Boss Rush clears, Bestiary progress, achievements and streak.
import { desc, eq } from "drizzle-orm";
import type { RequestContext } from "../context";
import { user as userTable, userAchievements } from "../db/schema";
import { ACHIEVEMENTS } from "./content";
import { bests } from "./gauntlet-run";
import { powerLevel } from "./power";
import { getAvatar, getProgress } from "./store";
import { bestiaryStats, records } from "./tome";
import { TIER_OF } from "@/lib/bestiary/tiers";

export async function adventurerCard(ctx: RequestContext, userId: number) {
  const [progress, avatar, power, best, book, who] = await Promise.all([
    getProgress(ctx, userId), getAvatar(ctx, userId), powerLevel(ctx, userId), bests(ctx, userId), records(ctx, userId),
    ctx.db.select({ name: userTable.username, display: userTable.name }).from(userTable).where(eq(userTable.id, userId)).get(),
  ]);
  const unlocked = await ctx.db.select({ id: userAchievements.achievementId, at: userAchievements.unlockedAt }).from(userAchievements)
    .where(eq(userAchievements.userId, userId)).orderBy(desc(userAchievements.unlockedAt)).all();
  const nameOf = new Map(ACHIEVEMENTS.map((a) => [a.id, a.name]));
  return {
    ok: true,
    name: who?.name || who?.display || "Adventurer",
    champion: avatar.championId, level: progress.currentLevel, streak: progress.streakDays,
    power: power.power, survival_best: best.survival?.stage ?? 0, rush_wins: best.rushWins,
    bestiary: { beaten: bestiaryStats(book.values()).bestiary_creatures_defeated, total: Object.keys(TIER_OF).length },
    achievements: { unlocked: unlocked.length, total: ACHIEVEMENTS.length, recent: unlocked.slice(0, 3).map((a) => nameOf.get(a.id) ?? a.id) },
  };
}
