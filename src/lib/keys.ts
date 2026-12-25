export const isTyping = (t: EventTarget | null): boolean =>
  t instanceof HTMLElement && (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName));

/**
 * Should a global keyboard shortcut (answer keys, move keys, flashcard arrows) ignore this key press?
 * Yes while the user is typing, while a modal / menu / listbox / tab list has the key, or while any modal dialog is open
 * (the Retreat confirmation, the command palette, an account menu): those own the keyboard.
 */
export function shortcutBlocked(e: KeyboardEvent): boolean {
  if (e.ctrlKey || e.metaKey || e.altKey) return true;
  if (isTyping(e.target)) return true;
  if (e.target instanceof Element && e.target.closest('[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"], [role="tablist"], [cmdk-root]')) return true;
  return typeof document !== "undefined" && !!document.querySelector('[aria-modal="true"], [role="menu"][data-state="open"]');
}

/** True on a Mac (and iPad / iPhone keyboards), where shortcuts use ⌘ rather than Ctrl. */
function isApple(): boolean {
  if (typeof navigator === "undefined") return false;
  const platform = (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData?.platform || navigator.platform || "";
  return /mac|iphone|ipad|ipod/i.test(platform) || /Macintosh|iPhone|iPad/.test(navigator.userAgent);
}

/** A shortcut as people read it: ["mod", "K"] -> "⌘K" on a Mac, "Ctrl+K" elsewhere. */
export function shortcutLabel(keys: string[]): string {
  const apple = isApple();
  const parts = keys.map((k) => (k === "mod" ? (apple ? "⌘" : "Ctrl") : k === "shift" ? (apple ? "⇧" : "Shift") : k));
  return apple ? parts.join("") : parts.join("+");
}

/** The arrow keys of a radio group or a row of choices, as a step: 1 (right, down), -1 (left, up), 0 for any other key. */
export const arrowStep = (key: string): -1 | 0 | 1 => (key === "ArrowRight" || key === "ArrowDown" ? 1 : key === "ArrowLeft" || key === "ArrowUp" ? -1 : 0);
