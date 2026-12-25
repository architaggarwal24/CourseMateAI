/** A level as the server sends it, for a champion and for your hero: all the XP earned, the total this level began at,
 *  and the total the next one begins at (null at the top). */
export interface Levelled { level: number; xp: number; level_xp: number; next_level_xp: number | null }

/** The player level that opens the shop, and the one that brings Thorne. */
export const SHOP_LEVEL = 5, THORNE_LEVEL = 25;
/** How much of a champion's mastery is its XP (the rest is its challenges). */
export const MASTERY_XP_SHARE = 70;

/** Coins for reaching a level: this many for each level it is. */
export const LEVEL_UP_COINS = 50;

/** How far into its level it is: "20/150 XP", and the bar's per cent (100 at the top). */
export function levelProgress(p: Levelled): { pct: number; text: string } {
  if (p.next_level_xp === null) return { pct: 100, text: "Max level" };
  const into = p.xp - p.level_xp, size = p.next_level_xp - p.level_xp;
  return { pct: Math.max(0, Math.min(100, Math.round((100 * into) / Math.max(1, size)))), text: `${into}/${size} XP` };
}
