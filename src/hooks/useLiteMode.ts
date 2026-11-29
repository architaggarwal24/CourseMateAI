"use client";

import { useSyncExternalStore } from "react";
import { LITE_EVENT, liteMode } from "@/lib/lite";

const subscribe = (on: () => void) => { window.addEventListener(LITE_EVENT, on); return () => window.removeEventListener(LITE_EVENT, on); };

/** Is lite mode on (src/lib/lite.ts)? Off on the server and during hydration; the class on <html> already styles the page. */
export function useLiteMode(): boolean {
  return useSyncExternalStore(subscribe, liteMode, () => false);
}
