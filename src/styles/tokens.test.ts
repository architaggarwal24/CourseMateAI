// @vitest-environment node
import { describe, expect, it } from "vitest";
import { offenders, read, sources, withoutCssComments } from "../test/source";

const code = withoutCssComments(read("styles/tokens.css"));

// ── read the two themes out of tokens.css ────────────────────────────────────
function declarations(selectorStart: RegExp): Record<string, string> {
  const block = code.match(new RegExp(selectorStart.source + String.raw`[^{]*\{([\s\S]*?)\n\}`, "m"));
  if (!block) throw new Error(`no block for ${selectorStart}`);
  const out: Record<string, string> = {};
  for (const m of block[1].matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/g)) out[m[1]] = m[2].trim();
  return out;
}
function resolve(own: Record<string, string>, base: Record<string, string>): Record<string, string> {
  const get = (name: string, depth = 0): string => {
    const raw = own[name] ?? base[name];
    if (raw === undefined) throw new Error(`${name} is not defined`);
    if (depth > 10) throw new Error(`${name}: reference loop`);
    return raw.replace(/var\((--[a-z0-9-]+)\)/g, (_, n) => get(n, depth + 1));
  };
  return Object.fromEntries([...Object.keys({ ...base, ...own })].map((k) => [k, get(k)]));
}
// --font-onest / --font-wordmark / --font-geist-mono / --font-pixel are defined at runtime by next/font
const FONTS = { "--font-onest": "Onest", "--font-wordmark": "Bricolage wordmark", "--font-geist-mono": "Geist Mono", "--font-pixel": "pixel-face", "--font-pixel-body": "pixel-body-face" };
// the primitives (--prim-*): raw values the themes point at
const PRIMITIVES = declarations(/^:root(?=\s*\{)/);
const BASE = { ...FONTS, ...PRIMITIVES };
const studyOwn = declarations(/:root,\s*\[data-theme="study"\]/);
const study = resolve(studyOwn, BASE);
const light = resolve(declarations(/:root\[data-mode="light"\],/), { ...BASE, ...studyOwn });
const play = resolve(declarations(/\[data-theme="play"\]/), study);
const THEMES = { study, light, play } as const;

// ── WCAG contrast ────────────────────────────────────────────────────────────
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const lum = (hex: string) => {
  const [r, g, b] = rgb(hex).map((v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)]; return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const tint = (fg: string, bg: string, a: number) =>
  "#" + rgb(fg).map((v, i) => Math.round(v * a + rgb(bg)[i] * (1 - a)).toString(16).padStart(2, "0")).join("");

const SURFACES = ["surface", "surface-sunken", "elevated", "elevated-hover", "raised", "raised-hover"];
const TEXT_ON_SURFACE = [
  "text", "text-secondary", "muted",
  "accent-text", "accent-alt-text", "highlight-text", "success-text", "warning-text", "danger-text", "reward",
  "rarity-common", "rarity-rare", "rarity-epic", "rarity-legendary",
];
const FILL_PAIRS = [
  ["accent", "on-accent"],
  ["success", "on-success"], ["danger", "on-danger"], ["reward", "on-reward"],
];

describe.each(Object.entries(THEMES))("%s theme meets WCAG AA", (_name, t) => {
  const c = (n: string) => t[`--color-${n}`];

  it("has a hex value for every colour token", () => {
    for (const [k, v] of Object.entries(t)) if (k.startsWith("--color-") && !k.includes("scroll")) expect(v, k).toMatch(/^#[0-9a-f]{6}$/i);
  });

  it.each(TEXT_ON_SURFACE)("%s text is at least 4.5:1 on every surface", (token) => {
    for (const s of SURFACES) expect(ratio(c(token), c(s)), `${token} on ${s}`).toBeGreaterThanOrEqual(4.5);
  });

  it.each(FILL_PAIRS)("text on a %s fill (%s) is at least 4.5:1", (fill, on) => {
    expect(ratio(c(fill), c(on)), `${on} on ${fill}`).toBeGreaterThanOrEqual(4.5);
  });

  it("accent text and muted text stay readable on a tinted accent background (bg-accent-*/20 over a card)", () => {
    const bg = tint(c("accent"), c("elevated"), 0.2);
    expect(ratio(c("accent-text"), bg)).toBeGreaterThanOrEqual(4.5);
    expect(ratio(c("muted"), bg)).toBeGreaterThanOrEqual(4.5);
  });

  it("the focus ring is at least 3:1 against the surfaces", () => {
    const ring = t["--focus-ring-color"];
    for (const s of SURFACES) expect(ratio(ring, c(s)), `focus ring on ${s}`).toBeGreaterThanOrEqual(3);
  });
});

describe("the Study theme (Ink)", () => {
  it("has one accent: the legacy purple and gold highlights resolve to the same blue, in both modes", () => {
    for (const t of [study, light]) for (const n of ["accent-alt", "highlight"]) {
      expect(t[`--color-${n}`]).toBe(t["--color-accent"]);
      expect(t[`--color-${n}-text`]).toBe(t["--color-accent-text"]);
    }
  });
  // depth comes from four surface levels, each a step lighter in dark mode
  const lightness = (hex: string) => lum(hex);
  it("dark mode steps up: page < rail < card < raised", () => {
    const steps = ["surface", "surface-sunken", "elevated", "raised"].map((n) => lightness(study[`--color-${n}`]));
    for (let i = 1; i < steps.length; i++) expect(steps[i], `level ${i}`).toBeGreaterThan(steps[i - 1]);
  });
  it("light mode: cards and raised surfaces are lighter than the paper page and the rail", () => {
    expect(lightness(light["--color-elevated"])).toBeGreaterThan(lightness(light["--color-surface"]));
    expect(lightness(light["--color-surface"])).toBeGreaterThan(lightness(light["--color-surface-sunken"]));
    expect(light["--color-raised"]).toBe(light["--color-elevated"]);
  });
  it("components never read a primitive: --prim-* appears only in tokens.css", () => {
    expect(offenders(sources(/\.(css|tsx?)$/), /var\(--prim-/)).toEqual(["styles/tokens.css"]);
  });
  it("reduced motion zeroes every motion token", () => {
    const reduced = code.match(/prefers-reduced-motion: reduce\)\s*\{([\s\S]*?)\n\}/)?.[1] ?? "";
    for (const m of ["press", "fast", "base", "slow", "stage"]) expect(reduced, m).toMatch(new RegExp(`--motion-${m}:\\s*0`));
  });
});

describe("flat: no gradients, glass or glow (one light layer allowed)", () => {
  const tokens = [...code.matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/g)].map((m) => [m[1], m[2]] as const);
  it("the only gradient token is the light layer", () => {
    const painted = [...new Set(tokens.filter(([, v]) => /gradient\(/.test(v)).map(([t]) => t))].sort();
    expect(painted).toEqual(["--light-soft"]);
  });
  it("the light layer is faint, fainter still in light mode, and absent in Hero", () => {
    const pct = (v: string) => Number(v.match(/(\d+)%/)![1]);
    expect(pct(studyOwn["--light-color"])).toBeLessThanOrEqual(20);
    expect(pct(light["--light-color"])).toBeLessThan(pct(studyOwn["--light-color"]));
    expect(play["--light-soft"]).toBe("none");
    for (const media of ["prefers-reduced-transparency: reduce", "print"]) {
      expect(code, media).toMatch(new RegExp(`@media \\(?${media.replace(/[()]/g, "\\$&")}\\)?\\s*\\{[^}]*--light-soft:\\s*none`));
    }
  });
  it.each(Object.entries(THEMES))("%s: panels are opaque and have a tint and a panel shadow", (_n, t) => {
    expect(t["--color-elevated"]).toMatch(/^#[0-9a-f]{6}$/i);
    expect(t["--color-raised"]).toMatch(/^#[0-9a-f]{6}$/i);
    expect(t["--color-border"]).toMatch(/^#[0-9a-f]{6}$/i);
    expect(t["--surface-tint"]).toMatch(/^rgba\(/);
    expect(t["--shadow-panel"]).toBeTruthy();
  });
});

describe("the Hero theme (darker Ink)", () => {
  it("stays dark in light mode, and uses gold only as the highlight/reward", () => {
    expect(code).toMatch(/\[data-theme="play"\] \{\s*color-scheme: dark;/);
    expect(play["--color-highlight"]).toBe(play["--color-reward"]);
    expect(play["--color-highlight"]).not.toBe(play["--color-accent"]);
  });
  it("defines every token the Study theme does", () => {
    expect(Object.keys(play).sort()).toEqual(Object.keys(study).sort());
  });
});

describe("tailwind colours", () => {
  const globals = withoutCssComments(read("app/globals.css"));
  const theme = globals.match(/@theme inline\s*\{([\s\S]*?)\n\}/)?.[1] ?? "";
  const colors = [...theme.matchAll(/(--color-[a-z0-9-]+)\s*:\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()] as const);

  it("every Tailwind colour is a var() pointing at a token that exists", () => {
    for (const [name, value] of colors) {
      const token = value.match(/^var\((--[a-z0-9-]+)\)$/)?.[1];
      expect(token, `${name}: ${value}`).toBeTruthy();
      expect(study[token!], token).toBeDefined();
    }
  });
  it("no Tailwind colour shares a token's name (a theme variable must never shadow a token)", () => {
    for (const [name] of colors) expect(Object.keys(study), name).not.toContain(name);
  });
});
