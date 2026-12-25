"use client";

import { useSyncExternalStore } from "react";
import { LITE_EVENT, liteMode } from "@/lib/lite";
import { onWindow } from "@/lib/appearance";

const subscribe = onWindow(LITE_EVENT);

/** Is lite mode on (src/lib/lite.ts)? Off on the server and during hydration; the class on <html> already styles the page. */
export function useLiteMode(): boolean {
  return useSyncExternalStore(subscribe, liteMode, () => false);
}
