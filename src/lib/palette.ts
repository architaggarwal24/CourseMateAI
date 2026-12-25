// The command palette's shared keys: the event that opens it and the shortcut test. A module of its own so the
// palette and its loader both import it, rather than each other (the loader loads the palette lazily).

export const PALETTE_EVENT = "cmai:command-palette";

/** Open the palette from anywhere (the sidebar's search button). */
export const openCommandPalette = () => window.dispatchEvent(new Event(PALETTE_EVENT));

/** True for ⌘K / Ctrl+K when no other dialog owns the keyboard (two focus traps would fight). */
export function isPaletteKey(e: KeyboardEvent): boolean {
  if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== "k") return false;
  return !document.querySelector('[aria-modal="true"]:not(.cmdk-dialog)');
}
