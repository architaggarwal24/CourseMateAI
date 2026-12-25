"use client";

import { useCallback, useMemo } from "react";
import { useChampion } from "@/hooks/useChampion";
import { previewEquipped, useHeroStore, type ShopState } from "@/hooks/useHero";
import { heroById, type HeroDef } from "@/lib/pixel/heroes";
import { petById, type Pet } from "@/lib/pixel/pets";
import { dressed, forged, type Loadout } from "@/lib/pixel/skins";
import { tierMap, useForge } from "@/hooks/useForge";
import { HERO_FIGHTER_ID, heroFighter } from "@/lib/pixel/appearance";
import type { Appearance } from "@/lib/game/appearance";
import { useMyHero } from "@/hooks/useMyHero";
import { rarityOf } from "@/lib/game/rarity";
import type { Battle } from "@/lib/arena/types";
import { DEFAULT_STYLE } from "@/lib/arena/rules";

export interface ChampionLook {
  /** The champion wearing its skins (pass to PixelSprite). */
  hero: HeroDef;
  /** The pet that idles beside it, if any. */
  pet: Pet | null;
  /** The saddled pet ridden into fights, if any. */
  mount: string | null;
  loadout: Loadout;
}

/** The skins worn (plus the item being tried on, when `previewId` is given). */
function loadoutFrom(shop: ShopState | null, previewId: string | null = null): Loadout {
  const eq = previewEquipped(shop, previewId);
  return { armor: eq.armor || null, headgear: eq.headgear || null, weapon: eq.weapon || null, pet: eq.pet || null };
}

/**
 * Any fighter the way this account has it: in the skins worn (or with the one being tried on), its weapon glowing in its
 * rarity, its gear and pet as grown as the forge made them. Your hero is drawn from its own look (`look`: a draft).
 */
export function useLooks(): (championId: string, opts?: { preview?: boolean; look?: Appearance | null; style?: string | null }) => ChampionLook {
  const shop = useHeroStore((s) => s.shop);
  const previewId = useHeroStore((s) => s.previewId);
  const mine = useMyHeroLook();
  const forge = useForge((s) => s.view);
  return useCallback((championId, { preview = false, look = mine.look, style = mine.style } = {}) => {
    const loadout = loadoutFrom(shop, preview ? previewId : null);
    const weapon = loadout.weapon ? shop?.items.find((i) => i.id === loadout.weapon) : undefined;
    const isHero = championId === HERO_FIGHTER_ID;
    const base = isHero ? heroFighter({ style, look }) : heroById(championId);
    const tiers = forge ? tierMap(forge) : undefined, mount = shop?.equipped?.mount;
    const hero = forged(dressed(base, loadout, { weapon: weapon ? rarityOf(weapon) : null }), loadout, tiers, isHero ? style ?? DEFAULT_STYLE : null);
    const pet = petById(loadout.pet) ? { id: loadout.pet!, stage: forge?.items.find((i) => i.id === loadout.pet)?.stage ?? "baby" } : null;
    return { hero, loadout, pet, mount: petById(mount) ? mount! : null };
  }, [shop, previewId, mine.look, mine.style, forge]);
}

/** The champion you play, as every screen draws it. `preview`: with the item being tried on in the shop. */
export function useChampionLook({ preview = false }: { preview?: boolean } = {}): ChampionLook {
  const id = useChampion((s) => s.championId), lookOf = useLooks();
  return useMemo(() => lookOf(id, { preview }), [lookOf, id, preview]);
}

/** Whoever fights this battle (a run keeps the champion it began with, whatever the account plays now). */
export function useFighterLook(battle: Battle | null): ChampionLook {
  const mine = useChampion((s) => s.championId), lookOf = useLooks();
  const id = battle?.kit?.champion ?? mine, style = battle?.kit?.style?.id;
  return useMemo(() => lookOf(id, style ? { style } : {}), [lookOf, id, style]);
}

/** Your hero's saved look and style (PlayArea and the user menu load them). */
export function useMyHeroLook(): { look: Appearance | null; style: string | null } {
  const look = useMyHero((s) => s.view?.look ?? null);
  const style = useMyHero((s) => s.view?.build.style ?? null);
  return { look, style };
}
