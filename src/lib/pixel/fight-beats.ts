// The fight scene's vocabulary and tables, shared by the engine (./fight.ts) and the battle screen: what can happen
// in a fight (beats, mechanic effects, intents), how each effect looks, and the stage's fixed positions. Split out of
// fight.ts (the untangle pass) so the screen can read the tables without loading the engine's drawing code.
import type { ParticleKind } from "./stages";
import type { HeroDef } from "./heroes";
import type { Sfx } from "../sound/chip";

export type BeatKind =
  | "intro" | "hero-strike" | "hero-cast" | "boss-strike" | "boss-shield" | "boss-heal" | "boss-drain"
  | "boss-ko" | "hero-ko" | "rage"
  // Stage 4: knocked down (CONTINUE?) - the champion stays down until a continue brings them back up
  | "hero-down"
  // Stage 3: an effect lands on the champion (a burn, a freeze, a lock...)
  | "hex"
  // Phase 3 Stage 2: creature mechanics and champion kits
  | "mechanic" | "ultimate" | "riposte" | "dodge"
  // Stage C1: a champion with their own mastery weapon ends the fight with a finisher
  | "finisher"
  // Stage A2: the champion taunts the boss (it rages)
  | "taunt";

/**
 * What a creature's mechanic or a champion's kit did on a turn, one per server event type (backend
 * core_brains/mechanics.py and kits.py `t.event(...)`). A dodge ("dodged", "shadowstep", "vanish") is its own beat.
 */
export type MechanicEffect =
  | "regrowth" | "cauterized" | "grabbed" | "broke_free" | "riddle_solved" | "riddle_failed" | "illusion" | "illusion_seen"
  | "chained" | "feather" | "devour" | "stunned" | "drum" | "drum_broken" | "shapeshift" | "venom" | "poisoned"
  | "treasure" | "wisdom" | "plucked" | "squeeze" | "uncoil" | "uncoiled" | "refund" | "ultimate_hit" | "fortress"
  | "weakness" | "focus_flow" | "thick_skin" | "last_stand" | "second_wind";

/** How an effect looks: who acts (and in which pose), the colour, the motion, an optional banner, how long it takes. */
export type EffectMotion =
  | "motes" | "to-boss" | "to-hero" | "ring" | "burst" | "orb-to-hero" | "orb-to-boss" | "chains" | "stars" | "coils" | "drum" | "flash";
export interface EffectSpec {
  on: "hero" | "boss"; anim?: "cast" | "attack" | "hit" | "guard" | "win"; color: string; motion: EffectMotion;
  banner?: string; ms: number; shake?: number;
}

