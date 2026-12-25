// Light / dark (Settings -> Appearance, and the Ctrl K menu). The choice is System (the device's setting), Light or
// Dark, kept in localStorage "cmai_appearance".theme next to the font size and Reduce animations. It shows as
// data-mode="light|dark" on <html>, which switches the colour tokens (styles/tokens.css). THEME_SCRIPT runs in
// <head> before the first paint, so a reload never flashes the wrong colours.

import { APPEARANCE_KEY, readAppearance, saveAppearance } from "./appearance";
import { DEFAULT_LOOK, LOOKS, ROOM_KEY, USED_BEFORE } from "./look";

export type ThemePref = "system" | "light" | "dark";
export type Mode = "light" | "dark";

export const THEME_EVENT = "cmai:theme";
export const ACCENT_EVENT = "cmai:accent";
const DARK_QUERY = "(prefers-color-scheme: dark)";


export function readThemePref(): ThemePref {
  const t = readAppearance().theme;
  return t === "light" || t === "dark" ? t : "system";
}

const systemIsDark = () => {
  try { return window.matchMedia?.(DARK_QUERY)?.matches !== false; } catch { return true; }
};

export const resolveMode = (pref: ThemePref, systemDark: boolean): Mode =>
  pref === "system" ? (systemDark ? "dark" : "light") : pref;

/** Show the saved choice (or `pref`) on <html>. Returns the mode now showing. */
export function applyThemePref(pref: ThemePref = readThemePref()): Mode {
  const mode = resolveMode(pref, systemIsDark());
  document.documentElement.dataset.mode = mode;
  return mode;
}

export function setThemePref(pref: ThemePref): Mode {
  saveAppearance({ theme: pref });
  window.dispatchEvent(new CustomEvent(THEME_EVENT, { detail: pref }));
  return applyThemePref(pref);
}

/** Switch to the opposite of what is showing (an explicit choice from then on). */
export function toggleMode(): Mode {
  return setThemePref(document.documentElement.dataset.mode === "light" ? "dark" : "light");
}

/** While the choice is System, follow the device when it switches. Returns a cleanup. */
export function watchSystemMode(): () => void {
  const mql = window.matchMedia?.(DARK_QUERY);
  const onChange = () => { if (readThemePref() === "system") applyThemePref("system"); };
  mql?.addEventListener("change", onChange);
  return () => mql?.removeEventListener("change", onChange);
}

// ── Study's accent colour (Study's own calm identity) ─────────────────────────────────────
export const ACCENTS = ["ink", "teal", "plum", "forest", "ember"] as const;
export type Accent = (typeof ACCENTS)[number];
export function readAccent(): Accent {
  const a = readAppearance().accent;
  return (ACCENTS as readonly unknown[]).includes(a) ? (a as Accent) : "ink";
}
/** Show an accent on <html> (data-accent; Ink, the default, has none). */
function applyAccent(a: Accent = readAccent()) {
  if (a === "ink") delete document.documentElement.dataset.accent; else document.documentElement.dataset.accent = a;
}
export function setAccent(a: Accent) {
  saveAppearance({ accent: a });
  window.dispatchEvent(new CustomEvent(ACCENT_EVENT, { detail: a }));
  applyAccent(a);
}

/** Has this browser been used with the app before (lib/look.ts, USED_BEFORE)? Then it keeps the design it knows. */
const list = (values: readonly string[]) => JSON.stringify(values).replace(/"/g, "'");
const USED = `${list(USED_BEFORE)}.some(function(k){return localStorage.getItem(k)!==null})`;

/** Runs in <head> before the first paint: mode, accent, look (lib/look.ts: picked once on the first visit), text size and Reduce animations. Dark when anything goes wrong. */
export const THEME_SCRIPT = `(function(){var h=document.documentElement;try{var p=JSON.parse(localStorage.getItem('${APPEARANCE_KEY}')||'{}');var t=p.theme==='light'||p.theme==='dark'?p.theme:(window.matchMedia&&window.matchMedia('${DARK_QUERY}').matches===false?'light':'dark');h.dataset.mode=t;if(${list(ACCENTS.filter((a) => a !== "ink"))}.indexOf(p.accent)>-1)h.dataset.accent=p.accent;if(${list(LOOKS)}.indexOf(p.look)<0){p.look=${USED}?'current':'${DEFAULT_LOOK}';try{localStorage.setItem('${APPEARANCE_KEY}',JSON.stringify(p));}catch(e4){}}if(p.look!=='current'){h.dataset.look=p.look;var r={};if(p.look==='custom'){try{r=JSON.parse(localStorage.getItem('${ROOM_KEY}')||'{}')||{};}catch(e3){}var c=r.paint||[];if(/^#[0-9a-f]{6}$/.test(c[0])&&/^#[0-9a-f]{6}$/.test(c[1])){h.style.setProperty('--look-wall',c[0]);h.style.setProperty('--look-desk',c[1]);}}if(r.layout!=='tiles')h.dataset.frame='room';}if(p.fontSize==='large')h.classList.add('text-lg-mode');if(p.reduceAnimations)h.classList.add('reduce-animations');}catch(e){h.dataset.mode='dark';try{localStorage.removeItem('${APPEARANCE_KEY}');}catch(e2){}}})();`;
