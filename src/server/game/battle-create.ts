// Making a fight: its boss, the fighter armed from the account, the hearts and Focus it opens with.
import type { RequestContext } from "../context";
import { arenaBattles, arenaGauntlets, user as userTable, userProgress } from "../db/schema";
import { HttpError } from "../http";
import type { BattleMode } from "@/lib/arena/rules";
import { and, eq } from "drizzle-orm";
import { boardKey, DAMAGE_CAP, err, FOCUS_CAP, FOCUS_CRYSTAL_START, gearFor, HP_PACING, INSIGHT_FOCUS, iso, J, nextIntentFor, PLAYER_MAX_HP, RELAXED_PACE, type Row } from "./arena-rules";
import { changeBoss, need } from "./battle";
import { baseBoss, summon } from "./bestiary";
import { boardHash } from "./board";
import { sanitizeBoss, type Boss } from "./boss";
import * as build from "./build";
import { HERO_ID } from "./content";
import * as effects from "./effects";
import * as forge from "./forge";
import * as insight from "./insight";
import * as kits from "./kits";
import { forBoss } from "./mechanics";
import { wornBonuses } from "./progression";
import { getAvatar, getProgress, type Avatar } from "./store";
import * as tome from "./tome";

/**
 * A boss for `topic`, at once (a Bestiary creature); its topic lines come later (enrich). `creature`: that one, whatever
 * the topic would call (a Hunt, a Nemesis, the week's invader; whether its page is open is the caller's to check).
 */
export async function newBoss(topic: string, difficulty: string, open: Set<string> | null = null, creature: string | null = null): Promise<Boss> {
  const { species, wanted } = creature ? { species: creature, wanted: creature } : await summon(topic, open);
  const boss = sanitizeBoss(baseBoss(species, topic, difficulty), difficulty);
  Object.assign(boss, { current_hp: boss.max_hp, phase: 1, rage: false, flavor_pending: true });
  // a locked creature the topic called for (the Bestiary page remembers it); not part of the boss shown to the player
  if (wanted !== species) Object.defineProperty(boss, "wanted", { value: wanted, enumerable: false });
  return boss;
}

/** The creatures a topic may summon for this player (the Bestiary's open tiers). */
export async function summonable(ctx: RequestContext, userId: number): Promise<Set<string>> {
  return tome.openSpecies(await tome.records(ctx, userId));
}

/** The kit a player's champion fights with: your hero brings its built kit (build.ts); a champion its own, with a small
 *  perk for its own mastery weapon (kits.SIGNATURES). */
async function kitOf(ctx: RequestContext, userId: number, avatar: Avatar): Promise<kits.KitState> {
  if (avatar.championId !== HERO_ID) return kits.initKit(avatar.championId, kits.hasSignature(kits.championOf(avatar.championId), avatar.equipped));
  const u = await ctx.db.select({ name: userTable.username }).from(userTable).where(eq(userTable.id, userId)).get();
  return build.heroKit(ctx, userId, u?.name || "Your hero");
}

/** Who begins a run, with the hearts of a single fight: that fighter fights all of it (its row keeps the kit). */
export async function runFighter(ctx: RequestContext, userId: number): Promise<{ hearts: number; kit: kits.KitState }> {
  const avatar = await getAvatar(ctx, userId), kit = await kitOf(ctx, userId, avatar);
  return { hearts: kits.heartsFor(PLAYER_MAX_HP + gearFor(avatar.equipped).hp, kit), kit };
}
/** The fighter of a run already begun. (A run from before they were kept: whoever comes to its next fight.) */
export async function fighterOf(ctx: RequestContext, run: { userId: number; kitJson: string | null }): Promise<kits.KitState> {
  return J<kits.KitState | null>(run.kitJson, null) ?? kitOf(ctx, run.userId, await getAvatar(ctx, run.userId));
}

/**
 * Arm the fighter from the account as it is now: the champion it fights as (its kit; a run brings its own), the gear
 * worn with its forge tiers and hints, and the mount. Written onto the boss record (the fight reads it from there).
 */
