// XP, coins, levels, streaks, daily quests, achievements and buffs. Every payout is one ledger
// event with a unique key (store.recordRewardEvent), so nothing can be paid twice.
import { STUDY_SHARE as HERO_STUDY_SHARE, addXp as addHeroXp, xpBoost as heroXpBoost } from "./build";
import { addInsight } from "./insight";
import { scrollEvent } from "./scroll-events";
import { bestiaryStats } from "./tome";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { HttpError } from "../http";
import type { RequestContext } from "../context";
import { bestiaryRecords, dailyQuests, rewardEvents, userAchievements, userBuffs, userProgress } from "../db/schema";
import {
  ACHIEVEMENTS, ITEMS, REWARD_ACTIONS, dailyQuestPool, QUESTS, rewards as REWARDS, xpProgress, type AchievementDef, type RewardAction,
} from "./content";
import { studyBonuses } from "@/lib/game/bonuses";
import { ARENA_POTIONS, TIMED_BUFFS, type ArenaPotion } from "@/lib/game/buffs";
import {
  consumeInventory, getAvatar, getProgress, incrementProgress, inventory, ledgerHas, localDate, modifyAvatar, noteQuizAccuracy, nowIso, recordRewardEvent, takeDailySlot, type Player,
  type Avatar, type Progress,
} from "./store";
import { canUseItem } from "./items";
import { postTrials } from "./trials";

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
const num = (v: unknown, d: number) => { const n = Number(v); return v === null || v === undefined || !Number.isFinite(n) ? d : n; };
const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);

// ── streaks ──────────────────────────────────────────────────────────────────────────────────────────────────
/**
 * Count today as active. Each missed day costs one freeze; every 7th day earns one, and so does a worn pet that gives
 * them, every so many days. The streak.
 */
export async function updateStreak(ctx: RequestContext, p: Player, progress?: Progress): Promise<number> {
  const prog = progress ?? await getProgress(ctx, p.id);
  const today = localDate(p.tz);
  const last = prog.lastActiveUtc;
  const streak = prog.streakDays;
  if (last && last >= today) return streak;                        // (later than today: the player has flown west)
  const every = wornBonuses(await getAvatar(ctx, p.id)).streak_freeze_days;
  const given = every > 0 && (!prog.streakGearOn || daysBetween(prog.streakGearOn, today) >= every);
  let freezes = prog.streakFreezes + (given ? 1 : 0);
  let next: number;
  if (last === addDays(today, -1)) next = streak + 1;
  else {
    let missed = 1;
    if (last) { const d = daysBetween(String(last).slice(0, 10), today); missed = Number.isFinite(d) ? Math.max(1, d - 1) : 1; }
    if (last && freezes >= missed) { freezes -= missed; next = streak; } else next = 1;
  }
  if (next > streak && next % 7 === 0) freezes += 1;
  // once a day, whatever else of theirs runs at the same moment; a freeze bought meanwhile is not written over
  await ctx.db.update(userProgress).set({ streakDays: next, lastActiveUtc: today, streakFreezes: sql`max(0, ${userProgress.streakFreezes} + ${freezes - prog.streakFreezes})`,
    ...(given ? { streakGearOn: today } : {}), updatedAt: nowIso() })
    .where(and(eq(userProgress.userId, p.id), last ? eq(userProgress.lastActiveUtc, last) : isNull(userProgress.lastActiveUtc)));
  return next;
}

// ── daily quests ─────────────────────────────────────────────────────────────────────────────────────────────
function sample<T>(list: T[], k: number): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a.slice(0, k);
}

type QuestRow = typeof dailyQuests.$inferSelect;
const questView = (q: QuestRow) => ({
  user_id: String(q.userId), quest_date_utc: q.day, quest_type: q.questType, target_count: q.targetCount, current_count: q.currentCount,
  reward_xp: q.rewardXp, reward_coins: q.rewardCoins, completed: q.completed, claimed: q.claimed,
  description: QUESTS.get(q.questType)?.description ?? q.questType, place: QUESTS.get(q.questType)?.place ?? "today",
});

