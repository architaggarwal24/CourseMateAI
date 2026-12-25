import type { Achievement } from "@/lib/fx/celebrate";

/** What the server paid for something studied or fought (server/game/progression.ts, award). */
export interface Rewards { ok?: boolean; xp_gained?: number; coins_gained?: number; new_achievements?: Achievement[] }

/** "+50 XP, +25 coins": how a reward reads in a toast or a line. */
export function rewardText(xp?: number | null, coins?: number | null): string {
  return [xp ? `+${xp.toLocaleString("en-US")} XP` : "", coins ? `+${coins.toLocaleString("en-US")} ${coins === 1 ? "coin" : "coins"}` : ""].filter(Boolean).join(", ");
}
