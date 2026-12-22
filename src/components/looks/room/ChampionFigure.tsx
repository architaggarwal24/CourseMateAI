"use client";

import PixelSprite from "@/components/arena/pixel/PixelSprite";
import { useChampionLook } from "@/components/champion/useChampionLook";

/** Your champion standing on the desk, in its skins. The pixel engine loads with it, after the room is up. */
export default function ChampionFigure() {
  const { hero } = useChampionLook();
  return <PixelSprite hero={hero} className="room-champion__sprite" />;
}
