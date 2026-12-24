// @vitest-environment node
// Lamplight's rules (DESIGN.md, sections 3, 4 and 10), read from its stylesheets.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const read = (f: string) => readFileSync(join(__dirname, f), "utf8");
const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "");
const tokens = strip(read("tokens.css")), css = strip(read("room.css")), skin = strip(read("skin.css"));

const hex = (name: string) => tokens.match(new RegExp(`--lamp-${name}: (#[0-9a-f]{6})`))![1];
const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
type C = number[];
const over = (top: C, a: number, under: C): C => under.map((v, i) => top[i] * a + v * (1 - a));
const lum = (c: C) => { const [r, g, b] = c.map((v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const ratio = (a: C, b: C) => { const [x, y] = [lum(a), lum(b)]; return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };

const night = rgb(hex("night"));
const dims = [...tokens.matchAll(/--room-dim: ([\d.]+)/g)].map((m) => Number(m[1]));
const thin = Number(tokens.match(/--room-veil: calc\(var\(--room-dim\) \* ([\d.]+)\)/)![1]), veils = dims.map((d) => d * thin);

describe("Lamplight: words stay readable in the light and in the dark", () => {
  // the veil lies over text and paper alike; with the lamp off it is 15% stronger (light.ts, paint)
  const shades = [0, ...veils, Math.max(...veils) * 1.15];
  const pair = (fg: string, bg: string, a: number) => ratio(over(night, a, rgb(hex(fg))), over(night, a, rgb(hex(bg))));
  it.each([["ink", "ivory"], ["ink-soft", "ivory"], ["red-ink", "ivory"], ["green", "ivory"], ["ochre-deep", "ivory"], ["blue", "ivory"], ["ink", "sticky"], ["ink-soft", "sticky"], ["ink", "marker"], ["white", "ink"]])(
    "%s on %s is at least 4.5:1 everywhere", (fg, bg) => { for (const a of shades) expect(pair(fg, bg, a), `veil ${a}`).toBeGreaterThanOrEqual(4.5); });

  it("white on the wall and on the desk is at least 4.5:1, by night and by day, in the pool of light and out of it", () => {
    const white = rgb(hex("white")), warm = rgb(hex("warm"));
    for (const surface of ["navy", "walnut"]) for (const dim of dims) {
      const base = rgb(hex(surface));
      // dark corner, and halfway out of the light, where headings and links on the desk lie
      for (const at of [over(night, dim, base), over(warm, 0.14, over(night, dim * 0.28, base))]) expect(ratio(white, at), `${surface} ${dim}`).toBeGreaterThanOrEqual(4.5);
    }
  });
  it("the dock's words are at least 4.5:1 even over a paper", () => {
    const fill = Number(tokens.match(/--room-glass-fill: color-mix\(in srgb, var\(--lamp-glass\) (\d+)%/)![1]) / 100;
    expect(ratio(rgb(hex("white")), over(rgb(hex("glass")), fill, rgb(hex("ivory"))))).toBeGreaterThanOrEqual(4.5);
    expect(ratio(rgb(hex("ink")), rgb(hex("brass")))).toBeGreaterThanOrEqual(4.5);
  });
  it("white on every book's cloth is at least 4.5:1", () => {
    const cloths = read("art.tsx").match(/const CLOTHS = \[([^\]]+)\]/)![1].match(/#[0-9a-f]{6}/g)!;
    expect(cloths.length).toBeGreaterThan(3);
    for (const c of cloths) expect(ratio([255, 255, 255], rgb(c)), c).toBeGreaterThanOrEqual(4.5);
  });
  it("the focus ring shows: brass on the room, ink on paper", () => {
    expect(tokens).toMatch(/--focus-ring-color: var\(--room-focus\)/);
    expect(tokens).toMatch(/\.room-paper \{[^}]*--focus-ring-color: var\(--room-ink\)/);
    expect(tokens).toMatch(/:is\(body, \[data-theme="study"\]\), \.night \.sheet \{[^}]*--focus-ring-color: var\(--room-ink\)/);
    for (const s of ["navy", "walnut"]) expect(ratio(rgb(hex("brass")), rgb(hex(s)))).toBeGreaterThanOrEqual(3);
  });
});

describe("Lamplight: glass, motion and tokens", () => {
  it("colours come from tokens: room.css and skin.css have no raw colour of their own (the map's eight branches aside)", () => {
    expect(css.match(/#[0-9a-f]{3,8}\b|rgba?\(/gi) ?? []).toEqual([]);
    expect(skin.replace(/--mm-\d: #[0-9a-f]{6};/g, "").match(/#[0-9a-f]{3,8}\b|rgba?\(/gi) ?? []).toEqual([]);
  });
  it("skin.css only styles a dressed page: every rule needs the room's marks on <html> or the shell, or a room class", () => {
    const rules = [...skin.replace(/@(?:media|keyframes)[^{]*\{/g, "").matchAll(/([^{}]+)\{[^{}]*\}/g)].map((m) => m[1].trim()).filter((r) => r && !/^(\d+%|from|to)/.test(r));
    expect(rules.length).toBeGreaterThan(100);
    const loose = rules.flatMap((r) => r.split(/,(?![^(]*\))/)).filter((r) => !/data-dressed|data-room|data-btn|data-frame|\.room-|html\.lite|\.ws-top/.test(r));
    expect(loose).toEqual([]);
  });
  it("only the dock and the toasts are glass, and both turn solid in Lite mode and with reduced transparency", () => {
    const glass = [...css.matchAll(/([^{}]+)\{[^{}]*(?<!-webkit-)backdrop-filter:\s*blur/g)].map((m) => m[1].trim().split(/\s+/).pop());
    expect([...new Set(glass)].sort()).toEqual([".room-dock", ".ui-toast"]);
    expect(css).toMatch(/html\.lite \.app-shell\[data-room\] > \.room-dock \{[^}]*background: var\(--room-glass-solid\)[^}]*[^-]backdrop-filter: none/);
    expect(css).toMatch(/html\.lite\[data-frame="room"\]\[data-dressed\][^{]*\.ui-toast \{[^}]*background: var\(--room-glass-solid\)/);
    expect(css.match(/prefers-reduced-transparency: reduce/g)?.length).toBe(2);
  });
  it("the standard backdrop-filter comes after the prefixed one (the minifier keeps the last of a pair)", () => {
    for (const [, body] of css.matchAll(/\{([^{}]*backdrop-filter[^{}]*)\}/g)) expect(body.lastIndexOf("backdrop-filter")).toBeGreaterThan(body.lastIndexOf("-webkit-backdrop-filter") + 8);
  });
  it("every timed movement uses the app's motion tokens, so reduced motion reaches it; loops stop in Lite mode", () => {
    const timed = [...(css + skin).matchAll(/(?:transition|animation):\s*([^;}]+)/g)].map((m) => m[1]).filter((v) => !/infinite|none/.test(v));
    expect(timed.length).toBeGreaterThan(10);
    for (const v of timed) expect(v).toMatch(/var\(--motion-/);
    const loops = [...css.matchAll(/([^{}]+)\{[^{}]*animation:[^;}]*infinite/g)].map((m) => m[1].trim());
    expect(loops).toEqual([".room-rain", ".room-eq rect", ".room-steam"]);
    expect(css).toMatch(/html\.lite :is\(\.room-rain, \.room-eq rect, \.room-steam\) \{ animation: none/);
  });
  it("carries none of the marks: no uppercase, no gradient text, no bar on a left edge, no text under 0.78rem", () => {
    expect(css).not.toMatch(/text-transform:\s*uppercase|background-clip:\s*text|border-left:/);
    for (const [, n] of css.matchAll(/font(?:-size)?:[^;}]*?(\d*\.?\d+)rem/g)) expect(Number(n)).toBeGreaterThanOrEqual(0.78);
  });
  it("renders only in the browser: nothing in the app imports a room file except through dynamic() (the drawings, which are plain SVG, aside)", () => {
    const SRC = join(__dirname, "../../..");
    const walk = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(join(d, e.name)) : /\.tsx?$/.test(e.name) ? [join(d, e.name)] : []);
    const hits = walk(SRC).filter((f) => !f.replace(/\\/g, "/").includes("components/looks/room/") && /from\s+["']@\/components\/looks\/room\/(?!art["'])/.test(readFileSync(f, "utf8")));
    expect(hits).toEqual([]);
  });
});
