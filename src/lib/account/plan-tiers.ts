// The plans' names, which plan each feature starts on, and what counts as a better plan: plain rules, shared by the
// server (src/server/plans.ts), the admin page's preview and the public feature pages (src/lib/landing/features.ts),
// which mustn't pull in the database code.
export const TIERS = ["apprentice", "scholar", "sage", "archmage"] as const;
export type Tier = (typeof TIERS)[number];
export const TIER_NAMES: Record<Tier, string> = { apprentice: "Apprentice", scholar: "Scholar", sage: "Sage", archmage: "Archmage" };

/** Scanned pages and photos the AI reads a day. */
export const OCR_PAGES_DAY: Record<Tier, number> = { apprentice: 10, scholar: 50, sage: 150, archmage: 400 };

/** feature -> the lowest tier that has it */
export const FEATURES = {
  review_queue: "scholar",
  exam_mode: "sage",
  concept_map: "sage",
  pdf_viewer: "sage",
} as const satisfies Record<string, Tier>;
export type Feature = keyof typeof FEATURES;
export const FEATURE_NAMES: Record<Feature, string> = {
  review_queue: "Spaced-repetition review", exam_mode: "Exam mode",
  concept_map: "The concept map", pdf_viewer: "The PDF page viewer",
};
export const has = (tier: Tier, feature: Feature): boolean => TIERS.indexOf(tier) >= TIERS.indexOf(FEATURES[feature]);

// ── A plan changes: is it worth a "you've been upgraded" window, and what does the window list? ───────────────────────
export interface PlanState { tier: Tier; expiresAt: string | null }
/** The longest note an admin can leave with a plan. */
export const NOTE_MAX = 280;
/** The limits a window compares between two plans. */
export const GAIN_KEYS = ["documents", "courses", "ai_calls_day", "pdf_mb"] as const;

/** Does `after` end later than `before`? (No end beats any end.) */
function longer(after: string | null, before: string | null): boolean {
  if (after === null) return before !== null;
  return before !== null && new Date(after).getTime() > new Date(before).getTime();
}

/** What changed, worth a window: a higher plan, or the same paid plan for longer. */
export function noticeKind(before: PlanState, after: PlanState, extensions: boolean): "upgrade" | "extend" | null {
  if (TIERS.indexOf(after.tier) > TIERS.indexOf(before.tier)) return "upgrade";
  if (extensions && after.tier === before.tier && after.tier !== TIERS[0] && longer(after.expiresAt, before.expiresAt)) return "extend";
  return null;
}

/** An admin's note: trimmed, at most NOTE_MAX characters, or null. */
export function cleanNote(note: unknown): string | null {
  if (typeof note !== "string") return null;
  const t = note.replace(/\s+/g, " ").trim().slice(0, NOTE_MAX);
  return t || null;
}

/** The features `to` has and `from` doesn't, and the limits that went up. */
export function planDifference(from: Tier, to: Tier, limitsOf: (t: Tier) => Partial<Record<(typeof GAIN_KEYS)[number], number>>) {
  const before = limitsOf(from), after = limitsOf(to);
  return {
    unlocked: (Object.keys(FEATURES) as Feature[]).filter((f) => has(to, f) && !has(from, f)).map((f) => ({ feature: f, name: FEATURE_NAMES[f] })),
    gains: GAIN_KEYS.filter((k) => (after[k] ?? 0) > (before[k] ?? 0)).map((k) => ({ key: k, from: before[k] ?? 0, to: after[k] ?? 0 })),
  };
}
