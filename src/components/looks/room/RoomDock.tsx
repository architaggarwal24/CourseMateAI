"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { motion } from "motion/react";
import { SPRING } from "@/lib/motion";
import { Search } from "@/components/ui/icons";
import { openCommandPalette } from "@/lib/palette";
import { portalClick, usePortalHref } from "@/components/common/PortalLink";
import { dueBadge, useReview } from "@/hooks/useReview";
import { useShortcutLabel } from "@/hooks/useShortcutLabel";
import { ROUTES } from "@/lib/routes";
import { Radio } from "./art";
import { studyPlaces } from "@/components/shell/places";
import { useRadio } from "./useRadio";

/**
 * A room's navigation: one glass dock at the bottom, on every size (the side panel and the tab bar step aside). The
 * same five places as the phone's tab bar, plus Search where there is a keyboard. The pill slides to where you are.
 */
export default function RoomDock() {
  const pathname = usePathname(), tab = useSearchParams().get("tab");
  const due = useReview((s) => dueBadge(s.stats));
  const toHero = usePortalHref("hero"), key = useShortcutLabel(["mod", "K"]);
  // the radio on Today's desk plays on while you work: here is how to change it or switch it off
  const radio = useRadio();
  const places = studyPlaces(pathname, tab, toHero);
  return (
    <nav aria-label="Main" className="room-dock">
      {places.map(({ label, href, Icon, current, due: counts, portal }) => (
        <Link key={label} href={href} className="room-dock__item" aria-current={current ? "page" : undefined} onClick={portal ? portalClick("hero", href) : undefined}>
          {current && <motion.span layoutId="room-dock-pill" className="room-dock__pill" transition={SPRING.pill} aria-hidden="true" />}
          <Icon size={21} aria-hidden="true" /><span className="room-dock__label">{label}{portal && <span className="sr-only">: enter the Hero world</span>}</span>
          {counts && due > 0 && <span className="room-dock__due" data-testid="review-badge"><span aria-hidden="true">{due > 99 ? "99+" : due}</span><span className="sr-only">, {due} {due === 1 ? "card" : "cards"} to review</span></span>}
        </Link>
      ))}
      {radio.on && pathname !== ROUTES.today && (
        <button type="button" className="room-dock__item room-dock__radio" onClick={radio.turn} aria-label={radio.name}><Radio station={radio.station} /></button>
      )}
      <button type="button" className="room-dock__item room-dock__search" onClick={openCommandPalette} aria-label={`Search (${key})`}><Search size={21} aria-hidden="true" /></button>
    </nav>
  );
}
