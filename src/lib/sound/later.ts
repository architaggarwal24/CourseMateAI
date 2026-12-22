// A sound effect from code that every page loads (the portal, the coin rain): the chiptune engine (./chip.ts) is
// fetched the first time a sound is played instead of with the page (the Today speed pass). Later sounds play at once.
import type { Sfx } from "./chip";

export function sfxLater(name: Sfx): void {
  void import("./chip").then((m) => m.sfx(name)).catch(() => {});
}
