// @vitest-environment node
// The Today speed pass: what every Study page loads before it can paint. The pixel engine (rig, heroes, skins,
// bosses), the chiptune and the Hero world's frame are only ever loaded lazily from the Study shell and Today, so a
// slow phone downloads and runs none of it before the page is up.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const SRC = join(__dirname, "..");
const exists = (p: string) => { try { return statSync(p).isFile(); } catch { return false; } };
function resolveSpec(from: string, spec: string): string | null {
  const base = spec.startsWith("@/") ? join(SRC, spec.slice(2)) : spec.startsWith(".") ? resolve(dirname(from), spec) : null;
  if (!base) return null;
  for (const c of [`${base}.ts`, `${base}.tsx`, join(base, "index.ts"), join(base, "index.tsx")]) if (exists(c)) return c;
  return null;
}
/** Static (load-time) imports only: `import()` and type-only imports are left out. */
function staticImports(file: string): string[] {
  const text = readFileSync(file, "utf8");
  const out: string[] = [];
  for (const m of text.matchAll(/^\s*(?:import|export)\s+(?!type\b)([^;]*?)\s+from\s+["']([^"']+)["']/gm)) {
    const what = m[1].trim();
    if (/^\{[^}]*\}$/.test(what) && what.slice(1, -1).split(",").every((s) => !s.trim() || s.trim().startsWith("type "))) continue;
    const r = resolveSpec(file, m[2]);
    if (r) out.push(r);
  }
  for (const m of text.matchAll(/^\s*import\s+["']([^"']+)["']/gm)) { const r = resolveSpec(file, m[1]); if (r) out.push(r); }
  return out;
}
function closure(roots: string[]): Set<string> {
  const seen = new Set<string>(); const stack = [...roots];
  while (stack.length) { const f = stack.pop()!; if (seen.has(f)) continue; seen.add(f); stack.push(...staticImports(f)); }
  return seen;
}
const rel = (f: string) => relative(SRC, f).replace(/\\/g, "/");

describe("the Study shell's first load", () => {
  const roots = ["components/shell/AppShell.tsx", "components/today/Today.tsx", "contexts/AuthContext.tsx"].map((p) => join(SRC, p));
  const files = [...closure(roots)].map(rel);
  it.each(["lib/pixel/rig.ts", "lib/pixel/heroes.ts", "lib/pixel/skins.ts", "lib/pixel/bosses.ts", "components/arena/pixel/PixelSprite.tsx",
    "lib/sound/chip.ts", "components/shell/HeroSidebar.tsx", "components/play/BridgeCards.tsx", "components/play/SeasonBanner.tsx",
    // Lamplight loads only for those who picked it (DESIGN.md)
    "components/looks/room/Room.tsx", "components/looks/room/RoomToday.tsx", "components/looks/room/RoomDock.tsx", "lib/sound/desk.ts", "fonts/looks.ts"])(
    "%s is loaded only lazily", (mod) => {
      // the walk really followed the shell's imports: it is long, and reaches a module the shell always loads
      expect(files.length).toBeGreaterThan(20);
      expect(files).toContain("components/shell/NavSidebar.tsx");
      expect(files).toContain("components/today/TodayView.tsx");
      expect(files).not.toContain(mod);
    });
});
