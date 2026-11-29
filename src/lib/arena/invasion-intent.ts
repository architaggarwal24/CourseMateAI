// "Face the invasion" opens /arena?invasion=1 and starts this week's invasion at once. A link alone must not do that:
// a page on another site could link there and start a battle (and its question writing) without the player asking.
// So the button leaves a short-lived mark in this tab's sessionStorage, and the arena starts the invasion only when it
// finds a fresh mark (security run 7). Without one, the arena asks first.
const KEY = "cmai_invasion_intent";
const FRESH_MS = 60_000;

/** Called by the "Face the invasion" button just before it navigates. */
export function markInvasionIntent(now = Date.now()): void {
  try { sessionStorage.setItem(KEY, String(now)); } catch { /* no storage: the arena will ask */ }
}

/** True once for a mark made in the last minute; the mark is removed either way. */
export function takeInvasionIntent(now = Date.now()): boolean {
  try {
    const at = Number(sessionStorage.getItem(KEY));
    sessionStorage.removeItem(KEY);
    return Number.isFinite(at) && at > 0 && now >= at && now - at < FRESH_MS;
  } catch { return false; }
}
