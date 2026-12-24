"use client";

import { useEffect, useState } from "react";
import { useLook } from "@/hooks/useLook";

export type RoomKit = typeof import("./room/kit");
let loaded: RoomKit | null = null;

/** The desk's tools (stamps, bell, highlighters) while a room look is worn; null in Current, which never downloads them. */
export function useRoomKit(): RoomKit | null {
  const dressed = useLook() !== "current";
  const [kit, setKit] = useState<RoomKit | null>(null);
  useEffect(() => {
    if (!dressed) { setKit(null); return; }
    if (loaded) { setKit(loaded); return; }
    let alive = true;
    void import("./room/kit").then((m) => { loaded = m; if (alive) setKit(m); }).catch(() => { /* offline: the usual buttons do the same */ });
    return () => { alive = false; };
  }, [dressed]);
  return kit;
}
