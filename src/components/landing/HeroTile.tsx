"use client";

// The landing hero's small window into the Hero area: one champion, idling (and fidgeting now and then) on a pixel
// night. Loaded after the page (next/dynamic), still under reduced motion (PixelSprite) and in Lite mode.
import PixelSprite from "@/components/arena/pixel/PixelSprite";
import { HEROES } from "@/lib/pixel/heroes";
import { useLiteMode } from "@/hooks/useLiteMode";

export default function HeroTile() {
  const lite = useLiteMode();
  return <PixelSprite hero={HEROES[1]} anim="idle" fidget={!lite} still={lite} className="landing-desk__sprite" />;
}
