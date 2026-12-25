"use client";

import { useEffect, useMemo, useState } from "react";

/** The time now (ms), read again every `everyMs` while `on`. */
export function useNow(everyMs: number, on: unknown = true): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (on === false || on === null) return;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), everyMs);
    return () => clearInterval(t);
  }, [everyMs, on]);
  return now;
}

/** Whole seconds since `start` (ms since epoch), or since the component appeared. */
export function useSecondsSince(start?: number): number {
  const [mounted] = useState(() => Date.now());
  return Math.max(0, Math.floor((useNow(1000) - (start ?? mounted)) / 1000));
}

/** Whole seconds left until `deadline` (ms since epoch); null when there is no clock. */
export function useSecondsLeft(deadline: number | null): number | null {
  const now = useNow(250, deadline);
  return deadline === null ? null : Math.max(0, Math.ceil((deadline - now) / 1000));
}

/** Whole seconds left of a wait of `seconds` (null: nothing to wait for, 0). Starts again when `seconds` changes. */
export function useCountdown(seconds: number | null): number {
  const deadline = useMemo(() => (seconds && seconds > 0 ? Date.now() + seconds * 1000 : null), [seconds]);
  return Math.min(seconds ?? 0, useSecondsLeft(deadline) ?? 0);
}