const claimKey = (userId: number, day: string, questType: string) => `u${userId}:quest:${day}:${questType}`;

/** Today's three quests (picked for the player's level the first time they're asked for today). */
export async function dailyQuestsFor(ctx: RequestContext, p: Player, progress?: Progress) {
  const prog = progress ?? await getProgress(ctx, p.id);
  const pool = dailyQuestPool(prog.currentLevel);
  const today = localDate(p.tz);
  const read = () => ctx.db.select().from(dailyQuests).where(and(eq(dailyQuests.userId, p.id), eq(dailyQuests.day, today))).orderBy(dailyQuests.questType).all();
  let rows = await read();
  if (!rows.length) {
    // after a reset, never one already claimed today: its reward is paid
    const claimed = new Set((await ctx.db.select({ q: rewardEvents.sourceId }).from(rewardEvents)
      .where(and(eq(rewardEvents.userId, p.id), inArray(rewardEvents.idempotencyKey, pool.map((q) => claimKey(p.id, today, q.quest_type))))).all()).map((r) => r.q));
    const left = pool.filter((q) => !claimed.has(q.quest_type));
    const chosen = sample(left, Math.min(3, left.length));
    // all three or none: two first visits at the same moment (the top bar and Today) can't post three each
    if (chosen.length) {
      await ctx.db.run(sql`INSERT INTO daily_quests (user_id, quest_date, quest_type, target_count, reward_xp, reward_coins)
        SELECT ${p.id}, ${today}, value ->> 'quest_type', value ->> 'target_count', value ->> 'reward_xp', value ->> 'reward_coins'
        FROM json_each(${JSON.stringify(chosen)}) WHERE NOT EXISTS (SELECT 1 FROM daily_quests WHERE user_id = ${p.id} AND quest_date = ${today})`);
    }
    await postTrials(ctx, p);                                       // the day's first deed may be the week's
    rows = await read();
  }
  return rows.map(questView);
}

/** What a daily quest waits for (its `event` in content/quests.json): one done, for every quest today that counts it. */
export async function moveQuests(ctx: RequestContext, p: Player, event: string, accuracy = 0) {
  const types = [...QUESTS.values()].filter((q) => q.event === event && accuracy >= (q.min_accuracy ?? 0)).map((q) => q.quest_type);
  if (!types.length) return;
  await ctx.db.update(dailyQuests).set({
    currentCount: sql`${dailyQuests.currentCount} + 1`,
    completed: sql`CASE WHEN ${dailyQuests.currentCount} + 1 >= ${dailyQuests.targetCount} THEN 1 ELSE 0 END`,
  }).where(and(eq(dailyQuests.userId, p.id), eq(dailyQuests.day, localDate(p.tz)), inArray(dailyQuests.questType, types),
    eq(dailyQuests.claimed, 0), eq(dailyQuests.completed, 0)));
}

/** An action done: today's quests and the quest board's scrolls that wait for it. */
export async function questsOnAction(ctx: RequestContext, p: Player, action: string, accuracy = 0) {
  await moveQuests(ctx, p, action, accuracy);
  await scrollEvent(ctx, p.id, [action]);
}

/** Being active today (the "keep your streak" quest), with today's quests made first. */
export async function markActive(ctx: RequestContext, p: Player, progress?: Progress) {
  await dailyQuestsFor(ctx, p, progress);
  await moveQuests(ctx, p, "active");
}

// ── achievements ─────────────────────────────────────────────────────────────────────────────────────────────
function statValue(p: Progress, type: string, extra: Record<string, number> = {}): number {
  if (type in extra) return extra[type];
  switch (type) {
    case "total_quizzes_completed": return p.totalQuizzesCompleted;
    case "streak_days": return p.streakDays;
    case "total_bosses_defeated": return p.totalBossesDefeated;
    case "current_level": return p.currentLevel;
    case "best_quiz_accuracy": return p.bestQuizAccuracy;
    case "nightmare_bosses_defeated": return p.nightmareBossesDefeated;
    default: return 0;
  }
}

