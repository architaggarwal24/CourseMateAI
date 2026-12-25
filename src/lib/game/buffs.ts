// The potions a player drinks, by what they do (`effect` in the shop's content). The server applies them; the Hero
// pages show what is active.

/** Drunk now, spent in a fight: how many may be held at once, in the bag and queued together. */
export const ARENA_POTIONS = {
  heal: { item: "potion_health_small", effect: "heal_1", max: 3 },
  fifty_fifty: { item: "fifty_fifty", effect: "fifty_fifty", max: 2 },
} as const;
export type ArenaPotion = keyof typeof ARENA_POTIONS;
export const arenaPotionByItem = (item: string) => Object.values(ARENA_POTIONS).find((p) => p.item === item);

/** Active until its time runs out. */
export const TIMED_BUFFS: Record<string, { seconds: number; text: string }> = {
  xp_boost_1h: { seconds: 3600, text: "Sage's Elixir: +50% XP" },
  xp_boost_2h: { seconds: 7200, text: "Grand Elixir: +100% XP" },
  coin_boost_1h: { seconds: 3600, text: "Midas Tonic: +50% coins" },
};
