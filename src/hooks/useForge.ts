"use client";

import { useHeroStore } from "@/hooks/useHero";
import { serverView } from "@/lib/api/server-view";
import type { PetStage } from "@/lib/pixel/pets";

/**
 * The forge (game/forge.ts): every weapon, outfit, head piece and pet you own, its tier (I-V) and XP bar, your
 * materials, and the pet you ride. The server decides everything; this keeps its last answer.
 */
export interface ForgeItem {
  id: string; category: string; tier: number; xp: number; bonus: number; ready: boolean; worn: boolean; saddled: boolean;
  next: { xp: number; coins: number; common: number; rare: number } | null;
  stage?: PetStage; mount_kind?: "beast" | "bird" | "dragon"; can_saddle?: boolean;
}
export interface ForgeView {
  items: ForgeItem[];
  materials: { id: string; name: string; count: number; rare: boolean }[];
  rules: { saddle: { tier: number; coins: number; rare: number }; mount_bonus: Record<string, string> };
}

interface Actions {
  upgrade: (item: string) => Promise<boolean>;
  saddle: (pet: string) => Promise<boolean>;
  ride: (pet: string | null) => Promise<boolean>;
}

export const useForge = serverView<ForgeView, Actions>("/forge", (send, self) => ({
  upgrade: (item) => settled(send("POST", "/forge/upgrade", { item }, () => { void self().upgrade(item); })),
  saddle: (pet) => settled(send("POST", "/forge/saddle", { pet }, () => { void self().saddle(pet); })),
  ride: (pet) => settled(send("PUT", "/forge/mount", { pet }, () => { void self().ride(pet); })),
}));

/** The change took: the coins it cost and the pet it moved are the shop's to tell. */
const settled = async (sent: Promise<boolean>) => { const ok = await sent; if (ok) void useHeroStore.getState().reconcile(); return ok; };

/** Each item's tier (1 when it has never been forged). */
export const tierMap = (v: ForgeView | null): Record<string, number> => Object.fromEntries((v?.items ?? []).map((i) => [i.id, i.tier]));
