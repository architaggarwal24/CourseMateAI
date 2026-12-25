"use client";

import { useBriefly } from "@/hooks/useBriefly";

export type Feedback = "success" | "error";

/**
 * A short-lived confirm state for a Button: flash("success") after a save or a copy, flash("error")
 * when it failed. It clears itself after `ms`; a new flash restarts the clock. Pass `feedback` to <Button feedback>.
 * It is visual only: anything a screen reader must hear still goes in a toast or a live region.
 */
export function useFeedback(ms = 1600) {
  const [feedback, flash] = useBriefly<Feedback>(ms);
  return { feedback: feedback ?? undefined, flash };
}
