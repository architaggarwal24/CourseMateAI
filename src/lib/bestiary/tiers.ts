// The Bestiary's tiers: which creature is in which, what the tiers are called, and how one opens the next. The
// server keeps the book (src/server/game/tome.ts); the book's page shows the same order before the server answers.
export const TIER_OF: Record<string, 1 | 2 | 3 | 4> = {
  minotaur: 1, cyclops: 1, oni: 1, kitsune: 1,
  naga: 2, rakshasa: 2, sphinx: 2, fenrir: 2,
  hydra: 3, kraken: 3, ammit: 3,
  simurgh: 4, jormungandr: 4,
};
export const TIERS = [1, 2, 3, 4] as const;
export const TIER_NAMES: Record<number, string> = { 1: "Beasts of the Wilds", 2: "Tricksters and Hunters", 3: "Ancient Horrors", 4: "World-Enders" };
/** Tier I is open from the start; beating this many creatures of a tier opens the next. */
export const TIER_OPENS = 2;
/** Wins that earn a creature's silver seal. */
export const SILVER_WINS = 5;
