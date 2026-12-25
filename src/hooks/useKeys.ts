"use client";

import { useLayoutEffect, useRef } from "react";
import { shortcutBlocked } from "@/lib/keys";

/**
 * What each key does right now, by `KeyboardEvent.key` (letters in lower case); a falsy entry leaves the key alone.
 * "Enter" is Space as well: the screen's main action.
 */
export type Keys = Record<string, (() => unknown) | false | null | undefined>;

/** 1, 2, 3 ... pick from a list, in the order it is shown. */
export const numberKeys = <T,>(items: readonly T[], pick: (item: T) => unknown): Keys =>
  Object.fromEntries(items.slice(0, 9).map((item, i) => [i + 1, () => pick(item)]));

const ownsEnter = (t: EventTarget | null) => t instanceof Element && !!t.closest("button:not([role=radio]), a, summary");

/**
 * The keys of the screen on show. They stay out of the way of typing, dialogs and menus (shortcutBlocked), and a
 * focused button or link answers its own Enter and Space. One listener for the life of the screen, bound before it
 * paints and reading the latest `keys`: a key pressed the moment a question shows is never lost between renders.
 */
export function useKeys(keys: Keys): void {
  const live = useRef(keys);
  live.current = keys;
  useLayoutEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const key = e.key === " " ? "Enter" : e.key.length === 1 ? e.key.toLowerCase() : e.key;
      const act = Object.hasOwn(live.current, key) && live.current[key];
      if (!act || shortcutBlocked(e) || (key === "Enter" && ownsEnter(e.target))) return;
      e.preventDefault();
      act();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}
