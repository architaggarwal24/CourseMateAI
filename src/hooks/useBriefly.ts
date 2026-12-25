"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/** A value that goes away by itself after `ms` (null again). Showing another one starts the wait over. */
export function useBriefly<T>(ms: number): [T | null, (value: T, forMs?: number) => void] {
  const [value, setValue] = useState<T | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const show = useCallback((next: T, forMs = ms) => {
    clearTimeout(timer.current);
    setValue(next);
    timer.current = setTimeout(() => setValue(null), forMs);
  }, [ms]);
  useEffect(() => () => clearTimeout(timer.current), []);
  return [value, show];
}
