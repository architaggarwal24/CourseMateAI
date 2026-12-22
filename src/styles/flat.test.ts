// @vitest-environment node
// Ink is flat: no gradients, no frosted glass, no glow, apart from the one light layer (see LIT below). (The arena's star dots and two CSS techniques that only
// look like gradients in code are the exceptions: a mask that cuts a border ring, and a range slider's hard-edged fill.)
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const SRC = join(__dirname, "..");
function files(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) { if (name !== "dev") files(p, out); }
    else if (/\.(css|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name) && name !== "tokens.css") out.push(p);
  }
  return out;
}
const ALL = files(SRC).map((p) => ({ file: relative(SRC, p), text: readFileSync(p, "utf8").replace(/\/\*[\s\S]*?\*\//g, "") }));
const ALLOWED = [
  /linear-gradient\(#000 0 0\)/g,                                                   // mask: cut out a border ring
  /linear-gradient\(90deg, var\(--color-accent-text\) var\(--fill[^)]*\)[^;]*/g,      // range slider: hard-edged fill
];

// The Bestiary book is painted on purpose (aged paper, a shaded spine, a curling page): the owner's call, Stage B2.
// Only its own stylesheet may do it.
// (paths compared with forward slashes: on Windows `relative` gives components\bestiary\book.css)
const PAINTED = (file: string) => file.replace(/\\/g, "/").endsWith("components/bestiary/book.css");

// Lamplight is a lit room, not Ink: its stylesheet paints light, wood and one pane of glass on purpose (DESIGN.md). Its
// own rules are in components/looks/room/room.test.ts. Nothing outside that folder may do any of it.
const ROOM = (file: string) => file.replace(/\\/g, "/").startsWith("components/looks/room/");

// The one light layer (redesign Stage 1, "Ink, lit"): only through var(--light-*), and only in these files. Add a file
// here when a screen earns it; the light itself is defined once in tokens.css.
const LIT = ["app/globals.css"];
const slash = (file: string) => file.replace(/\\/g, "/");

describe("flat Ink surfaces", () => {
  it.each(ALL.map((f) => [f.file, f.text]))("%s uses the light layer only if it is on the list", (file, text) => {
    if (!LIT.includes(slash(file as string))) expect(text).not.toMatch(/var\(--light-/);
  });
  it("the light layer is laid on by one utility, .lit", () => {
    const globals = ALL.find((f) => slash(f.file) === "app/globals.css")!.text;
    expect([...globals.matchAll(/var\(--light-[a-z-]+\)/g)].length).toBe(1);
    expect(globals).toMatch(/\.lit\s*\{[^}]*background-image:\s*var\(--light-soft\)/);
  });

  it.each(ALL.filter((f) => !PAINTED(f.file) && !ROOM(f.file)).map((f) => [f.file, f.text]))("%s paints no gradients", (_file, text) => {
    let t = text as string;
    for (const re of ALLOWED) t = t.replace(re, "");
    expect(t).not.toMatch(/(?:linear|radial|conic)-gradient\(/);
    expect(t.replace(/var\(--gradient-arena-stars\)/g, "")).not.toMatch(/var\(--gradient-/);
  });
  // The one exception is the landing hero's small dock (the product-page brief asks for frosted glass); it turns solid
  // in Lite mode and where the browser cannot blur. src/test/signs.test.ts pins that it is the only one.
  const DOCK = (file: string, text: string) => slash(file) !== "components/landing/landing.css" ? text
    : text.replace(/[^{}]*\.lp-dock[^{}]*\{[^{}]*\}/g, "").replace(/@supports not \(\(backdrop-filter[^{]*/g, "");
  it.each(ALL.filter((f) => !ROOM(f.file)).map((f) => [f.file, f.text]))("%s blurs nothing behind it", (file, text) => {
    expect(DOCK(file as string, text as string)).not.toMatch(/backdrop-filter|\bbackdrop-blur/);
  });
  // A blurred shadow in a colour is a glow. Rings (no blur) and plain dark shadows are fine; the pixel arena scene
  // (pixel.css, the moon) keeps its own.
  const COLOURED = /var\(--(?:tone|color-(?:accent|reward|highlight|rarity|danger|success|warning))/;
  const layers = (value: string) => {
    const out: string[] = []; let depth = 0, cur = "";
    for (const ch of value) {
      if (ch === "(") depth++; else if (ch === ")") depth--;
      if (ch === "," && depth === 0) { out.push(cur.trim()); cur = ""; } else cur += ch;
    }
    return [...out, cur.trim()];
  };
  const glows = (css: string) => [
    ...[...css.matchAll(/(?:box|text)-shadow:\s*([^;}]+)/g)].flatMap(([, v]) => layers(v)),
    ...[...css.matchAll(/drop-shadow\(((?:[^()]|\([^()]*(?:\([^()]*\))?[^()]*\))*)\)/g)].map(([, v]) => v.trim()),
  ].filter((l) => {
    const lengths = l.replace(/^inset\s+/, "").replace(/\b(?:color-mix|var|rgba?)\([\s\S]*$/, "").trim().split(/\s+/).map(parseFloat);
    return COLOURED.test(l) && lengths.length >= 3 && lengths[2] > 0;
  });
  it.each(ALL.filter((f) => f.file.endsWith(".css") && !f.file.endsWith("pixel.css")).map((f) => [f.file, f.text]))("%s has no coloured glows", (_file, text) => {
    // the scene itself (the moon, a raging boss) may glow; the HUD and screens around it may not
    expect(glows((text as string).replace(/[^{}]*\.arena-(?:stage__moon|actor__body) \{[^}]*\}/g, ""))).toEqual([]);
  });
  it("text is never painted with a gradient", () => {
    const globals = ALL.find((f) => f.file.endsWith("globals.css"))!.text;
    expect(globals).not.toMatch(/background-clip:\s*text/);
  });
});
