"use client";

import Link from "next/link";
import { Repeat, Skull } from "@/components/ui/icons";
import PixelSprite from "@/components/pixel/PixelSprite";
import { portalClick } from "@/components/common/PortalLink";
import { dueBadge, useReview } from "@/hooks/useReview";
import { useBridgeDocument, useInvasion } from "@/hooks/useHeroEvents";
import { ROUTES } from "@/lib/routes";
import { markInvasionIntent } from "@/lib/arena/invasion-intent";

/**
 * The light bridge: reviews due in Study show up in the Hero world as a quest scroll. Answering
 * the call crosses the portal straight to Review.
 */
export function ReviewScroll() {
  const due = useReview((s) => dueBadge(s.stats));
  if (due <= 0) return null;
  const href = ROUTES.studyTab("review");
  return (
    <section className="bridge-card bridge-card--review" aria-labelledby="bridge-review-title">
      <Repeat size={22} aria-hidden="true" className="bridge-card__icon" />
      <div className="bridge-card__text">
        <h2 id="bridge-review-title" className="bridge-card__title pixel-font">{due} {due === 1 ? "review awaits" : "reviews await"}</h2>
        <p className="bridge-card__line">Cards from Study are due. Clear them for XP, and they fill your Insight.</p>
      </div>
      <Link href={href} className="bridge-card__go" onClick={portalClick("study", href)}>Review {due} {due === 1 ? "card" : "cards"}</Link>
    </section>
  );
}

/** The weekly invasion as a Hero quest: who comes, made of what you studied; face it, or see what wakes it. */
export function InvasionCard() {
  const doc = useBridgeDocument();
  const info = useInvasion(doc);
  if (!info) return null;
  return (
    <section className="bridge-card bridge-card--invasion" aria-labelledby="bridge-invasion-title" data-state={info.repelled ? "repelled" : info.ready ? "ready" : "quiet"}>
      <span className="bridge-card__face" aria-hidden="true"><PixelSprite boss={info.species} portrait flip className="bridge-card__sprite" /></span>
      <div className="bridge-card__text">
        <h2 id="bridge-invasion-title" className="bridge-card__title pixel-font">
          {info.repelled ? "Invasion repelled" : info.ready ? `Invasion! The ${info.name} comes` : "Nothing stirs yet"}
        </h2>
        <p className="bridge-card__line">
          {info.repelled ? `You drove off this week's ${info.name}. Another comes next week.`
            : info.ready ? `Made of what you studied this week: ${info.concepts.join(", ")}. Repel it for +${info.reward.xp} XP and ${info.reward.coins} coins.`
            : `Study at least ${info.needed} concepts this week (${info.concepts.length}/${info.needed}) and something will come for them.`}
        </p>
      </div>
      {info.ready && !info.repelled && doc && (
        <Link href={`${ROUTES.heroArena}?invasion=1&doc=${encodeURIComponent(doc)}`} className="bridge-card__go" onClick={() => markInvasionIntent()}><Skull size={14} aria-hidden="true" />Face the invasion</Link>
      )}
    </section>
  );
}