/** The look of every mechanic and kit effect. Pure data, so a test can check every server event has one. */
export const MECHANIC_FX: Record<MechanicEffect, EffectSpec> = {
  // Hydra: a head regrows (green motes rise on the boss) / a heavy blow cauterizes (embers burst)
  regrowth: { on: "boss", anim: "cast", color: "#4ade80", motion: "motes", ms: 650 },
  cauterized: { on: "boss", anim: "hit", color: "#fb923c", motion: "burst", ms: 450, shake: 2 },
  // Kraken: a tentacle flies at the hero and pins them / the hero slips out
  grabbed: { on: "boss", anim: "attack", color: "#0ea5e9", motion: "orb-to-hero", banner: "GRABBED", ms: 750, shake: 3 },
  broke_free: { on: "hero", anim: "guard", color: "#7dd3fc", motion: "burst", ms: 450 },
  // Sphinx: a golden ring of a solved riddle / it devours your certainty
  riddle_solved: { on: "boss", anim: "hit", color: "#facc15", motion: "ring", ms: 500 },
  riddle_failed: { on: "boss", anim: "cast", color: "#facc15", motion: "to-boss", ms: 650 },
  // Kitsune: the fake option bursts in pink on the hero / the illusion shatters
  illusion: { on: "hero", anim: "hit", color: "#f0abfc", motion: "to-boss", banner: "ILLUSION", ms: 700 },
  illusion_seen: { on: "boss", color: "#f0abfc", motion: "burst", ms: 450 },
  // Fenrir: chains snap shut round the wolf
  chained: { on: "boss", anim: "hit", color: "#cbd5e1", motion: "chains", banner: "CHAINED", ms: 800, shake: 3 },
  // Ammit: the heart is lighter than the feather (gold falls on the hero) / it devours a repeated mistake
  feather: { on: "hero", anim: "cast", color: "#fde68a", motion: "motes", ms: 500 },
  devour: { on: "boss", anim: "attack", color: "#a3e635", motion: "to-boss", ms: 700, shake: 2 },
  // Minotaur: it crashes into the guard and staggers (stars)
  stunned: { on: "boss", anim: "hit", color: "#fde047", motion: "stars", banner: "STUNNED", ms: 800, shake: 4 },
  // Oni: the war drum booms / a heavy blow splits it
  drum: { on: "boss", anim: "cast", color: "#ef4444", motion: "drum", ms: 650, shake: 4 },
  drum_broken: { on: "boss", anim: "hit", color: "#fca5a5", motion: "burst", banner: "DRUM BROKEN", ms: 600, shake: 3 },
  // Rakshasa: it changes form (a flash and a purple ring)
  shapeshift: { on: "boss", anim: "cast", color: "#c084fc", motion: "flash", ms: 700 },
  // Naga: venom bites / a treasure is stolen from the hoard
  venom: { on: "hero", anim: "hit", color: "#84cc16", motion: "motes", ms: 500 },
  poisoned: { on: "boss", anim: "attack", color: "#84cc16", motion: "orb-to-hero", ms: 650 },
  treasure: { on: "hero", anim: "win", color: "#fbbf24", motion: "to-hero", ms: 700 },
  // Simurgh: it gathers wisdom while you think / you pluck a feather
  wisdom: { on: "boss", anim: "cast", color: "#93c5fd", motion: "motes", ms: 650 },
  plucked: { on: "hero", color: "#fde68a", motion: "orb-to-hero", ms: 600 },
  // Jormungandr: the coils squeeze the hero / they come off
  squeeze: { on: "hero", anim: "hit", color: "#22c55e", motion: "coils", ms: 700, shake: 3 },
  uncoil: { on: "hero", anim: "guard", color: "#86efac", motion: "burst", ms: 400 },
  uncoiled: { on: "hero", anim: "win", color: "#86efac", motion: "ring", banner: "FREE", ms: 600 },
  // Kits: Mira's Focus comes back / an ultimate's blow lands / Thorne's Last Chapter holds
  refund: { on: "hero", color: "#67e8f9", motion: "motes", ms: 450 },
  ultimate_hit: { on: "hero", anim: "cast", color: "#facc15", motion: "ring", ms: 400 },
  fortress: { on: "hero", anim: "guard", color: "#93c5fd", motion: "ring", ms: 600 },
  // weaknesses and your hero's passives: a miss that costs a heart, Focus flowing in, a forgiven miss, a held line, a second wind
  weakness: { on: "hero", anim: "hit", color: "#ef4444", motion: "burst", ms: 400, shake: 2 },
  focus_flow: { on: "hero", color: "#67e8f9", motion: "motes", ms: 450 },
  thick_skin: { on: "hero", anim: "guard", color: "#d6d3d1", motion: "ring", ms: 450 },
  last_stand: { on: "hero", anim: "guard", color: "#fbbf24", motion: "ring", banner: "LAST STAND", ms: 650 },
  second_wind: { on: "hero", anim: "win", color: "#86efac", motion: "motes", banner: "SECOND WIND", ms: 650 },
};

export interface Beat {
  kind: BeatKind;
  /** hero-strike: a heavy blow / a weakness crit (bigger hit). */
  heavy?: boolean;
  crit?: boolean;
  /** boss-strike: the hero guarded it (no hurt, a shield flash instead). */
  blocked?: boolean;
  /** hero-strike: the blow was absorbed by the boss's shield. */
  shielded?: boolean;
  /** intro / ultimate: the banner text. */
  text?: string;
  /** mechanic: what the creature's mechanic or the champion's kit did. */
  effect?: MechanicEffect;
  /** boss-strike / dodge: a charge (a long, fast rush) or a thrown projectile (a boulder) instead of a swing. */
  charge?: boolean;
  projectile?: boolean;
  /** hero-strike / ultimate: the champion fights with their own mastery weapon (their own animation). */
  signature?: boolean;
  /** taunt: the boss was not raging before (it goes into rage now). */
  enraged?: boolean;
  /** hero-strike: a combo special at x5 (a flourish of extra blows and a banner). */
  special?: boolean;
  /** boss-strike: an enraged signature blow, striking this many times (the hydra: every head). */
  fury?: boolean;
  hits?: number;
  /** hex: the kind of effect that landed (its colour and motion). */
  effectKind?: string;
  /** The turn this beat belongs to - echoed back by onImpact. */
  key?: string | number;
}

