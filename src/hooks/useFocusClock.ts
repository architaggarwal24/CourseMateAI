"use client";

import { useEffect, useState } from "react";
import { toast } from "@/components/ui/Toast";
import { useFocusMode } from "@/hooks/useFocusMode";
import { useHUDStore } from "@/hooks/useHUD";
import { FOCUS_MS, postFocusSession } from "@/lib/game/focus";

/**
 * Runs the focus clock (one component at a time: the focus bar, or Lamplight's dial) and returns the milliseconds left.
 * When a focus phase ends the session is counted (Insight for the Hero world), then comes the rest, then focus again.
 * Esc leaves focus mode. A session shorter than the 25 minutes the reward was made for ends the same way but earns no
 * Insight, so the dial is not a way to farm it.
 */
export function useFocusClock({ onPhase, keepSound = false }: { onPhase?: (next: "focus" | "break") => void; keepSound?: boolean } = {}): number {
  const { on, endsAt, pausedLeft, focusMs, exit } = useFocusMode();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!on) return;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, [on, endsAt]);

  // the phase ran out: a focus session is counted (Insight), then the rest; after the rest, focus again
  useEffect(() => {
    if (!on || pausedLeft !== null || endsAt === null || now < endsAt) return;
    const next = useFocusMode.getState().advance();
    onPhase?.(next);
    if (next === "break") {
      const done = "Focus session done. Rest for 5 minutes.";
      if (focusMs < FOCUS_MS) { toast.success(done); return; }
      postFocusSession()
        .then((r) => {
          void useHUDStore.getState().refresh();
          toast.success(r.counted ? `Focus session done: +20 Insight for your next fight. Rest for 5 minutes.` : done);
        })
        .catch(() => toast.success(done));
    } else toast.info(`Back to it: ${Math.round(focusMs / 60_000)} minutes of focus.`);
  }, [on, now, endsAt, pausedLeft, focusMs, onPhase]);

  // Esc leaves focus mode
  useEffect(() => {
    if (!on) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && !e.defaultPrevented && !document.querySelector('[aria-modal="true"]')) exit({ keepSound }); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [on, exit, keepSound]);

  return on ? pausedLeft ?? Math.max(0, (endsAt ?? now) - now) : 0;
}
