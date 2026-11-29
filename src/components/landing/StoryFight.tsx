"use client";

// The fighters in the landing story's last step: a champion and the Minotaur, in the Hero area's pixel style. Loaded
// on its own (with the sprite data) only when the story nears the fight, so the landing page never waits for it.
import PixelSprite from "@/components/arena/pixel/PixelSprite";
import { HEROES } from "@/lib/pixel/heroes";
import type { AnimName } from "@/lib/pixel/heroes";
import type { BossAnim } from "@/lib/pixel/bosses";

export default function StoryFight({ hero, boss, still }: { hero: AnimName; boss: BossAnim; still: boolean }) {
  return (
    <>
      <div className="sv-portal__hero"><PixelSprite hero={HEROES[0]} anim={hero} still={still} className="sv-sprite" /></div>
      <div className="sv-portal__boss"><PixelSprite boss="minotaur" anim={boss} flip still={still} className="sv-sprite" /></div>
    </>
  );
}
