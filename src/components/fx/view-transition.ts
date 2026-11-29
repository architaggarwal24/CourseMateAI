import { flushSync } from "react-dom";
import { reducedMotion } from "./motion";

type WithTransitions = Document & { startViewTransition?: (update: () => void) => { finished: Promise<void> } };

/**
 * A change on one page that should cross-fade instead of snapping (UX details, #9): the old view fades into the new
 * one in under 300 ms (the root group's 200 ms in app/globals.css). The React update runs synchronously inside the
 * transition (flushSync), so the browser captures the real "after" state. Without View Transitions, or with reduced
 * motion (the OS setting or the in-app switch), the update simply happens.
 */
export function withViewTransition(update: () => void): void {
  const doc = typeof document === "undefined" ? undefined : (document as WithTransitions);
  if (!doc?.startViewTransition || reducedMotion()) { update(); return; }
  doc.startViewTransition(() => flushSync(update));
}
