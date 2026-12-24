"use client";

// The landing page's last word: the price, a choice of plan and one key on a sticky note, above the oversized wordmark. The
// plans and prices come from the server's catalogue (src/server/account/plans.ts), never from copy.
import { useState } from "react";
import ButtonLink from "@/components/ui/ButtonLink";
import { ROUTES } from "@/lib/routes";

export interface StripPlan { tier: string; name: string; price_month: number; tagline: string }

const inr = (n: number) => `₹${n.toLocaleString("en-IN")}`;

export default function ConversionStrip({ plans }: { plans: StripPlan[] }) {
  const [tier, setTier] = useState(plans[0]?.tier);
  const plan = plans.find((p) => p.tier === tier) ?? plans[0];
  if (!plan) return null;
  return (
    <div className="lp-strip sheet sheet--note sheet--taped">
      <p className="lp-strip__price" aria-live="polite">
        {plan.price_month ? <>{inr(plan.price_month)}<span> a month</span></> : "Free"}
      </p>
      <p className="lp-strip__tag">{plan.tagline}</p>
      <div className="lp-strip__plans" role="radiogroup" aria-label="Plan">
        {plans.map((p) => (
          <button key={p.tier} type="button" role="radio" aria-checked={p.tier === plan.tier} className="lp-strip__plan" onClick={() => setTier(p.tier)}>
            {p.name}
          </button>
        ))}
      </div>
      <ButtonLink href={ROUTES.signup} variant="primary" className="lp-strip__go">
        {plan.price_month ? `Start free, then choose ${plan.name}` : "Start free"}
      </ButtonLink>
    </div>
  );
}
