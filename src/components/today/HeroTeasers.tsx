"use client";

import Link from "next/link";
import { Flag, Skull } from "@/components/ui/icons";
import { portalClick } from "@/components/common/PortalLink";
import { useBridgeDocument, useInvasion, useSeason } from "@/hooks/useHeroEvents";
import { ROUTES } from "@/lib/routes";

/** Today's word of it (Study side): the Hero world has an event on. */
export function SeasonTeaser({ sessionId }: { sessionId: string | null }) {
  const info = useSeason(sessionId);
  const s = info?.season;
  if (!s || info?.beaten) return null;
  return (
    <p className="bridge-teaser season-teaser" role="note" style={{ "--season": s.tint } as React.CSSProperties}>
      <Flag size={16} aria-hidden="true" /><span>{s.name} is on in the Hero world: {s.boss_name} is out.</span>
      <Link href={ROUTES.heroArena} onClick={portalClick("hero", ROUTES.heroArena)}>See it</Link>
    </p>
  );
}

/** Today's hint of the invasion (Study side): something stirs in the Hero world. */
export function InvasionTeaser() {
  const doc = useBridgeDocument();
  const info = useInvasion(doc);
  if (!info || !info.ready || info.repelled) return null;
  return (
    <p className="bridge-teaser" role="note">
      <Skull size={16} aria-hidden="true" />
      <span>Something stirs in the Hero world… a {info.name} comes for what you studied this week.</span>
      <Link href={ROUTES.heroQuests} onClick={portalClick("hero", ROUTES.heroQuests)}>See it</Link>
    </p>
  );
}
