// "/": the landing page for logged-out visitors, prerendered. With a session cookie next.config.ts sends you on to Today.
import type { Metadata } from "next";
import Landing from "@/components/landing/Landing";
import { plansCatalog } from "@/server/account/plans";
import { TIER_OF, TIERS } from "@/server/game/tome";
import { BOSSES } from "@/lib/pixel/bosses";
import { jsonLdScript, pageMetadata, siteJsonLd } from "@/lib/site";

export const metadata: Metadata = pageMetadata("/", { absoluteTitle: true });

export default function Home() {
  const plans = plansCatalog().map((p) => ({
    tier: p.tier, name: p.name, tagline: p.tagline, price_month: p.price_month, highlights: p.highlights,
    limits: { documents: p.limits.documents, ai_calls_day: p.limits.ai_calls_day, courses: p.limits.courses, pdf_mb: p.limits.pdf_mb },
  }));
  return (
    <>
      {/* Organization + WebSite + WebApplication, only verified facts (src/lib/site.ts) */}
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdScript(siteJsonLd(plans)) }} />
      <Landing plans={plans} game={gameFacts()} />
    </>
  );
}

/** The game facts the landing page quotes, counted from the game's own data so the page never drifts from it. */
function gameFacts() {
  const species = Object.keys(TIER_OF);
  return {
    creatures: species.length,
    myths: new Set(species.map((s) => BOSSES[s]?.origin).filter(Boolean)).size,
    tiers: TIERS.length,
  };
}
