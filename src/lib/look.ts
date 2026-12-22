// The looks (DESIGN.md): how the whole app is dressed. "current" is the Ink design as it was; "lamplight" is the night
// room (components/looks/room). "custom", a room the student builds, comes next. The pick is kept in this browser with
// the other appearance choices (localStorage "cmai_appearance".look) and shows as data-look on <html>, which
// THEME_SCRIPT (lib/theme.ts) sets before the first paint. Current has no attribute.
import { ROUTES } from "./routes";

export const LOOKS = ["current", "lamplight"] as const;
export type Look = (typeof LOOKS)[number];

/**
 * The look of somebody who never chose. The owner's decision is Lamplight for new students (and Current for those who
 * already use the app); it switches when every Study screen has its room, so nobody lands in a half-dressed app.
 */
export const DEFAULT_LOOK: Look = "current";

const KEY = "cmai_appearance";
export const LOOK_EVENT = "cmai:look";

function readPrefs(): Record<string, unknown> {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || "{}");
    return v && typeof v === "object" ? v : {};
  } catch { return {}; }
}

export function readLook(): Look {
  const v = readPrefs().look;
  return (LOOKS as readonly unknown[]).includes(v) ? (v as Look) : DEFAULT_LOOK;
}

/** Show a look on <html> (Current has no attribute). */
export function applyLook(look: Look = readLook()) {
  if (look === "current") delete document.documentElement.dataset.look; else document.documentElement.dataset.look = look;
}

export function setLook(look: Look) {
  try { localStorage.setItem(KEY, JSON.stringify({ ...readPrefs(), look })); } catch { /* private mode: still applies */ }
  applyLook(look);
  window.dispatchEvent(new CustomEvent(LOOK_EVENT, { detail: look }));
}

/** The look showing now (for useSyncExternalStore). */
export const currentLook = (): Look =>
  (typeof document !== "undefined" && (document.documentElement.dataset.look as Look | undefined)) || "current";

/** The screens that have a room so far. Others keep the Current frame in every look until theirs is built. */
export const hasRoom = (pathname: string | null): boolean => pathname === ROUTES.today;
