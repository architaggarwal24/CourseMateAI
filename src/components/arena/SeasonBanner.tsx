"use client";

import { CalendarClock, Skull } from "@/components/ui/icons";
import { Button } from "@/components/ui";
import PixelSprite from "@/components/pixel/PixelSprite";
import { useSeason } from "@/hooks/useHeroEvents";
import "./season-banner.css";

/**
 * A seasonal event on the arena hub: its banner, its limited boss - made of what you
 * studied this month, fought on its own stage - and whether you've beaten it this season.
 */
export default function SeasonBanner({ sessionId, onFace, starting }: { sessionId: string | null; onFace: () => void; starting?: boolean }) {
  const info = useSeason(sessionId);
  const s = info?.season;
  if (!info || !s) return null;
  return (
    <section className="season-banner" aria-labelledby="season-title" style={{ "--season": s.tint } as React.CSSProperties} data-season={s.id}>
      <span className="season-banner__face" aria-hidden="true"><PixelSprite boss={s.boss} portrait flip className="season-banner__sprite" /></span>
      <div className="season-banner__text">
        <p className="season-banner__kicker pixel-font"><CalendarClock size={12} aria-hidden="true" />Limited event</p>
        <h3 id="season-title" className="season-banner__title pixel-font">{s.name}</h3>
        <p className="season-banner__line">{s.tagline}</p>
        <p className="season-banner__line season-banner__state">
          {info.beaten ? `${s.boss_name} is beaten this season.`
            : info.ready ? `${s.boss_name} waits. Win for +${s.reward.xp} XP and ${s.reward.coins} coins, once this season.`
            : `Study at least ${info.needed} concepts this month (${info.concepts?.length ?? 0}/${info.needed}) to call it out.`}
        </p>
      </div>
      {info.ready && !info.beaten && (
        <Button variant="primary" onClick={onFace} loading={starting}><Skull size={16} aria-hidden="true" />Face {s.boss_name}</Button>
      )}
    </section>
  );
}