export type IntentTint =
  | "attack" | "heavy" | "shield" | "drain" | "heal"
  | "grab" | "riddle" | "illusion" | "charge" | "aim" | "throw" | "hoard" | "stunned" | "fury" | "finale" | null;

/** Stage 7: a fighter left idle fidgets after this long (ms, a random wait in the range), then again after another. */
export const FIDGET_WAIT: [number, number] = [4500, 9000];
export const HERO_X = 128;
/** The enraged form's size. */
export const RAGE_SCALE = 1.18;
/** Each creature's enraged sparks (what rises off it while it rages). */
export const RAGE_SPARKS: Record<string, string> = {
  hydra: "#4ade80", kraken: "#0ea5e9", sphinx: "#facc15", kitsune: "#93c5fd", fenrir: "#e2e8f0", ammit: "#a3e635",
  minotaur: "#f97316", cyclops: "#fbbf24", oni: "#ef4444", rakshasa: "#c084fc", naga: "#34d399", simurgh: "#fb923c", jormungandr: "#22d3ee",
};
/** An effect's colour and motion as it lands on the champion. */
export const HEX_FX: Record<string, { color: string; motion: EffectMotion }> = {
  dot: { color: "#f97316", motion: "motes" }, clock: { color: "#7dd3fc", motion: "ring" }, lock: { color: "#cbd5e1", motion: "coils" },
  silence: { color: "#a78bfa", motion: "ring" }, curse: { color: "#a3a3a3", motion: "motes" }, weaken: { color: "#fb7185", motion: "burst" },
  blind: { color: "#64748b", motion: "ring" }, fog: { color: "#94a3b8", motion: "motes" }, shuffle: { color: "#f0abfc", motion: "ring" },
  sap: { color: "#a855f7", motion: "to-boss" }, drain: { color: "#a855f7", motion: "to-boss" },
};
export const BOSS_X = 352;
export const INTENT_COLOR: Record<Exclude<IntentTint, null>, string> = {
  attack: "#ef4444", heavy: "#f97316", shield: "#38bdf8", drain: "#a855f7", heal: "#4ade80",
  grab: "#0ea5e9", riddle: "#facc15", illusion: "#f0abfc", charge: "#f97316", aim: "#fbbf24", throw: "#f97316",
  hoard: "#34d399", stunned: "#e2e8f0", fury: "#dc2626", finale: "#fde047",
};

export interface Tween { from: number; to: number; start: number; dur: number }
export interface Actor {
  anim: string; start: number; hold: boolean;
  dx: Tween; flashUntil: number; hidden: boolean;
  /** Drawn see-through until then (a dodge / Vanish). */
  ghostUntil: number;
  /** Stage 7: when, still idle, it plays a fidget; and the last one it played (the next is another). */
  fidgetAt?: number;
  lastFidget?: string;
}
export interface Particle { x: number; y: number; vx: number; vy: number; life: number; max: number; color: string; size: number; g: number; kind?: ParticleKind | "spark" | "mote" | "dust" }
export interface Fx { kind: "slash" | "ring" | "orb" | "banner-flash" | "bolt" | "star" | "burst"; x: number; y: number; start: number; dur: number; color: string; size: number; tx?: number; ty?: number; flip?: boolean }

export interface FightOptions {
  hero: HeroDef;
  /** The pet idling behind the champion (a pet id from pets.ts), if one is worn. */
  pet?: string | null;
  /** A saddled pet the fighter rides (pets.ts mountFrame): it carries them in and stays under them the whole fight. */
  mount?: string | null;
  /** How grown the pet is (forge tiers): baby, young or adult. */
  petStage?: "baby" | "young" | "adult";
  bossId: string;
  stageId?: string;
  reduced: boolean;
  onImpact?: (side: "hero" | "boss", key: string | number | undefined) => void;
  onBanner?: (text: string, tone: "fight" | "ko" | "rage" | "lose" | "mech" | "ult") => void;
}

export const BANNER_SFX: Record<"fight" | "ko" | "rage" | "lose" | "mech" | "ult", Sfx> = { fight: "fight", ko: "ko", rage: "rage", lose: "lose", mech: "cast", ult: "ult" };

export const easeOut = (t: number) => 1 - (1 - t) * (1 - t);
export const tweenAt = (tw: Tween, now: number) => {
  const t = Math.max(0, Math.min(1, (now - tw.start) / Math.max(1, tw.dur)));
  return tw.from + (tw.to - tw.from) * easeOut(t);
};