async function armFighter(ctx: RequestContext, userId: number, boss: Boss, kit?: kits.KitState) {
  const avatar = await getAvatar(ctx, userId);
  boss.gear = gearFor(avatar.equipped);
  boss.kit = kit ?? await kitOf(ctx, userId, avatar);
  boss.hints = wornBonuses(avatar).arena_hints;
  // the forge: each worn item's tier adds a small capped bonus (forge.ts); a saddled pet ridden as a mount adds its own
  const heroStyle = boss.kit.champion === HERO_ID ? boss.kit.style ?? null : null;
  const worn = forge.wornItems(avatar.equipped, heroStyle);
  const tiers = await forge.tiersOf(ctx, userId, worn);
  const tierOf = (slot: string) => forge.bonusFor(tiers[slot === "weapon" && heroStyle && !avatar.equipped.weapon ? `style:${heroStyle}` : avatar.equipped[slot] ?? ""] ?? 1);
  boss.gear.damage_pct = Math.min(DAMAGE_CAP, Number(boss.gear.damage_pct ?? 0) + tierOf("weapon"));
  boss.gear.guard_pct = tierOf("armor") + tierOf("headgear");
  boss.gear.strike = Math.round(Number(boss.gear.strike ?? 0) * (1 + tierOf("pet")));
  boss.gear.worn = worn;
  boss.mount = avatar.equipped.mount ? forge.MOUNT_KIND[avatar.equipped.mount] ?? "beast" : null;
}

/** The start of a fight for this kit: hearts, the Focus cap and the Focus it opens with. */
function openingFor(boss: Boss, mods: Record<string, any>, focusCapBase = FOCUS_CAP) {
  const hearts = kits.heartsFor(PLAYER_MAX_HP + boss.gear.hp, boss.kit);
  const focusCap = kits.focusCapFor(boss.kit, focusCapBase);
  const focus = Math.min(focusCap, ((mods.relics ?? []).includes("focus_crystal") ? FOCUS_CRYSTAL_START : 0) + Number(mods.focus_bonus ?? 0) + kits.startFocusFor(boss.kit)
    + (mods.insight ? INSIGHT_FOCUS : 0));
  return { hearts, focusCap, focus };
}

/**
 * Character select: the champion is picked while the fight's questions are written, after the battle
 * exists. Before its first question, the fight re-arms for the account's champion now (hearts, Focus, kit, gear).
 * Not inside a run, which keeps the fighter it began with.
 */
export async function rearm(ctx: RequestContext, userId: number, battleId: string): Promise<Row> {
  let kit = "";
  const armed = await changeBoss(ctx, battleId, userId, async (boss, b) => {
    if (b.status !== "active" || b.runId || b.answered > 0 || b.currentSeq !== null) {
      throw err("battle_started", "This fight has already started: your champion is set for it.");
    }
    // Boss Rush / Survival: re-armed for the first boss only; after it, hearts carry over
    if (b.gauntletId) {
      const g = await ctx.db.select({ stage: arenaGauntlets.stage }).from(arenaGauntlets).where(eq(arenaGauntlets.id, b.gauntletId)).get();
      if ((g?.stage ?? 0) > 0) throw err("battle_started", "Your champion is set for this fight.");
    }
    await armFighter(ctx, userId, boss);
    kit = JSON.stringify(boss.kit);
    const open = openingFor(boss, boss.mods ?? {});
    return { playerHp: open.hearts, playerMaxHp: open.hearts, focus: open.focus, focusCap: open.focusCap };
  });
  // a Boss Rush or Survival is this champion's from here to its end
  if (armed.gauntletId) await ctx.db.update(arenaGauntlets).set({ kitJson: kit, hearts: armed.playerHp, maxHearts: armed.playerMaxHp }).where(and(eq(arenaGauntlets.id, armed.gauntletId), eq(arenaGauntlets.stage, 0)));
  return armed;
}

/** Accessibility: whether this player asked for the relaxed clock (user_progress.relaxed_clock). */
async function relaxedClock(ctx: RequestContext, userId: number): Promise<boolean> {
  const row = await ctx.db.select({ on: userProgress.relaxedClock }).from(userProgress).where(eq(userProgress.userId, userId)).get();
  return !!row?.on;
}
/** Turn the relaxed clock on or off: fights made from now on follow it. */
export async function setRelaxedClock(ctx: RequestContext, userId: number, on: unknown) {
  if (typeof on !== "boolean") throw new HttpError(400, "invalid_input", "Say whether the relaxed clock is on: true or false.");
  await getProgress(ctx, userId);                                           // (makes the player's row on a first visit)
  await ctx.db.update(userProgress).set({ relaxedClock: on ? 1 : 0 }).where(eq(userProgress.userId, userId));
  return { ok: true, relaxed_clock: on };
}

