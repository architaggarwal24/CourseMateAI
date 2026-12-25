// The fight's numbers a player is told about. The server plays by them (src/server/game/arena-rules.ts, arena.ts,
// insight.ts, expedition.ts); the screens print them.

export const DIFFICULTIES = ["easy", "medium", "hard", "nightmare"] as const;

/** How a fight came about. Quick, a Nemesis, the weekly invasion and a season are started on their own; the rest are
 *  the fights of an expedition, a Boss Rush or a Survival. */
export const SUMMON_MODES = ["quick", "nemesis", "invasion", "season"] as const;
export type SummonMode = (typeof SUMMON_MODES)[number];
export type BattleMode = SummonMode | "expedition" | "rush" | "survival";

/** The boss intents that hurt when they land (the rest are set-ups, shields and heals). */
export const DAMAGING_INTENTS = ["attack", "heavy", "grab", "riddle", "illusion", "charge", "throw", "hoard", "fury"] as const;

/** A move picks the question's tier, its damage, its clock (null: the fight's own) and what it costs in Focus. */
export const MOVE_RULES = {
  strike: { tier: "medium", mult: 1, seconds: null, cost: 0 },
  jab: { tier: "easy", mult: 0.6, seconds: 15, cost: 0 },
  heavy: { tier: "hard", mult: 1.8, seconds: null, cost: 2 },
  guard: { tier: "medium", mult: 0, seconds: null, cost: 0 },
} as const;

/** What a spell costs in Focus. */
export const SPELL_COST = { insight: 1, timewarp: 1 } as const;
export const TIMEWARP_SECONDS = 15;

/** The taunt, once a fight: this much ultimate meter now, and this share more of what the win pays. */
export const TAUNT_METER = 50;
export const TAUNT_BONUS = 0.25;

/** How long the server still takes an answer after the clock, and a CONTINUE after its countdown. A screen that waits
 *  for it to give up asks a little later than this. */
export const DEADLINE_GRACE_MS = 3000, CONTINUE_GRACE_MS = 5000;

/** Boss Rush: this many bosses. Survival: the first at this share of your power, each next one that much more; a chest
 *  every few. */
export const RUSH_BOSSES = 3, SURVIVAL_START = 0.7, SURVIVAL_STEP = 0.12, CHEST_EVERY = 5;

/** Each continue keeps this share of the score. */
export const CONTINUE_KEEPS = 0.75;

/** A full Insight meter (filled by studying), and what a finished focus session puts in it. */
export const INSIGHT_MAX = 100, FOCUS_INSIGHT = 20;

/** Missed concepts a document needs before a Nemesis can be made of them. */
export const NEMESIS_MIN_CONCEPTS = 3;

/** The fighting style every hero starts with. */
export const DEFAULT_STYLE = "apprentice";

export const percent = (share: number): string => `${Math.round(share * 100)}%`;
