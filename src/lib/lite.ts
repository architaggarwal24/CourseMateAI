// Lite mode: the app on a weak device. A low-end Chromebook, a cheap phone, Save-Data or a slow connection gets the
// same app without the costly extras: decorative loops (the Hero scene's weather and stars, the pet, floating icons,
// spinning rays), sprite fidgets, coin rain and confetti, and the portal's block wipe. Everything still works and every
// state change still shows; only the ambient decoration goes. "auto" decides from the device (default); Settings ->
// App can force it on or off. It shows as class="lite" on <html>, set before the first paint by LITE_SCRIPT.

export type LitePref = "auto" | "on" | "off";

const KEY = "cmai_appearance";            // the same appearance record as the theme, accent, text size and motion
export const LITE_EVENT = "cmai:lite";

interface DeviceHints {
  deviceMemory?: number;                  // GB, Chromium only, capped at 8
  hardwareConcurrency?: number;
  connection?: { saveData?: boolean; effectiveType?: string };
}

/** Is this a device that struggles? Any one sign is enough: Save-Data, a 2G/3G connection, prefers-reduced-data,
 * 2 GB of memory or less, or 4 GB with 4 cores or fewer (a low-end Chromebook). */
export function weakDevice(nav: DeviceHints = typeof navigator === "undefined" ? {} : (navigator as DeviceHints),
  reducedData = typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-data: reduce)")?.matches): boolean {
  const c = nav.connection;
  if (c?.saveData || reducedData) return true;
  if (c?.effectiveType && /(^|-)(2g|3g)$/.test(c.effectiveType)) return true;
  const mem = nav.deviceMemory, cores = nav.hardwareConcurrency;
  if (mem !== undefined && mem <= 2) return true;
  return mem !== undefined && mem <= 4 && cores !== undefined && cores <= 4;
}

function readPrefs(): Record<string, unknown> {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || "{}");
    return v && typeof v === "object" ? v : {};
  } catch { return {}; }
}

export function readLitePref(): LitePref {
  const v = readPrefs().lite;
  return v === "on" || v === "off" ? v : "auto";
}

export const liteFor = (pref: LitePref, weak: boolean): boolean => (pref === "auto" ? weak : pref === "on");

/** Show the saved choice on <html>. Returns whether lite mode is on. */
export function applyLite(pref: LitePref = readLitePref()): boolean {
  const on = liteFor(pref, weakDevice());
  document.documentElement.classList.toggle("lite", on);
  return on;
}

export function setLitePref(pref: LitePref): boolean {
  try { localStorage.setItem(KEY, JSON.stringify({ ...readPrefs(), lite: pref })); } catch { /* private mode: still applies */ }
  const on = applyLite(pref);
  window.dispatchEvent(new CustomEvent(LITE_EVENT, { detail: on }));
  return on;
}

/** Is lite mode on right now (for code that decides whether to start a decorative animation)? */
export const liteMode = (): boolean => typeof document !== "undefined" && document.documentElement.classList.contains("lite");

/** Runs in <head> before the first paint, like THEME_SCRIPT: the same rules as weakDevice() and liteFor(). */
export const LITE_SCRIPT = `(function(){try{var p=JSON.parse(localStorage.getItem('${KEY}')||'{}').lite;var n=navigator,c=n.connection||{},m=n.deviceMemory,k=n.hardwareConcurrency;var w=!!c.saveData||(window.matchMedia&&window.matchMedia('(prefers-reduced-data: reduce)').matches)||/(^|-)(2g|3g)$/.test(c.effectiveType||'')||(m!==undefined&&m<=2)||(m!==undefined&&m<=4&&k!==undefined&&k<=4);if(p==='on'||(p!=='off'&&w))document.documentElement.classList.add('lite');}catch(e){}})();`;
