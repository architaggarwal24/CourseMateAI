// @vitest-environment node
// The product-page pass: guards for the marks of a generated-looking page, so they do not come back. Each rule reads
// the source as text. Comments are stripped first: a comment may name what a rule forbids.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const SRC = join(__dirname, "..");
const slash = (p: string) => relative(SRC, p).replace(/\\/g, "/");
function files(dir: string, ext: RegExp, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) { if (name !== "dev") files(p, ext, out); }
    else if (ext.test(name) && !/\.test\.tsx?$/.test(name)) out.push(p);
  }
  return out;
}
const strip = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
const CODE = files(SRC, /\.(tsx?|json)$/).map((p) => ({ file: slash(p), text: strip(readFileSync(p, "utf8")) }));
const CSS = files(SRC, /\.css$/).map((p) => ({ file: slash(p), text: strip(readFileSync(p, "utf8")) }));
const LANDING = CSS.find((f) => f.file === "components/landing/landing.css")!.text;
const NIGHT = CSS.find((f) => f.file === "components/landing/night.css")!.text;

const hits = (list: { file: string; text: string }[], re: RegExp) =>
  list.flatMap((f) => [...f.text.matchAll(re)].map((m) => `${f.file}: ${m[0].trim().slice(0, 80)}`));

describe("no sparkles", () => {
  it("no Sparkles icon is exported or imported", () => {
    expect(hits(CODE.filter((f) => !f.file.endsWith(".json")), /\bSparkles(?:Icon)?\b/g)).toEqual([]);
  });
  it("no sparkle emoji anywhere", () => {
    expect(hits([...CODE, ...CSS], /✨/g)).toEqual([]);
  });
});

describe("no interpunct separators", () => {
  // A centred dot between spaces joins labels ("Bio.pdf · p.2"); a comma or a colon does that job. Chemistry keeps
  // its dot inside a formula (CuSO₄·5H₂O), which has no spaces around it.
  it("no ' · ' in code or styles", () => {
    expect(hits([...CODE, ...CSS], /.{0,30} · .{0,30}/g)).toEqual([]);
  });
});

describe("no arrows in buttons or links", () => {
  it("no arrow glyph in a link or button's text", () => {
    expect(hits(CODE, /<(?:a|Link|ButtonLink|Button|button)\b[^>]*>[^<]*[→←↗»➜⟶][^<]*</g)).toEqual([]);
  });
  it("no arrow drawn after a link or card title in CSS", () => {
    expect(hits(CSS, /content:\s*"[→←↗»➜⟶]"/g)).toEqual([]);
  });
  it("no ArrowRight or ChevronRight icon inside a link", () => {
    expect(hits(CODE, /<(?:a|Link|ButtonLink)\b[^>]*>(?:(?!<\/(?:a|Link|ButtonLink)>)[\s\S]){0,400}<(?:ArrowRight|ChevronRight)\b/g)).toEqual([]);
  });
});

describe("one type family", () => {
  it("no second display face", () => {
    expect(hits([...CODE, ...CSS], /Fraunces|Instrument Serif|Playfair|DM Serif/gi)).toEqual([]);
  });
});

describe("the landing page's stylesheet", () => {
  it("has no uppercase eyebrows", () => {
    expect(LANDING).not.toMatch(/text-transform:\s*uppercase/);
  });
  it("holds no raw colour: the desk's tokens colour the public site", () => {
    expect((LANDING + NIGHT).match(/#[0-9a-f]{3,8}\b|rgba?\(/gi) ?? []).toEqual([]);
  });
  it("draws no coloured bar on a left edge", () => {
    expect(LANDING).not.toMatch(/border-left(?:-color)?:/);
  });
  it("has no pulsing dot and no fade-up entrance", () => {
    expect(LANDING).not.toMatch(/@keyframes\s+[\w-]*(?:pulse|fade|rise)/i);
    expect(LANDING).not.toMatch(/fx-rise|fx-pulse/);
  });
  it("blurs only the dock behind it, and the dock turns solid in Lite mode", () => {
    const blurs = [...LANDING.matchAll(/([^{}]+)\{[^{}]*(?<!-webkit-)backdrop-filter:\s*blur/g)].map((m) => m[1].trim());
    expect(blurs).toEqual([".lp-dock"]);
    expect(LANDING).toMatch(/html\.lite \.lp-dock \{[^}]*backdrop-filter: none/);
  });
  it("moves only the lamp's light, once, and only with motion allowed and outside Lite mode", () => {
    const animated = [...LANDING.matchAll(/([^{}]+)\{[^{}]*\banimation:/g)].map((m) => m[1].trim());
    expect(animated.length).toBeGreaterThan(0);
    for (const sel of animated) expect(sel).toMatch(/^html:not\(\.lite\):not\(\.reduce-animations\) \.lp-hero__pool$/);
  });
});
