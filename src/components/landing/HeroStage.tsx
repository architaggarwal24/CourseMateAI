"use client";

// The landing hero's product and its one dock. The product is the app on a phone (a picture of the real Study screen)
// with a champion from the Hero area standing on its top edge; the dock holds every control the hero has: the champion
// swatches, the price and one button. The champion is drawn still: the only motion in the hero is the product's slow
// float and one light sweep (landing.css), and neither runs under reduced motion or in Lite mode.
import type React from "react";
import { useState } from "react";
import dynamic from "next/dynamic";
import ButtonLink from "@/components/ui/ButtonLink";
import { HEROES } from "@/lib/pixel/heroes";
import { ROUTES } from "@/lib/routes";

// The sprite and its pixel data load after the page; the phone picture is the part that paints first.
const PixelSprite = dynamic(() => import("@/components/arena/pixel/PixelSprite"), { ssr: false });

/**
 * A swatch colour as it may go into a style attribute: a #rrggbb hex, or nothing. The accents are constants today; the
 * check keeps a value that ever came from elsewhere from carrying url() or another property into the page (audit
 * run 14, hardening note).
 */
export const swatchColour = (accent: string) => (/^#[0-9a-f]{6}$/i.test(accent) ? accent : "transparent");

/** The champions offered in the dock: the first four of the six (the other two join later in the game). */
export const DOCK_CHAMPIONS = HEROES.slice(0, 4);

export function PhoneCutout({ champion, priority = false, className = "" }: { champion: number; priority?: boolean; className?: string }) {
  const hero = DOCK_CHAMPIONS[champion] ?? DOCK_CHAMPIONS[0];
  return (
    <div className={`lp-product ${className}`}>
      <div className="lp-phone">
        {/* eslint-disable-next-line @next/next/no-img-element -- a fixed picture from /public, sized and served as WebP */}
        <img src="/landing/phone-study.webp" width={585} height={1266} alt="" fetchPriority={priority ? "high" : "auto"}
          decoding={priority ? "sync" : "async"} className="lp-phone__screen" />
      </div>
      <div className="lp-product__champion"><PixelSprite hero={hero} anim="idle" still className="lp-product__sprite" /></div>
      <span className="lp-product__shadow" />
    </div>
  );
}

export default function HeroStage({ price }: { price: string }) {
  const [champion, setChampion] = useState(0);
  const hero = DOCK_CHAMPIONS[champion];
  return (
    <>
      <div className="lp-hero__product" aria-hidden="true">
        <PhoneCutout champion={champion} priority className="lp-product--float" />
      </div>
      <div className="lp-dock" role="group" aria-label="Start studying">
        <div className="lp-dock__swatches" role="radiogroup" aria-label="Champion on the phone">
          {DOCK_CHAMPIONS.map((h, i) => (
            <button key={h.id} type="button" role="radio" aria-checked={i === champion} aria-label={h.name}
              className="lp-dock__swatch" style={{ "--swatch": swatchColour(h.accent) } as React.CSSProperties} onClick={() => setChampion(i)} />
          ))}
        </div>
        <p className="lp-dock__price"><span className="sr-only">{hero.name} is on the phone. </span>{price}</p>
        <ButtonLink href={ROUTES.signup} variant="primary" size="sm" className="lp-dock__go">Start free</ButtonLink>
      </div>
    </>
  );
}
