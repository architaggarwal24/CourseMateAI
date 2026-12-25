// Plans, usage and invite codes (the server side is src/server/account/).
import { api, rawApi } from "@/lib/api/client";
import type * as Api from "@/lib/api/types";

export type Plan = Api.PlanOut;
export type PlansInfo = Api.PlansResponse;
export type Usage = Api.UsageResponse & {
  /** Today's AI budget as a share (0 to 1); past it a lighter model answers, or Mana pays (server/ai/budget.ts). */
  ai_budget?: { limited: boolean; share: number; resets_at: string };
  /** The Mana wallet and the packs on sale (server/account/wallet.ts). */
  mana?: ManaInfo;
  /** Scanned pages and photos the AI read today, and the plan's daily cap (null: none). */
  ocr?: { used: number; allowed: number | null; resets_at: string };
};

interface ManaPack { id: "small" | "medium" | "large"; name: string; inr: number; mana: number }
export interface ManaInfo { balance: number; can_buy: boolean; payments_enabled: boolean; packs: ManaPack[] }

let plansOnce: Promise<PlansInfo> | null = null;

/** Every plan and how signup works on this server. Public; asked once per page load. */
export function fetchPlans(): Promise<PlansInfo> {
  if (!plansOnce) {
    plansOnce = api.GET<PlansInfo>("/plans");
    plansOnce.catch(() => { plansOnce = null; });
  }
  return plansOnce;
}

/** For tests: ask the server again next time. */
export function resetPlansCache() { plansOnce = null; }

export async function fetchUsage(): Promise<Usage> {
  return api.GET<Usage>("/account/usage");
}

export async function redeemCode(code: string): Promise<Usage> {
  return api.POST<Usage>("/account/redeem", { body: { code } });
}

const inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });
export const formatInr = (n: number) => inr.format(n);
const compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });
export const formatCount = (n: number) => (n < 10_000 ? n.toLocaleString("en-US") : compact.format(n));

/** How full a meter is: ok below 80%, near at 80%+, full at 100%. */
export function fill(used: number, allowed: number): { share: number; state: "ok" | "near" | "full" } {
  if (allowed <= 0) return { share: used > 0 ? 1 : 0, state: used > 0 ? "full" : "ok" };
  const share = Math.min(1, used / allowed);
  return { share, state: share >= 1 ? "full" : share >= 0.8 ? "near" : "ok" };
}

/** "in 5 h" / "in 12 min" / "on 1 Dec" until a reset. */
export function untilText(iso: string, now = Date.now()): string {
  const ms = new Date(iso).getTime() - now;
  if (ms <= 0) return "now";
  const min = Math.round(ms / 60_000);
  if (min < 60) return `in ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `in ${h} h`;
  return `on ${new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" })}`;
}

/** The "you've been upgraded" window was shown: never again, on any device. Quiet: a failure only means it may show once more. */
export async function markPlanNoticeSeen(id: number): Promise<void> {
  try { await rawApi.POST("/account/plan-notice", { body: { id } }); } catch { /* offline: it shows again next time */ }
}