/** Unlock what the player has earned (rewards can level them up into more, so it checks again, a few times). */
export async function checkAchievements(ctx: RequestContext, userId: number) {
  const newly: { id: string; name: string; description: string; tier: string; reward_xp: number; reward_coins: number; reward_cosmetic_id: string | null }[] = [];
  for (let pass = 0; pass < 5; pass++) {
    // (the Bestiary's achievements count banes found alone and creatures beaten)
    const [[p], got, fought] = await ctx.db.batch([
      ctx.db.select().from(userProgress).where(eq(userProgress.userId, userId)),
      ctx.db.select({ id: userAchievements.achievementId }).from(userAchievements).where(eq(userAchievements.userId, userId)),
      ctx.db.select().from(bestiaryRecords).where(eq(bestiaryRecords.userId, userId)),
    ]);
    if (!p) break;
    const have = new Set(got.map((r) => r.id)), extra = bestiaryStats(fought);
    const due = ACHIEVEMENTS.filter((a: AchievementDef) => !have.has(a.id) && statValue(p, a.unlock_type, extra) >= a.threshold);
    if (!due.length) break;
    const cosmetics: string[] = [];
    for (const a of due) {
      const won = await ctx.db.insert(userAchievements).values({ userId, achievementId: a.id, unlockedAt: nowIso() }).onConflictDoNothing().returning({ id: userAchievements.achievementId }).all();
      if (!won.length) continue;
      await recordRewardEvent(ctx, userId, "achievement", a.reward_xp ?? 0, a.reward_coins ?? 0, a.id, `u${userId}:achievement:${a.id}`);
      if (a.reward_cosmetic_id) cosmetics.push(a.reward_cosmetic_id);
      newly.push({ id: a.id, name: a.name, description: a.description, tier: a.tier ?? "common", reward_xp: a.reward_xp ?? 0,
                   reward_coins: a.reward_coins ?? 0, reward_cosmetic_id: a.reward_cosmetic_id ?? null });
    }
    if (cosmetics.length) await modifyAvatar(ctx, userId, (_e, owned) => { for (const c of cosmetics) if (!owned.includes(c)) owned.push(c); });
  }
  return newly;
}

// ── buffs (potions) ──────────────────────────────────────────────────────────────────────────────────────────
type Buff = { effect: string; count?: number; expires_at: number; applied_at?: string; expires_iso?: string; duration_seconds?: number };
const ARENA_EXPIRY_DAYS = 30;

/** The stored buffs row (raw JSON, or null when there is none) and its live buffs. */
async function readBuffs(ctx: RequestContext, userId: number): Promise<{ raw: string | null; live: Record<string, Buff> }> {
  const row = await ctx.db.select().from(userBuffs).where(eq(userBuffs.userId, userId)).get();
  if (!row) return { raw: null, live: {} };
  let all: Record<string, Buff> = {};
  try { all = JSON.parse(row.buffsJson || "{}"); } catch { all = {}; }
  const now = Date.now() / 1000;
  return { raw: row.buffsJson, live: Object.fromEntries(Object.entries(all).filter(([, b]) => (b?.expires_at ?? 0) > now)) };
}

/** Write buffs only if the row still holds `raw` (compare-and-set; null = no row yet). True if it was written. */
async function writeBuffs(ctx: RequestContext, userId: number, raw: string | null, buffs: Record<string, Buff>): Promise<boolean> {
  const t = nowIso(), json = JSON.stringify(buffs);
  const done = raw === null
    ? await ctx.db.insert(userBuffs).values({ userId, buffsJson: json, updatedAt: t }).onConflictDoNothing().returning({ u: userBuffs.userId }).all()
    : await ctx.db.update(userBuffs).set({ buffsJson: json, updatedAt: t })
      .where(and(eq(userBuffs.userId, userId), eq(userBuffs.buffsJson, raw))).returning({ u: userBuffs.userId }).all();
  return done.length > 0;
}

