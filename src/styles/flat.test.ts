// @vitest-environment node
// Ink is flat: no gradients, no frosted glass, no glow, apart from the one light layer (see LIT below). (The arena's star dots and two CSS techniques that only
// look like gradients in code are the exceptions: a mask that cuts a border ring, and a range slider's hard-edged fill.)
import { describe, expect, it } from "vitest";
import { sources, withoutCssComments } from "../test/source";

const ALL = sources(/\.(css|tsx)$/).filter((f) => f.file !== "styles/tokens.css").map((f) => ({ file: f.file, text: withoutCssComments(f.text) }));
const ALLOWED = [
  /linear-gradient\(#000 0 0\)/g,                                                   // mask: cut out a border ring
  /linear-gradient\(90deg, var\(--color-accent-text\) var\(--fill[^)]*\)[^;]*/g,      // range slider: hard-edged fill
];

// The Bestiary book is painted on purpose (aged paper, a shaded spine, a curling page): the owner's call.
// Only its own stylesheet may do it.
const PAINTED = (file: string) => file === "components/bestiary/book.css";

// Lamplight is a lit room, not Ink: its stylesheet paints light, wood and one pane of glass on purpose (DESIGN.md). Its
// own rules are in components/looks/room/room.test.ts. Nothing outside that folder and the public site may do any of it.
// The public site is the same night desk (components/landing/night.css): the landing page and login paint its wall, wood
// and lamplight too.
const NIGHT = ["components/landing/night.css", "components/landing/landing.css", "app/login/login.css"];
const ROOM = (file: string) => file.startsWith("components/looks/room/") || NIGHT.includes(file);

// The one light layer ("Ink, lit"): only through var(--light-*), and only in these files. Add a file
// here when a screen earns it; the light itself is defined once in tokens.css.
const LIT = ["app/globals.css"];

describe("flat Ink surfaces", () => {
  it.each(ALL.map((f) => [f.file, f.text]))("%s uses the light layer only if it is on the list", (file, text) => {
    if (!LIT.includes(file as string)) expect(text).not.toMatch(/var\(--light-/);
  });

  it.each(ALL.filter((f) => !PAINTED(f.file) && !ROOM(f.file)).map((f) => [f.file, f.text]))("%s paints no gradients", (_file, text) => {
    let t = text as string;
    for (const re of ALLOWED) t = t.replace(re, "");
    expect(t).not.toMatch(/(?:linear|radial|conic)-gradient\(/);
    expect(t).not.toMatch(/var\(--gradient-/);
  });
  // (The landing hero's small dock is glass too; src/test/signs.test.ts pins that it is the only thing there that is.)
  it.each(ALL.filter((f) => !ROOM(f.file)).map((f) => [f.file, f.text]))("%s blurs nothing behind it", (_file, text) => {
    expect(text as string).not.toMatch(/backdrop-filter|\bbackdrop-blur/);
  });
  // A blurred shadow in a colour is a glow. Rings (no blur) and plain dark shadows are fine; a raging boss's
  // scene (fight.css) keeps its own.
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
  it.each(ALL.filter((f) => f.file.endsWith(".css")).map((f) => [f.file, f.text]))("%s has no coloured glows", (_file, text) => {
    expect(glows((text as string).replace(/\.px-arena\[data-rage\] \{[^}]*\}/, ""))).toEqual([]);
  });
  it("text is never painted with a gradient", () => {
    const globals = ALL.find((f) => f.file.endsWith("globals.css"))!.text;
    expect(globals).not.toMatch(/background-clip:\s*text/);
  });
});
