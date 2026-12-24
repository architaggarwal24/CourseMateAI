"use client";

import { useSyncExternalStore } from "react";
import { currentLook, inRoom, LOOK_EVENT, type Look } from "@/lib/look";

const subscribe = (on: () => void) => { window.addEventListener(LOOK_EVENT, on); return () => window.removeEventListener(LOOK_EVENT, on); };

/** The look the student picked. "current" on the server and during hydration: data-look on <html> already styles the page. */
export function useLook(): Look {
  return useSyncExternalStore(subscribe, currentLook, () => "current");
}

/** Does the app stand in a room (its own dock and desk), rather than in the usual frame? */
export function useInRoom(): boolean {
  return useSyncExternalStore(subscribe, inRoom, () => false);
}
