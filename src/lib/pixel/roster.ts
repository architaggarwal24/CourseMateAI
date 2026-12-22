// The six champions by id and name only, with no pixel data: what the signed-in app's shell needs to know who is
// chosen (hooks/useChampion.ts). The drawn definitions are in ./heroes.ts, which loads with the pixel engine;
// src/lib/pixel/roster.test.ts keeps the two lists the same.
export const ROSTER = [
  { id: "kaien", name: "Kaien" },
  { id: "asha", name: "Asha" },
  { id: "brak", name: "Brak" },
  { id: "mira", name: "Mira" },
  { id: "vex", name: "Vex" },
  { id: "thorne", name: "Thorne" },
] as const satisfies readonly { id: string; name: string }[];

export const DEFAULT_HERO = "kaien";

/** A fighter's display name without the pixel data: one of the six champions, or "hero" (your hero). */
export const rosterName = (id: string | null | undefined): string =>
  id === "hero" ? "Your hero" : (ROSTER.find((h) => h.id === id) ?? ROSTER[0]).name;
