"use client";

import { useSyncExternalStore } from "react";
import { useLook } from "@/hooks/useLook";
import { onWindow } from "@/lib/appearance";
import { LOOK_EVENT, ROOM_KEY } from "@/lib/look";
import { LAMPLIGHT, readRoom, skyOf, type RoomConfig, type Sky } from "@/lib/looks/room";
import { useNow } from "@/hooks/useClock";

// the saved room, read again only when it changed (useSyncExternalStore wants the same object back otherwise)
let raw: string | null | undefined, saved: RoomConfig = LAMPLIGHT;
const custom = (): RoomConfig => {
  let now: string | null = null;
  try { now = localStorage.getItem(ROOM_KEY); } catch { /* storage blocked */ }
  if (now !== raw) { raw = now; saved = readRoom(); }
  return raw === undefined ? LAMPLIGHT : saved;
};
const subscribe = onWindow(LOOK_EVENT, "storage");

/** The room the app stands in now: Lamplight's fixed one, or the student's own. */
export function useRoom(): RoomConfig {
  const look = useLook();
  return useSyncExternalStore(subscribe, () => (look === "custom" ? custom() : LAMPLIGHT), () => LAMPLIGHT);
}

/** What the window shows: Lamplight's follows the clock while the page stays open. */
export function useSky(time: RoomConfig["time"]): Sky {
  return skyOf(time, new Date(useNow(60_000, time === "clock")));
}