/**
 * Change the buffs atomically: read, change, and write only if nobody wrote in between,
 * else try again. `change` returns its result and whether it changed anything. Before, a read-modify-write let one
 * queued arena charge be spent by several parallel uses.
 */
async function modifyBuffs<R>(ctx: RequestContext, userId: number, change: (buffs: Record<string, Buff>) => { result: R; changed: boolean }): Promise<R> {
  for (let i = 0; i < 6; i++) {
    const { raw, live } = await readBuffs(ctx, userId);
    const { result, changed } = change(live);
    if (!changed || await writeBuffs(ctx, userId, raw, live)) return result;
  }
  throw new HttpError(409, "busy", "Something else changed your buffs just now. Try again.", "retry");
}

export async function activeBuffs(ctx: RequestContext, userId: number): Promise<Record<string, Buff>> {
  const { raw, live } = await readBuffs(ctx, userId);
  // tidy expired buffs away (only if nobody wrote in between; it's housekeeping)
  if (raw !== null && raw !== JSON.stringify(live)) {
    let all: Record<string, Buff> = {};
    try { all = JSON.parse(raw || "{}"); } catch { /* rewrite it */ }
    if (Object.keys(all).length !== Object.keys(live).length) await writeBuffs(ctx, userId, raw, live);
  }
  return live;
}

const xpMultiplier = (b: Record<string, Buff>) => ("xp_boost_2h" in b ? 2 : "xp_boost_1h" in b ? 1.5 : 1);
const coinMultiplier = (b: Record<string, Buff>) => ("coin_boost_1h" in b ? 1.5 : 1);

/** The arena's potions a player holds: in the bag, and drunk already but not spent. */
export async function heldPotions(ctx: RequestContext, userId: number): Promise<Record<ArenaPotion, number>> {
  const [bag, buffs] = await Promise.all([inventory(ctx, userId), activeBuffs(ctx, userId)]);
  const held = (p: ArenaPotion) => (bag[ARENA_POTIONS[p].item] ?? 0) + Number(buffs[ARENA_POTIONS[p].effect]?.count ?? 0);
  return { heal: held("heal"), fifty_fifty: held("fifty_fifty") };
}

/** Use up one arena potion: one drunk already first, then one from the bag. False when there is none. */
export async function consumePotion(ctx: RequestContext, userId: number, potion: ArenaPotion): Promise<boolean> {
  return await consumeCharge(ctx, userId, ARENA_POTIONS[potion].effect) || consumeInventory(ctx, userId, ARENA_POTIONS[potion].item);
}
async function consumeCharge(ctx: RequestContext, userId: number, key: string): Promise<boolean> {
  return modifyBuffs(ctx, userId, (buffs) => {
    const n = Number(buffs[key]?.count ?? 0);
    if (n <= 0) {
      if (!buffs[key]) return { result: false, changed: false };
      delete buffs[key];
      return { result: false, changed: true };
    }
    if (n <= 1) delete buffs[key]; else buffs[key] = { ...buffs[key], count: n - 1 };
    return { result: true, changed: true };
  });
}

