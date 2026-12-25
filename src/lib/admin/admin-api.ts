// The /admin page's calls (src/app/api/v1/admin/*). Errors come back as ApiError (the API's error shape).
import { api, at } from "@/lib/api/client";
import { idempotencyKey } from "@/lib/api/idempotency";
import { TIER_NAMES, TIERS, type Tier } from "@/lib/account/plan-tiers";

export const TIER_OPTIONS: { value: Tier; label: string }[] =
  TIERS.map((value) => ({ value, label: value === "apprentice" ? `${TIER_NAMES[value]} (Free)` : TIER_NAMES[value] }));

export interface AdminUser {
  user_id: number;
  email: string;
  username: string | null;
  full_name: string;
  email_verified: boolean;
  role: "admin" | "user";
  is_owner: boolean;
  banned: boolean;
  ban_reason: string | null;
  ban_expires: string | null;
  created_at: string;
  game?: { level: number; total_xp: number; coins: number };
  /** What a grant just gave (POST /users/:id/grant). */
  granted?: { xp: number; coins: number; reason: string | null; mode?: "give" | "set" };
  tier: Tier;
  tier_name: string;
  plan: { tier: Tier; source: string; expires_at: string | null; started_at: string } | null;
}

export interface Invite {
  code: string;
  tier: Tier;
  tier_name: string;
  days: number | null;
  max_uses: number;
  uses: number;
  note: string | null;
  created_at: string;
  expires_at: string | null;
  revoked: boolean;
  usable: boolean;
}

export interface AiReport {
  days: number;
  today_usd: number;
  cap_usd: number;
  /** The hard ceiling (AI_DAILY_CAP_MAX_USD); the cap is never off. */
  cap_max_usd: number;
  /** Only the owner changes the cap. */
  can_edit: boolean;
  capped: boolean;
  total_usd: number;
  models: { provider: string; model: string; calls: number; fallbacks: number; tokens_in: number; tokens_out: number; cost_usd: number; priced: boolean }[];
  by_day: { day: string; usd: number }[];
  routes: Record<Tier, { small: string[]; strong: string[] }>;
  /** The AI budgets (src/server/ai/budget.ts): US dollars a day, null for no limit at that level. */
  budgets: AiBudgets;
  /** Today's money per scope: "global", "plan:<tier>", "tools". */
  budget_today: Record<string, { spent_usd: number; reserved_usd: number }>;
}

export interface AiBudgets {
  /** All users of a plan together, per day. */
  plan: Record<Tier, number | null>;
  /** Each user of a plan, per day. */
  user: Record<Tier, number | null>;
  /** The free tools on the public pages, per day. */
  tools: number | null;
}

export type SlotName = "fast" | "strong" | "premium" | "small";
/** Admin -> AI -> Test connection (src/server/ai/test.ts). */
export interface AiTestResult { ok: boolean; spec: string | null; source: string; latency_ms?: number; reply?: string; error?: string; hint?: string }

/** Admin -> AI models (GET /admin/ai/models). */
export interface AiModels {
  /** What admins saved for everyone (a missing slot uses its setting, shown in `defaults`). */
  slots: Partial<Record<SlotName, string>>;
  defaults: Record<SlotName, string>;
  /** Why a slot can't be used now (null: fine). */
  problems?: Partial<Record<SlotName, string | null>>;
  providers: { id: string; configured: boolean; key_env: string | null }[];
  /** This admin's own model, or null for the normal ones. */
  mine: string | null;
  /** Ollama: on this computer under npm run dev, or anywhere through the saved tunnel URL (admins' own model only). */
  ollama: { enabled: boolean; base: string | null; models: string[]; tunnel?: string | null; local?: boolean };
  /** Ollama's cloud API (OLLAMA_API_KEY): the models it offers. */
  ollama_cloud?: { configured: boolean; models: string[] };
}

export const adminApi = {
  users: (q = "", offset = 0, limit = 25) =>
    api.GET<{ users: AdminUser[]; total: number; offset: number; limit: number }>("/admin/users", { query: { q, offset, limit } }),
  /** `note` shows in the user's "you've been upgraded" window; `notice` in the answer says whether they'll get one. */
  setPlan: (id: number, tier: Tier, days: number | null, note = "") =>
    api.PUT<AdminUser & { notice?: { kind: "upgrade" | "extend" } | null }>(at`/admin/users/${id}/plan`, { body: { tier, days, note } }),
  clearPlan: (id: number) => api.DELETE<AdminUser>(at`/admin/users/${id}/plan`),
  setRole: (id: number, role: "admin" | "user") => api.PUT<AdminUser>(at`/admin/users/${id}/role`, { body: { role } }),
  ban: (id: number, reason: string, days: number | null) => api.POST<AdminUser>(at`/admin/users/${id}/ban`, { body: { reason, days } }),
  unban: (id: number) => api.DELETE<AdminUser>(at`/admin/users/${id}/ban`),
  /** The owner only: give XP / coins (a minus takes away, never below zero). */
  grant: (id: number, xp: number, coins: number, reason: string) => api.POST<AdminUser>(at`/admin/users/${id}/grant`, { body: { xp, coins, reason } }),
  /** The owner only: make XP and coins exactly these amounts (null leaves one as it is). */
  setGame: (id: number, xp: number | null, coins: number | null, reason: string) => api.POST<AdminUser>(at`/admin/users/${id}/grant`, { body: { xp, coins, reason, mode: "set" } }),
  invites: () => api.GET<{ invites: Invite[] }>("/admin/invites"),
  createInvite: async (b: { tier: Tier; days: number | null; max_uses: number; code?: string; note?: string; valid_days: number | null }) => {
    const once = idempotencyKey("admin-invite", b);
    const invite = await api.POST<Invite>("/admin/invites", { body: b, headers: once.headers });
    once.done();
    return invite;
  },
  ai: () => api.GET<AiReport>("/admin/ai"),
  setCap: (usd: number) => api.PUT<AiReport>("/admin/ai", { body: { cap_usd: usd } }),
  setBudgets: (budgets: AiBudgets) => api.PUT<AiReport>("/admin/ai", { body: { budgets } }),
  aiModels: () => api.GET<AiModels>("/admin/ai/models"),
  setAiSlots: (slots: Partial<Record<SlotName, string | null>>) => api.PUT<AiModels>("/admin/ai/models", { body: { slots } }),
  setOllamaUrl: (url: string | null) => api.PUT<AiModels>("/admin/ai/models", { body: { ollama_url: url } }),
  setMyModel: (spec: string | null) => api.PUT<{ spec: string | null }>("/admin/ai/mine", { body: { spec } }),
  testModel: (what: { spec: string } | { slot: SlotName }) => api.POST<AiTestResult>("/admin/ai/test", { body: what }),
  revokeInvite: (code: string) => api.DELETE<{ ok: true }>(at`/admin/invites/${code}`),
};

/** "12 Nov 2026" */
export function shortDate(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

export const usd = (n: number) => (n < 0.01 && n > 0 ? `$${n.toFixed(4)}` : `$${n.toFixed(2)}`);
