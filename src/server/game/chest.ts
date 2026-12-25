// The daily chest: once a day (the player's day), a chest with a random reward. Coins always (more at
// higher levels), often a potion, now and then a skin the player doesn't own yet; a streak of days in a row adds up
// to double coins. One ledger event per day (its key is the day), so it can't be opened twice.
import { and, desc, eq } from "drizzle-orm";
import type { RequestContext } from "../context";
import { rewardEvents } from "../db/schema";
import { HttpError } from "../http";
import { ARENA_POTIONS } from "@/lib/game/buffs";
import { CATALOG } from "./content";
import { addInventory, getAvatar, getProgress, localDate, modifyAvatar, recordRewardEvent, type Player } from "./store";

const CHEST_POTIONS = Object.values(ARENA_POTIONS).map((p) => p.item);
const POTION_CHANCE = 0.4;
const SKIN_CHANCE = 0.08;
const STREAK_STEP = 0.1;
const STREAK_MAX = 1;
/** Chests looked back over: the longest streak that can be shown. */
const HISTORY_DAYS = 400;

const prevDay = (day: string) => { const d = new Date(`${day}T00:00:00Z`); d.setUTCDate(d.getUTCDate() - 1); return d.toISOString().slice(0, 10); };

/** Coins for a level before the streak bonus: 30 to 80, more as you level up. */
export const baseCoins = (level: number, roll: number) => Math.round(30 + Math.min(level, 30) * 1.5 + roll * 20);

interface ChestItem { id: string; name: string; kind: "potion" | "skin" }

async function givePotion(ctx: RequestContext, userId: number, rng: () => number): Promise<ChestItem> {
  const id = CHEST_POTIONS[Math.floor(rng() * CHEST_POTIONS.length)];
  await addInventory(ctx, userId, id, 1);
  return { id, name: CATALOG.find((c) => c.id === id)?.name ?? id, kind: "potion" };
}

/** A skin the player doesn't own yet, costing at most `maxPrice`; none when they own them all. */
async function giveSkin(ctx: RequestContext, userId: number, rng: () => number, maxPrice: number): Promise<ChestItem[]> {
  const owned = new Set((await getAvatar(ctx, userId)).owned);
  const pool = CATALOG.filter((c) => ["armor", "headgear", "weapon"].includes(c.type) && !c.mastery && c.price > 0 && c.price <= maxPrice && !owned.has(c.id));
  if (!pool.length) return [];
  const skin = pool[Math.floor(rng() * pool.length)];
  await modifyAvatar(ctx, userId, (_e, o) => { if (!o.includes(skin.id)) o.push(skin.id); });
  return [{ id: skin.id, name: skin.name, kind: "skin" }];
}

/** The last chests opened (the day each was opened on is its source). */
async function history(ctx: RequestContext, userId: number) {
  return ctx.db.select({ day: rewardEvents.sourceId }).from(rewardEvents)
    .where(and(eq(rewardEvents.userId, userId), eq(rewardEvents.kind, "daily_chest"))).orderBy(desc(rewardEvents.id)).limit(HISTORY_DAYS).all();
}

/** Days in a row a chest was opened, up to and including `day` (or yesterday, when today's is still closed). */
export function streakOf(days: (string | null)[], day: string): number {
  const set = new Set(days.filter(Boolean) as string[]);
  let d = set.has(day) ? day : prevDay(day);
  let n = 0;
  while (set.has(d)) { n++; d = prevDay(d); }
  return n;
}

/** GET /chest: is today's chest still closed, and how long is the streak. */
export async function chestState(ctx: RequestContext, p: Player) {
  const day = localDate(p.tz);
  const days = (await history(ctx, p.id)).map((r) => r.day);
  const openedToday = days.includes(day);
  const streak = streakOf(days, day);
  const nextStreak = openedToday ? streak : streak + 1;
  return { available: !openedToday, day, streak, bonus_pct: Math.round(Math.min(STREAK_MAX, STREAK_STEP * Math.max(0, nextStreak - 1)) * 100) };
}

/** POST /chest/open: today's chest, once. `rng` is for tests. */
export async function openChest(ctx: RequestContext, p: Player, rng: () => number = Math.random) {
  const day = localDate(p.tz);
  const days = (await history(ctx, p.id)).map((r) => r.day);
  if (days.includes(day)) throw new HttpError(409, "chest_opened", "You've opened today's chest. A new one comes tomorrow.");
  const streak = streakOf(days, day) + 1;
  const bonus = Math.min(STREAK_MAX, STREAK_STEP * (streak - 1));
  const level = (await getProgress(ctx, p.id)).currentLevel;
  const coins = Math.round(baseCoins(level, rng()) * (1 + bonus));
  const paid = await recordRewardEvent(ctx, p.id, "daily_chest", 0, coins, day, `u${p.id}:chest:${day}`);
  if (!paid.applied) throw new HttpError(409, "chest_opened", "You've opened today's chest. A new one comes tomorrow.");
  const items: ChestItem[] = [];
  if (rng() < POTION_CHANCE) items.push(await givePotion(ctx, p.id, rng));
  if (rng() < SKIN_CHANCE) items.push(...await giveSkin(ctx, p.id, rng, 600));
  return { ok: true, day, streak, bonus_pct: Math.round(bonus * 100), coins, items, totals: { coins: paid.coins, total_xp: paid.total_xp, level: paid.level } };
}

// ── Boss Rush / Survival chests ────────────────────────────────────────────────────────────────────
export type GauntletChestSize = "chest" | "big";
const GAUNTLET_CHEST = {
  chest: { coins: 80, perLevel: 3, xp: 60, potions: 1, potionChance: 0.6, skinChance: 0.06 },
  big: { coins: 300, perLevel: 10, xp: 200, potions: 2, potionChance: 1, skinChance: 0.35 },
} as const;
export interface GauntletChest { size: GauntletChestSize; coins: number; xp: number; items: ChestItem[] }

/**
 * A chest won in a Boss Rush (the big one, at the end) or a Survival (one every 5 bosses): coins and XP (more at higher
 * levels), potions, now and then a skin you don't own. Paid once per `key` (a replay pays nothing and returns null).
 */
export async function openGauntletChest(ctx: RequestContext, p: Player, size: GauntletChestSize, key: string, rng: () => number = Math.random): Promise<GauntletChest | null> {
  const spec = GAUNTLET_CHEST[size];
  const level = (await getProgress(ctx, p.id)).currentLevel;
  const coins = Math.round(spec.coins + Math.min(level, 30) * spec.perLevel + rng() * spec.coins * 0.25);
  const paid = await recordRewardEvent(ctx, p.id, "gauntlet_chest", spec.xp, coins, key, `u${p.id}:gchest:${key}`);
  if (!paid.applied) return null;
  const items: ChestItem[] = [];
  for (let i = 0; i < spec.potions; i++) {
    if (rng() >= spec.potionChance) continue;
    items.push(await givePotion(ctx, p.id, rng));
  }
  if (rng() < spec.skinChance) items.push(...await giveSkin(ctx, p.id, rng, size === "big" ? 1200 : 600));
  return { size, coins, xp: spec.xp, items };
}
