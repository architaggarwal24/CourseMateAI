"use client";

import { useHUDStore } from "@/hooks/useHUD";
import { isWearable, useHeroStore } from "@/hooks/useHero";
import { useChampionLook } from "./useChampionLook";

/** Your champion as the Hero world's header and side panel show it: how it looks now (with the item being tried on), how
 *  to say so, and how far into its level you are. */
export function useHeroStatus() {
  const xpInto = useHUDStore((s) => s.xpInto), xpToNext = useHUDStore((s) => s.xpToNext);
  const items = useHeroStore((s) => s.shop?.items), previewId = useHeroStore((s) => s.previewId);
  const { hero, pet } = useChampionLook({ preview: true });
  const previewItem = previewId ? items?.find((i) => i.id === previewId && isWearable(i)) : undefined;
  const petName = pet ? items?.find((i) => i.id === pet.id)?.name : undefined;
  return {
    hero, pet, previewItem, xpInto, xpToNext, pct: Math.min(100, Math.round((xpInto / Math.max(xpToNext, 1)) * 100)),
    who: `Your champion, ${hero.name}${petName ? `, with ${petName}` : ""}${previewItem ? `, trying on ${previewItem.name}` : ""}`,
  };
}