export async function applyBuff(ctx: RequestContext, p: Player, effect: string): Promise<{ ok: boolean; reason?: string; [k: string]: unknown }> {
  const buffs = await activeBuffs(ctx, p.id);
  const arenaExpiry = Date.now() / 1000 + ARENA_EXPIRY_DAYS * 86_400;
  const potion = Object.values(ARENA_POTIONS).find((x) => x.effect === effect);
  if (potion) {
    const total = await modifyBuffs(ctx, p.id, (b) => {
      const cur = Number(b[effect]?.count ?? 0);
      if (cur >= potion.max) return { result: -1, changed: false };
      b[effect] = { effect, count: cur + 1, expires_at: arenaExpiry, applied_at: nowIso() };
      return { result: cur + 1, changed: true };
    });
    if (total < 0) {
      return { ok: false, reason: effect === "heal_1" ? `Max ${potion.max} heals already queued for arena` : `Max ${potion.max} Veil charges already queued for arena` };
    }
    return effect === "heal_1"
      ? { ok: true, effect, count: total, message: `Crimson Vial ready! You have ${total} heal${total > 1 ? "s" : ""} for the Arena.` }
      : { ok: true, effect, count: total, message: `Veil of Duality ready! You have ${total} charge(s) for the Arena.` };
  }
  const timed = TIMED_BUFFS[effect];
  if (timed) {
    if (buffs[effect]) {
      const remaining = Math.trunc(buffs[effect].expires_at - Date.now() / 1000);
      return { ok: false, reason: `Buff already active (${remaining}s remaining)`, remaining_seconds: remaining };
    }
    const expires = new Date(Date.now() + timed.seconds * 1000);
    const started = await modifyBuffs(ctx, p.id, (b) => {
      if (b[effect]) return { result: false, changed: false };
      b[effect] = { effect, expires_at: expires.getTime() / 1000, expires_iso: expires.toISOString(), applied_at: nowIso(), duration_seconds: timed.seconds };
      return { result: true, changed: true };
    });
    if (!started) return { ok: false, reason: "Buff already active" };
    const label = effect === "xp_boost_2h" ? "+100% XP for 2 hours!" : effect === "xp_boost_1h" ? "+50% XP for 1 hour!" : "+50% Coins for 1 hour!";
    return { ok: true, effect, message: label, expires_at: expires.toISOString() };
  }
  if (effect === "streak_freeze") {
    await getProgress(ctx, p.id);                                 // makes the row if this is the first time
    const row = await ctx.db.update(userProgress).set({ streakFreezes: sql`${userProgress.streakFreezes} + 1` })
      .where(eq(userProgress.userId, p.id)).returning({ n: userProgress.streakFreezes }).get();   // one SQL increment: none lost
    return { ok: true, effect, message: `Streak Shield activated! You now have ${row?.n ?? 1} streak freeze(s).` };
  }
  if (effect === "reset_daily_quests") {
    await ctx.db.delete(dailyQuests).where(and(eq(dailyQuests.userId, p.id), eq(dailyQuests.day, localDate(p.tz))));
    return { ok: true, effect, message: "Daily quests reset! Refresh to get a new set." };
  }
  return { ok: false, reason: `Unknown effect: ${effect}` };
}

// ── equipment bonuses ────────────────────────────────────────────────────────────────────────────────────────
/** The passive bonuses of what the player wears (owned items only): the best item for each stat (lib/game/bonuses). */
export function wornBonuses(a: Avatar) {
  const worn = Object.values(a.equipped)
    .filter((id): id is string => typeof id === "string" && canUseItem(id, a.owned))
    .map((id) => ({ id, name: ITEMS.get(id)?.name ?? id, bonus: ITEMS.get(id)?.bonus ?? {} }));
  return studyBonuses(worn).totals;
}

// ── rewards ──────────────────────────────────────────────────────────────────────────────────────────────────
const tierMultiplier = (level: number) =>
  1 + REWARDS.tier_multiplier.bonus_per_tier * Math.floor((level - 1) / REWARDS.tier_multiplier.levels_per_tier);
const r2 = (x: number) => Math.round(x * 100) / 100;

