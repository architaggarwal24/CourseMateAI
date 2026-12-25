// How the Hero world writes a tier and a length of time.

/** Tier numerals (Bestiary tiers I to IV, forge tiers I to V). */
export const ROMAN = ["", "I", "II", "III", "IV", "V"] as const;

/** "3m 5s": how long a fight took, on the arena's boards. */
export function fightTime(seconds: number): string {
  const s = Math.round(seconds);
  return `${Math.floor(s / 60)}m ${s % 60}s`;
}

/** "3:05": a countdown, or a best time in the book. */
export const minSec = (seconds: number): string => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
