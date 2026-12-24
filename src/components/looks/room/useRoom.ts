"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { useLook } from "@/hooks/useLook";
import { LOOK_EVENT } from "@/lib/look";
import { LAMPLIGHT, readRoom, ROOM_KEY, skyOf, type RoomConfig, type Sky } from "@/lib/looks/room";

// the saved room, read again only when it changed (useSyncExternalStore wants the same object back otherwise)
let raw: string | null | undefined, saved: RoomConfig = LAMPLIGHT;
const custom = (): RoomConfig => {
  let now: string | null = null;
  try { now = localStorage.getItem(ROOM_KEY); } catch { /* storage blocked */ }
  if (now !== raw) { raw = now; saved = readRoom(); }
  return raw === undefined ? LAMPLIGHT : saved;
};
const subscribe = (on: () => void) => {
  const events = [LOOK_EVENT, "storage"];
  events.forEach((e) => window.addEventListener(e, on));
  return () => events.forEach((e) => window.removeEventListener(e, on));
};

/** The room the app stands in now: Lamplight's fixed one, or the student's own. */
export function useRoom(): RoomConfig {
  const look = useLook();
  return useSyncExternalStore(subscribe, () => (look === "custom" ? custom() : LAMPLIGHT), () => LAMPLIGHT);
}

/** What the window shows: Lamplight's follows the clock while the page stays open. */
export function useSky(time: RoomConfig["time"]): Sky {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { if (time !== "clock") return; const t = setInterval(() => setNow(new Date()), 60_000); return () => clearInterval(t); }, [time]);
  return skyOf(time, now);
}