export function calculateRewards(action: RewardAction, level: number, accuracy = 1, difficulty = 1, streakDays = 0, combo = 1) {
  const { xp: baseXp, coins: baseCoins } = REWARDS.actions[action];
  const base = tierMultiplier(level);
  const acc = 0.5 + clamp(accuracy, 0, 1);
  const diff = clamp(difficulty, 0.8, 2);
  const streak = 1 + Math.min(0.5, Math.max(0, streakDays) * 0.05);
  const comboMult = action === "arena_round_complete" || action === "boss_defeat" ? Math.min(2, 1 + Math.max(0, combo - 1) * 0.1) : 1;
  return {
    xp: Math.trunc(baseXp * base * acc * diff * streak * comboMult),
    coins: Math.trunc(baseCoins * base * acc * diff * streak),
    breakdown: { base: { xp: baseXp, coins: baseCoins }, tier_mult: r2(base), accuracy_mult: r2(acc), difficulty_mult: r2(diff),
                 streak_mult: r2(streak), combo_mult: comboMult > 1 ? r2(comboMult) : null } as Record<string, unknown>,
  };
}

async function totalsView(ctx: RequestContext, userId: number) {
  const p = await getProgress(ctx, userId);
  const [, into, toNext] = xpProgress(p.totalXp);
  return { total_xp: p.totalXp, coins: p.coins, level: p.currentLevel, xp_into_level: into, xp_to_next: toNext };
}

const COUNTERS: Partial<Record<RewardAction, Parameters<typeof incrementProgress>[2]>> = {
  arena_round_complete: "totalArenaRounds", quiz_complete: "totalQuizzesCompleted",
  chat_bundle_5: "totalChatBundles", notes_generation: "totalNotesGenerated", flashcard_complete: "totalFlashcardsStudied",
};

/**
 * Reward a finished activity, once. `sourceId` names it (a quiz id, `exam:<id>`): its ledger key is built from it,
 * so the same thing can't be paid twice; without one, the key is the day's cap slot. Daily caps are per local day.
 * `replay`: made before and only shown again (saved notes): past the cap it isn't a new deed, nor is a source paid already.
 */
export async function award(ctx: RequestContext, p: Player, action: RewardAction, opts: { accuracy?: number; difficulty?: number; combo?: number; sourceId?: string; replay?: boolean } = {}) {
  if (!(REWARD_ACTIONS as readonly string[]).includes(action)) throw new Error(`Unknown action_type: ${action}`);
  const accuracy = clamp(num(opts.accuracy, 1), 0, 1);
  const difficulty = clamp(num(opts.difficulty, 1), 0, 3);
  const combo = Math.trunc(clamp(num(opts.combo, 1), 1, 100));
  const progress = await getProgress(ctx, p.id);
  const streakDays = await updateStreak(ctx, p, progress);
  await markActive(ctx, p, progress);
  const day = localDate(p.tz);
  const capped = { ok: false, capped: true, reason: "Daily cap reached", action_type: action, xp_gained: 0, coins_gained: 0 };
  // done is done, whatever today still pays: the totals, today's quests and the scrolls count it past the cap too
  // (a won fight counts where it ends: battle-end.ts)
  const count = async () => {
    const counter = COUNTERS[action];
    if (counter) await incrementProgress(ctx, p.id, counter);
    if (action === "quiz_complete") await noteQuizAccuracy(ctx, p.id, Math.round(accuracy * 100));
    if (action !== "boss_defeat") await questsOnAction(ctx, p, action, accuracy);
  };
  const slot = await takeDailySlot(ctx, p.id, day, action, REWARDS.actions[action].daily_cap || undefined);
  if (slot === null) {
    if (!opts.replay && !(opts.sourceId && await ledgerHas(ctx, `u${p.id}:award:${action}:${opts.sourceId}`))) await count();
    const newly = await checkAchievements(ctx, p.id);
    return { ...capped, ...(newly.length ? { new_achievements: newly } : {}) };
  }
  const oldLevel = progress.currentLevel;
  let { xp, coins, breakdown } = calculateRewards(action, oldLevel, accuracy, difficulty, streakDays, combo);
  const buffs = await activeBuffs(ctx, p.id), xm = xpMultiplier(buffs), cm = coinMultiplier(buffs);
  if (xm !== 1) { xp = Math.trunc(xp * xm); breakdown.xp_buff_mult = xm; }
  if (cm !== 1) { coins = Math.trunc(coins * cm); breakdown.coin_buff_mult = cm; }
  const worn = wornBonuses(await getAvatar(ctx, p.id));
  if (worn.xp_pct > 0) { xp = Math.trunc(xp * (1 + worn.xp_pct)); breakdown.xp_equip_pct = worn.xp_pct; }
  if (worn.coin_pct > 0) { coins = Math.trunc(coins * (1 + worn.coin_pct)); breakdown.coin_equip_pct = worn.coin_pct; }
  if (worn.combo_xp_pct > 0 && combo >= 3) { const bonus = Math.trunc(xp * worn.combo_xp_pct); xp += bonus; breakdown.xp_combo_equip_bonus = bonus; }
  const source = opts.sourceId ?? `${day}:${slot}`;
  const t = await recordRewardEvent(ctx, p.id, action, xp, coins, source, `u${p.id}:award:${action}:${source}`);
  if (!t.applied) return capped;
  await count();
  // studying fills Insight (an edge in your next fight)
  await addInsight(ctx, p.id, action);
  // your hero grows from everything you do: a share of every payout's XP (build.ts)
  if (xp > 0) {
    const boost = await heroXpBoost(ctx, p.id, action === "review_complete");
    await addHeroXp(ctx, p.id, xp * HERO_STUDY_SHARE * boost);
  }
  const newly = await checkAchievements(ctx, p.id);
  return { ok: true, action_type: action, xp_gained: xp, coins_gained: coins, breakdown, streak_days: streakDays, level_up: t.level > oldLevel ? { from: oldLevel, to: t.level } : null,
           totals: await totalsView(ctx, p.id), new_achievements: newly };
}

