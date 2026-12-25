// The appearance choices this browser keeps, in one record (localStorage "cmai_appearance"): the theme and accent
// (lib/theme.ts), the look (lib/look.ts), Lite mode (lib/lite.ts), the desk's sounds and the radio's volume
// (lib/sound), and the two below. Each choice's own module says what it means; this one only reads and writes.
export const APPEARANCE_KEY = "cmai_appearance";

export function readAppearance(): Record<string, unknown> {
  try {
    const v = JSON.parse(localStorage.getItem(APPEARANCE_KEY) || "{}");
    return v && typeof v === "object" ? v : {};
  } catch { return {}; }                    // no storage (the server, a blocked browser) or a broken record
}

/** Add these choices to the record. Where storage is blocked (private mode) nothing is kept; the choice still applies now. */
export function saveAppearance(choices: Record<string, unknown>): void {
  try { localStorage.setItem(APPEARANCE_KEY, JSON.stringify({ ...readAppearance(), ...choices })); } catch { /* see above */ }
}

/** For useSyncExternalStore: call back whenever one of these window events fires. */
export const onWindow = (...events: string[]) => (callback: () => void): (() => void) => {
  for (const e of events) window.addEventListener(e, callback);
  return () => { for (const e of events) window.removeEventListener(e, callback); };
};

// ── Text size and Reduce animations (Settings, Appearance) ───────────────────────────────────────────────────────────
export interface ReadingChoices { fontSize: "normal" | "large"; reduceAnimations: boolean }

export function readReading(): ReadingChoices {
  const p = readAppearance();
  return { fontSize: p.fontSize === "large" ? "large" : "normal", reduceAnimations: !!p.reduceAnimations };
}

/** Keep them and show them on <html> (THEME_SCRIPT, lib/theme.ts, does the same before the first paint). */
export function setReading(choices: ReadingChoices): void {
  saveAppearance({ ...choices });
  const html = document.documentElement;
  html.classList.toggle("text-lg-mode", choices.fontSize === "large");
  html.classList.toggle("reduce-animations", choices.reduceAnimations);
}
