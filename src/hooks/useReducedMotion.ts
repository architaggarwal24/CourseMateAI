"use client";
import { useSyncExternalStore } from "react";
import { reducedMotion } from "@/components/fx/motion";

const QUERY = "(prefers-reduced-motion: reduce)";

function subscribe(onChange: () => void): () => void {
  const mql = window.matchMedia?.(QUERY);
  mql?.addEventListener("change", onChange);
  // The in-app "Reduce animations" switch is a class on <html> (Settings, Appearance).
  const mo = new MutationObserver(onChange);
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  return () => { mql?.removeEventListener("change", onChange); mo.disconnect(); };
}

/**
 * True, live, when the visitor asked for less motion: the OS setting or the in-app switch. The same answer as
 * motion/react's useReducedMotionConfig under the app's MotionConfig, without the animation library, so components
 * shown on public pages (the pixel sprites) can use it. False on the server.
 */
export function useReducedMotion(): boolean {
  return useSyncExternalStore(subscribe, reducedMotion, () => false);
}