/** A one-off bonus (a daily-quest claim) as ONE ledger event; the same key never pays twice. */
async function applyBonus(ctx: RequestContext, userId: number, xp: number, coins: number, source: string, key: string, kind = "bonus", sourceId?: string) {
  const old = (await getProgress(ctx, userId)).currentLevel;
  const t = await recordRewardEvent(ctx, userId, kind, xp, coins, sourceId ?? source, key);
  if (!t.applied) return { ok: false as const, reason: "Already claimed", already: true };
  const newly = await checkAchievements(ctx, userId);
  const totals = await totalsView(ctx, userId);
  return { source, xp_gained: xp, coins_gained: coins, totals, level_up: totals.level > old ? { from: old, to: totals.level } : null, new_achievements: newly };
}

export async function claimQuest(ctx: RequestContext, p: Player, questType: string) {
  const today = localDate(p.tz);
  const q = await ctx.db.select().from(dailyQuests).where(and(eq(dailyQuests.userId, p.id), eq(dailyQuests.day, today), eq(dailyQuests.questType, String(questType)))).get();
  if (!q) return { ok: false, reason: "Quest not found" };
  if (q.claimed === 1) return { ok: false, reason: "Already claimed", already: true };
  if (q.completed !== 1) return { ok: false, reason: "Quest not completed" };
  const won = await ctx.db.update(dailyQuests).set({ claimed: 1 })
    .where(and(eq(dailyQuests.userId, p.id), eq(dailyQuests.day, today), eq(dailyQuests.questType, q.questType), eq(dailyQuests.completed, 1), eq(dailyQuests.claimed, 0)))
    .returning({ t: dailyQuests.questType }).all();
  if (!won.length) return { ok: false, reason: "Already claimed", already: true };
  const bonus = await applyBonus(ctx, p.id, q.rewardXp, q.rewardCoins, `daily_quest:${q.questType}`, claimKey(p.id, today, q.questType), "quest_claim", q.questType);
  if ("ok" in bonus && bonus.ok === false) return bonus;
  return { ok: true, ...bonus };
}
