// The looks (DESIGN.md): how the whole signed-in app is dressed. "current" is the Ink design as it was; "lamplight" is
// the night room (components/looks/room); "custom" is a room the student builds (lib/looks/room.ts). The pick is kept in this
// browser with the other appearance choices (localStorage "cmai_appearance".look). On <html>, set by THEME_SCRIPT
// (lib/theme.ts) before the first paint:
//   data-look="lamplight" | "custom"   the look (Current has none)
//   data-frame="room"                  the app stands in a room: its own dock instead of the side panel and tab bar
//                                      (Lamplight, and Custom unless its layout is "tiles")
import { areaOf } from "./routes";

export const LOOKS = ["current", "lamplight", "custom"] as const;
export type Look = (typeof LOOKS)[number];

/** Somebody who never chose and is new here gets Lamplight; anyone who already uses the app keeps Current (below). */
export const DEFAULT_LOOK: Look = "lamplight";

const KEY = "cmai_appearance";
const ROOM = "cmai_room";
export const LOOK_EVENT = "cmai:look";
/** Signs that this browser has been used with the app before the looks existed: settings, saved sessions, the last page. */
export const USED_BEFORE = [KEY, "cmai_metadata", "cmai_world_study", "cmai_world_hero"] as const;

function readPrefs(): Record<string, unknown> {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || "{}");
    return v && typeof v === "object" ? v : {};
  } catch { return {}; }
}
const isLook = (v: unknown): v is Look => (LOOKS as readonly unknown[]).includes(v);

/** The saved look. THEME_SCRIPT writes one down on the first visit, so "nothing saved" is only a blocked storage. */
export function readLook(): Look {
  const v = readPrefs().look;
  return isLook(v) ? v : "current";
}
const isTiles = (): boolean => { try { return JSON.parse(localStorage.getItem(ROOM) || "{}")?.layout === "tiles"; } catch { return false; } };

/** Show a look on <html>. */
export function applyLook(look: Look = readLook()) {
  const d = document.documentElement.dataset;
  if (look !== "custom") for (const v of ["--look-wall", "--look-desk"]) document.documentElement.style.removeProperty(v);
  if (look === "current") { delete d.look; delete d.frame; return; }
  d.look = look;
  if (look === "custom" && isTiles()) delete d.frame; else d.frame = "room";
}

export function setLook(look: Look) {
  try { localStorage.setItem(KEY, JSON.stringify({ ...readPrefs(), look })); } catch { /* private mode: still applies */ }
  applyLook(look);
  window.dispatchEvent(new CustomEvent(LOOK_EVENT, { detail: look }));
}

/** The look showing now, and whether it stands in a room (for useSyncExternalStore). */
export const currentLook = (): Look => {
  const v = typeof document === "undefined" ? undefined : document.documentElement.dataset.look;
  return isLook(v) ? v : "current";
};
export const inRoom = (): boolean => typeof document !== "undefined" && document.documentElement.dataset.frame === "room";

/** Every Study and Account screen has a room. The Hero world is never dressed by a look. */
export const hasRoom = (pathname: string | null): boolean => { const a = areaOf(pathname ?? ""); return a !== "hero" && (a !== null || pathname === "/today"); };

export const LOOK_AT = "cmai:look-at";
/** Ask the room's lamp to light one spot, such as the passage an answer came from (null: back to the page). */
export const lookAt = (el: Element | null): void => { window.dispatchEvent(new CustomEvent(LOOK_AT, { detail: el })); };
