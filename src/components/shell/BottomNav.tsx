"use client";

import { Suspense } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { BookOpen, Shield } from "@/components/ui/icons";
import { HERO_MENU } from "@/lib/worlds";
import { portalClick, usePortalHref } from "../common/PortalLink";
import { areaOf } from "@/lib/routes";
import { dueBadge, useReview } from "@/hooks/useReview";
import ReviewBadge from "./ReviewBadge";
import { HERO_ICON, type Place, studyPlaces } from "./places";

/**
 * Phones (hidden from md up): a tab bar along the bottom, where the thumb is; it pads itself clear of the home bar.
 * Each world has its own: Study has Today, Study, Review (with the due count), the portal
 * into the Hero world and Me; Hero has Arena, Quests, Bestiary, Champion and the portal back to Study.
 */
export default function BottomNav() {
  return <Suspense fallback={<Bar tab={null} />}><WithQuery /></Suspense>;
}
function WithQuery() {
  return <Bar tab={useSearchParams().get("tab")} />;
}

function Bar({ tab }: { tab: string | null }) {
  const pathname = usePathname();
  const due = useReview((s) => dueBadge(s.stats));
  const hero = areaOf(pathname) === "hero";
  const toStudy = usePortalHref("study"), toHero = usePortalHref("hero");
  const items: Place[] = hero
    ? [
      ...HERO_MENU.map((i) => ({ label: i.label, href: i.href, Icon: HERO_ICON[i.id] ?? Shield, current: pathname === i.href.split("?")[0] })),
      { label: "Study", href: toStudy, Icon: BookOpen, current: false, portal: "study" },
    ]
    : studyPlaces(pathname, tab, toHero);
  return (
    <nav aria-label="Main" className="bottom" data-world={hero ? "hero" : "study"}>
      {items.map(({ label, href, Icon, current, due: counts, portal }) => (
        <Link key={label} href={href} aria-current={current ? "page" : undefined} className={`bottom__link${portal ? " bottom__link--portal" : ""}`} data-portal={portal}
          onClick={portal ? portalClick(portal, href) : undefined}>
          <Icon size={22} aria-hidden="true" />
          <span>{label}</span>
          {portal && <span className="sr-only">{portal === "hero" ? ": enter the Hero world" : ": return to Study"}</span>}
          {counts && <ReviewBadge due={due} compact />}
        </Link>
      ))}
    </nav>
  );
}
