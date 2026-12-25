// Time as the study, plan and AI tables keep it. Stamps and days are compared as text in SQL, so their shape matters.
// (The game tables keep milliseconds: game/store.ts.)

export const DAY_MS = 86_400_000;

/** An instant to the second: 2027-03-10T09:00:00Z. */
export const stamp = (d: Date = new Date()): string => d.toISOString().replace(/\.\d{3}Z$/, "Z");

/** The UTC day an instant falls on: 2027-03-10. */
export const utcDay = (d: Date = new Date()): string => d.toISOString().slice(0, 10);

/** Midnight UTC at the start of the next day: when a daily limit resets. */
export const nextUtcDay = (now: Date): string => stamp(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1)));

/** Midnight UTC on the 1st of next month: when a monthly limit resets. */
export const nextUtcMonth = (now: Date): string => stamp(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1)));
