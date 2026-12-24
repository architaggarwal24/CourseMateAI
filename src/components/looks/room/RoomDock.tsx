"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { motion } from "motion/react";
import { SPRING } from "@/components/fx/motion";
import { BookOpen, Home, Repeat, Search, Shield, UserCircle, type IconType } from "@/components/ui/icons";
import { openCommandPalette } from "@/components/shell/palette-keys";
import { portalClick, usePortalHref } from "@/components/shell/PortalLink";
import { dueBadge, useReview } from "@/hooks/useReview";
import { useFocusMode } from "@/hooks/useFocusMode";
import { useShortcutLabel } from "@/hooks/useShortcutLabel";
import { areaOf, ROUTES } from "@/lib/routes";
import { STATIONS } from "@/lib/sound/ambient";
import { deskSound } from "@/lib/sound/desk";
import { Radio } from "./art";

/**
 * A room's navigation: one glass dock at the bottom, on every size (the side panel and the tab bar step aside). The
 * same five places as the phone's tab bar, plus Search where there is a keyboard. The pill slides to where you are.
 */
export default function RoomDock() {
  const pathname = usePathname(), tab = useSearchParams().get("tab"), area = areaOf(pathname);
  const due = useReview((s) => dueBadge(s.stats));
  const toHero = usePortalHref("hero"), key = useShortcutLabel(["mod", "K"]);
  // the radio on Today's desk plays on while you work: here is how to change it or switch it off
  const sound = useFocusMode((s) => s.sound), setSound = useFocusMode((s) => s.setSound), station = Math.max(0, STATIONS.findIndex((s) => s.id === sound));
  const items: { label: string; href: string; Icon: IconType; here: boolean; due?: number; portal?: boolean }[] = [
    { label: "Today", href: ROUTES.today, Icon: Home, here: pathname === ROUTES.today },
    { label: "Study", href: ROUTES.study, Icon: BookOpen, here: area === "study" && tab !== "review" },
    { label: "Review", href: ROUTES.studyTab("review"), Icon: Repeat, here: area === "study" && tab === "review", due },
    { label: "Hero", href: toHero, Icon: Shield, here: false, portal: true },
    { label: "Me", href: ROUTES.account, Icon: UserCircle, here: area === "account" },
  ];
  return (
    <nav aria-label="Main" className="room-dock">
      {items.map(({ label, href, Icon, here, due: n = 0, portal }) => (
        <Link key={label} href={href} className="room-dock__item" aria-current={here ? "page" : undefined} onClick={portal ? portalClick("hero", href) : undefined}>
          {here && <motion.span layoutId="room-dock-pill" className="room-dock__pill" transition={SPRING.pill} aria-hidden="true" />}
          <Icon size={21} aria-hidden="true" /><span className="room-dock__label">{label}{portal && <span className="sr-only">: enter the Hero world</span>}</span>
          {n > 0 && <span className="room-dock__due" data-testid="review-badge"><span aria-hidden="true">{n > 99 ? "99+" : n}</span><span className="sr-only">, {n} {n === 1 ? "card" : "cards"} to review</span></span>}
        </Link>
      ))}
      {station > 0 && pathname !== ROUTES.today && (
        <button type="button" className="room-dock__item room-dock__radio" onClick={() => { deskSound("tick"); setSound(STATIONS[(station + 1) % STATIONS.length].id); }} aria-label={`Radio, ${STATIONS[station].label.toLowerCase()}. Change station`}><Radio station={station} /></button>
      )}
      <button type="button" className="room-dock__item room-dock__search" onClick={openCommandPalette} aria-label={`Search (${key})`}><Search size={21} aria-hidden="true" /></button>
    </nav>
  );
}
