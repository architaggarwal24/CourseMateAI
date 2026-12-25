// @vitest-environment node
// The Today speed pass: what every Study page loads before it can paint. The pixel engine (rig, heroes, skins,
// bosses), the chiptune and the Hero world's frame are only ever loaded lazily from the Study shell and Today, so a
// slow phone downloads and runs none of it before the page is up.
import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { reached } from "./source";

describe("the Study shell's first load", () => {
  const files = [...reached(["components/shell/AppShell.tsx", "components/today/Today.tsx", "contexts/AuthContext.tsx"]).keys()];
  it.each(["lib/pixel/rig.ts", "lib/pixel/heroes.ts", "lib/pixel/skins.ts", "lib/pixel/bosses.ts", "components/pixel/PixelSprite.tsx",
    "lib/sound/chip.ts", "components/shell/HeroSidebar.tsx", "components/shell/CommandPalette.tsx", "components/play/BridgeCards.tsx", "components/arena/SeasonBanner.tsx", "components/today/HeroTeasers.tsx",
    // Lamplight loads only for those who picked it (DESIGN.md)
    "components/looks/room/Room.tsx", "components/today/RoomToday.tsx", "components/looks/room/RoomDock.tsx", "lib/sound/desk.ts", "fonts/looks.ts"])(
    "%s is loaded only lazily", (mod) => {
      expect(existsSync(`src/${mod}`)).toBe(true);
      // the walk really followed the shell's imports: it is long, and reaches a module the shell always loads
      expect(files.length).toBeGreaterThan(20);
      expect(files).toContain("components/shell/NavSidebar.tsx");
      expect(files).toContain("components/today/TodayView.tsx");
      expect(files).not.toContain(mod);
    });
});
