// The looks (DESIGN.md): how the whole signed-in app is dressed. "current" is the Ink design as it was; "lamplight" is
// the night room (components/looks/room); "custom" is a room the student builds (lib/looks/room.ts). The pick is kept in this
// browser with the other appearance choices (localStorage "cmai_appearance".look). On <html>, set by THEME_SCRIPT
// (lib/theme.ts) before the first paint:
//   data-look="lamplight" | "custom"   the look (Current has none)
//   data-frame="room"                  the app stands in a room: its own dock instead of the side panel and tab bar
//                                      (Lamplight, and Custom unless its layout is "tiles")
import { APPEARANCE_KEY, readAppearance, saveAppearance } from "./appearance";
import { areaOf } from "./routes";

export const LOOKS = ["current", "lamplight", "custom"] as const;
export type Look = (typeof LOOKS)[number];

/** Somebody who never chose and is new here gets Lamplight; anyone who already uses the app keeps Current (below). */
export const DEFAULT_LOOK: Look = "lamplight";

/** Where the Custom room is kept (lib/looks/room.ts). */
export const ROOM_KEY = "cmai_room";
export const LOOK_EVENT = "cmai:look";
/** Signs that this browser has been used with the app before the looks existed: settings, saved sessions, the last page. */
export const USED_BEFORE = [APPEARANCE_KEY, "cmai_metadata", "cmai_world_study", "cmai_world_hero"] as const;

const isLook = (v: unknown): v is Look => (LOOKS as readonly unknown[]).includes(v);

/** The saved look. THEME_SCRIPT writes one down on the first visit, so "nothing saved" is only a blocked storage. */
export function readLook(): Look {
  const v = readAppearance().look;
  return isLook(v) ? v : "current";
}
/** The Custom room as it was saved: its layout, and the two flat colours painted before its code has loaded (the wall, and
 *  the desk under it). */
function savedRoom(): { layout?: string; paint?: [string, string] } {
  try { return JSON.parse(localStorage.getItem(ROOM_KEY) || "{}") ?? {}; } catch { return {}; }
}

/** Show a look on <html>. */
export function applyLook(look: Look = readLook()) {
  const d = document.documentElement.dataset, room = look === "custom" ? savedRoom() : {};
  for (const [i, v] of ["--look-wall", "--look-desk"].entries()) {
    const paint = room.paint?.[i];
    if (paint) document.documentElement.style.setProperty(v, paint); else document.documentElement.style.removeProperty(v);
  }
  if (look === "current") { delete d.look; delete d.frame; return; }
  d.look = look;
  if (room.layout === "tiles") delete d.frame; else d.frame = "room";
}

export function setLook(look: Look) {
  saveAppearance({ look });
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
