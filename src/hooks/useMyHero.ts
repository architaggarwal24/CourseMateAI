"use client";

import type { Appearance } from "@/lib/game/appearance";
import type { Levelled } from "@/lib/game/level";
import { useHeroStore } from "@/hooks/useHero";
import { serverView } from "@/lib/api/server-view";

/**
 * Your hero (game/build.ts): the seventh fighter you build. The server owns everything here - level, look,
 * build, skill tree and what is unlocked; this store keeps the last answer and sends the player's changes.
 */
export interface HeroBuild { style: string; passive: string; ultimate: string; perks: string[]; weaknesses: string[] }
interface Named { name: string; text: string }
export interface HeroView extends Levelled {
  skill_points: number; skill_spent: number; loadout_budget: number; loadout_cost: number;
  look: Appearance | null; build: HeroBuild; tree: Record<string, number>;
  catalog: {
    styles: { id: string; name: string; champion: string | null; bonus: string; weakness: Named; anim: string; owned: boolean; how: string; progress: number | null; for_sale: { coins: number; level: number; can_buy: boolean } | null }[];
    passives: ({ id: string; cost: number; owned: boolean; how: string; progress: number | null } & Named)[];
    ultimates: ({ id: string; cost: number; owned: boolean; how: string; progress: number | null } & Named)[];
    perks: ({ id: string; cost: number; owned: boolean; how: string; for_sale: { coins: number; level: number; can_buy: boolean } | null } & Named)[];
    weaknesses: ({ id: string; points: number } & Named)[];
    tree: { id: string; branch: "o" | "d" | "m"; tier: number; name: string; text: string; ranks: number; unlocks?: string }[];
  };
  looks_unlocked: string[];
}

interface Actions {
  saveLook: (look: Appearance | null) => Promise<boolean>;
  saveBuild: (build: HeroBuild) => Promise<boolean>;
  saveTree: (tree: Record<string, number>) => Promise<boolean>;
  buy: (item: string) => Promise<boolean>;
}

export const useMyHero = serverView<HeroView, Actions>("/hero", (send, self) => ({
  saveLook: (look) => send("PUT", "/hero/look", { look }, () => { void self().saveLook(look); }),
  saveBuild: (build) => send("PUT", "/hero/build", { build }, () => { void self().saveBuild(build); }),
  saveTree: (tree) => send("PUT", "/hero/tree", { tree }, () => { void self().saveTree(tree); }),
  buy: async (item) => {
    const ok = await send("POST", "/hero/buy", { item }, () => { void self().buy(item); });
    if (ok) void useHeroStore.getState().reconcile();                                  // it cost coins
    return ok;
  },
}));
