// @vitest-environment node
// Rules for every screen that no type can state and a browser only shows on one screen at a time.
import { describe, expect, it } from "vitest";
import { offenders, sources } from "./source";

const TS = sources(/\.tsx?$/), TSX = TS.filter((f) => f.file.endsWith(".tsx"));

/** The text of every `catch ... { ... }` block (brace-matched). */
function catchBlocks(text: string): string[] {
  const blocks: string[] = [];
  const re = /\bcatch\b\s*(\([^)]*\))?\s*\{/g;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    let depth = 1, i = re.lastIndex;
    while (i < text.length && depth > 0) { if (text[i] === "{") depth++; else if (text[i] === "}") depth--; i++; }
    blocks.push(text.slice(re.lastIndex, i - 1));
  }
  return blocks;
}

describe("what a student reads", () => {
  it("a failure is told in the app's words (toast.apiError, <ErrorState>), never as the raw message of an error", () => {
    expect(TS.filter((f) => catchBlocks(f.text).some((b) => /toast\.error\(/.test(b))).map((f) => f.file)).toEqual([]);
    expect(offenders(TS, /toast\.error\([^)]*\b(e|err|error)\??\.message/)).toEqual([]);
  });

  // A bare toLocaleString() follows the machine's region: 101,400 on one computer is 1,01,400 on another, and a
  // server-rendered page can disagree with the browser that hydrates it.
  it("numbers and dates name their locale", () => {
    expect(offenders(TS, /\.toLocale(?:Date|Time)?String\(\s*(?:\)|undefined\b)/)).toEqual([]);
  });

  // Questions, answers and boss names are written by a model from the student's own PDF.
  it("the arena never writes text as HTML", () => {
    const arena = [...sources(/\.tsx?$/, "components/arena"), ...sources(/\.tsx?$/, "lib/arena")];
    expect(arena.length).toBeGreaterThan(8);
    expect(offenders(arena, /innerHTML|outerHTML|insertAdjacentHTML|dangerouslySetInnerHTML|document\.write/)).toEqual([]);
  });
});

describe("one kit", () => {
  it("icons come from components/ui/icons.tsx, never from a pack", () => {
    expect(offenders(TS, /from\s+["'](lucide-react|@heroicons\/react[^"']*)["']/)).toEqual(["components/ui/icons.tsx"]);
  });
  // (Hero's own bars are segmented, like an HP bar.)
  it("every Study progress bar is the kit's Meter", () => {
    const study = TSX.filter((f) => !/^components\/(arena|play|champion)\/|^components\/shell\/HeroSidebar/.test(f.file));
    expect(offenders(study, /role=["']progressbar["']/)).toEqual(["components/ui/Meter.tsx"]);
  });
  it("colours come from the tokens: no Tailwind palette colour", () => {
    expect(offenders(TSX, /\b(?:bg|text|border|from|to|shadow|ring|fill|stroke)-(?:slate|gray|zinc|blue|cyan|purple|violet|yellow|orange|green|red)-\d{2,3}\b/)).toEqual([]);
  });
  it("the pixel type belongs to the Hero world: no Study screen uses it", () => {
    const hero = /^components\/(arena|play|champion|bestiary|fx)\/|^components\/shell\/HeroSidebar|^components\/ui\/ThemeScope/;
    expect(offenders(TSX.filter((f) => !hero.test(f.file)), /pixel-font|--font-pixel|fonts\/pixel/)).toEqual([]);
  });
  it("nothing removes the focus ring, apart from elements only a script focuses", () => {
    const lines = [...TS, ...sources(/\.css$/)].flatMap((f) => f.text.split("\n").map((line) => ({ file: f.file, text: line })));
    const removed = lines.filter(({ text }) => /outline-none|outline:\s*["']?none|outline:\s*0\b/.test(text) && !/tabIndex=\{-1\}|focus:ring|^\s*(\/\/|\/?\*)/.test(text));
    expect(removed).toEqual([]);
  });
});