export async function createBattle(ctx: RequestContext, userId: number, o: {
  sessionId: string; docHash: string; topic: string; difficulty: string; boss: Boss; mode?: BattleMode; runId?: string | null;
  hearts?: number | null; maxHearts?: number | null; mods?: Record<string, unknown>; hpScale?: number; targets?: string[] | null; focusCap?: number;
  gauntletId?: string | null;
  /** The fighter of the run this fight belongs to (without one: the account's champion). */
  kit?: kits.KitState;
}): Promise<Row> {
  const boss = sanitizeBoss({ ...o.boss }, o.difficulty);
  // Bestiary tier: more HP (and, through boss.tier, less time and harder blows); the bane shows once it is known.
  boss.tier = tome.tierOf(String(boss.species ?? ""));
  boss.bane_known = tome.baneKnown((await tome.records(ctx, userId)).get(String(boss.species ?? "")));
  if (o.boss.wanted && o.boss.wanted !== boss.species) await tome.noteTeaser(ctx, userId, o.boss.wanted, o.topic);
  boss.max_hp = Math.round(boss.max_hp * (HP_PACING[o.difficulty] ?? 2.6) * (o.hpScale ?? 1) * (tome.TIER_HP[boss.tier as 1 | 2 | 3 | 4] ?? 1));
  boss.difficulty = o.difficulty;
  boss.current_hp = boss.max_hp;
  await armFighter(ctx, userId, boss, o.kit);
  const mods: Record<string, any> = { ...(o.mods ?? {}) };
  mods.relics ??= [];
  Object.assign(mods, { aegis_used: false, hourglass_used: false });
  // full Insight (from studying) gives this fight an edge, once: +1 Focus and a free 50/50
  if (await insight.takeInsight(ctx, userId)) mods.insight = { fifty: true };
  // accessibility: the player's relaxed clock (Hero settings) is fixed for this fight as it is made
  delete mods.pace;
  if (await relaxedClock(ctx, userId)) mods.pace = RELAXED_PACE;
  boss.mods = mods;
  if (o.targets?.length) boss.target_concepts = [...o.targets];
  const open = openingFor(boss, mods, o.focusCap ?? FOCUS_CAP);
  let hearts: number, maxHearts: number;
  if (o.hearts === null || o.hearts === undefined) hearts = maxHearts = open.hearts;
  else { hearts = o.hearts; maxHearts = o.maxHearts ?? o.hearts; }
  Object.assign(boss, { phase: 1, rage: false });
  const mech = forBoss(boss);
  if (mech) boss.mech = mech.init(boss, o.difficulty);
  effects.initEffects(boss);
  const { focusCap, focus } = open;
  const intent = nextIntentFor(boss, o.difficulty, 1);
  const now = iso();
  const id = crypto.randomUUID().replace(/-/g, "");
  try {
    await ctx.db.insert(arenaBattles).values({
      id, userId, sessionId: o.sessionId, docHash: o.docHash, topic: o.topic, difficulty: o.difficulty, boardKey: boardKey(o.topic, o.difficulty, await boardHash(ctx, userId, o.sessionId, o.docHash)),
      bossJson: JSON.stringify(boss), bossHp: boss.max_hp, bossMaxHp: boss.max_hp, playerHp: hearts, playerMaxHp: maxHearts, createdAt: now,
      updatedAt: now, mode: o.mode ?? "quick", runId: o.runId ?? null, gauntletId: o.gauntletId ?? null, focus, focusCap, intentJson: JSON.stringify(intent),
    });
  } catch (e) {
    if (mods.insight) await insight.returnInsight(ctx, userId);
    if (String((e as Error)?.message ?? e).includes("UNIQUE")) throw err("battle_in_progress", "You already have a battle running for this document.");
    throw e;
  }
  return need(ctx, id, userId);
}
