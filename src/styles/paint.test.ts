// @vitest-environment node
// Stage 10 clean-up guards. (1) Component CSS writes no raw hex in a declaration: a fixed colour is a named custom
// property (the --paint-* palette in tokens.css, or a local palette such as the map's --mm-*), so every colour has a
// name and one place to change it. Print styles may use plain black on white; tokens.css and the painted Bestiary book
// are where colours are defined. (2) No inline style whose values are all constants: those belong in a stylesheet.
// Inline styles stay for values that are computed (a width from a percentage, a colour from data).
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const SRC = join(__dirname, "..");
function files(dir: string, ext: RegExp, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) files(p, ext, out);
    else if (ext.test(name) && !/\.test\.tsx?$/.test(name)) out.push(p);
  }
  return out;
}
const slash = (p: string) => relative(SRC, p).replace(/\\/g, "/");
const EXEMPT = new Set(["styles/tokens.css", "components/bestiary/book.css"]);

function withoutPrint(css: string): string {
  for (;;) {
    const m = /@media print\s*\{/.exec(css);
    if (!m) return css;
    let depth = 0, j = m.index + m[0].length - 1;
    for (; j < css.length; j++) { if (css[j] === "{") depth++; else if (css[j] === "}" && --depth === 0) break; }
    css = css.slice(0, m.index) + css.slice(j + 1);
  }
}

describe("Stage 10: named colours and no constant inline styles", () => {
  it("component CSS uses raw hex only to define a named colour", () => {
    const hits: string[] = [];
    for (const p of files(SRC, /\.css$/)) {
      if (EXEMPT.has(slash(p))) continue;
      const css = withoutPrint(readFileSync(p, "utf8").replace(/\/\*[\s\S]*?\*\//g, ""));
      for (const decl of css.split(/[;{}]/)) {
        if (/#[0-9a-f]{3,8}\b/i.test(decl) && !/^\s*--[\w-]+\s*:/.test(decl)) hits.push(`${slash(p)}: ${decl.trim().slice(0, 100)}`);
      }
    }
    expect(hits).toEqual([]);
  });

  it("no inline style whose values are all constants", () => {
    const hits: string[] = [];
    for (const p of files(SRC, /\.tsx$/)) {
      const text = readFileSync(p, "utf8");
      for (const m of text.matchAll(/style=\{\{([^{}]*)\}(?: as [\w.]+)?\}/g)) {
        const body = m[1];
        // a value is constant when every "key: value" pair has a quoted string or a plain number as its value
        const pairs = body.split(",").map((s) => s.trim()).filter(Boolean);
        const constant = pairs.length > 0 && pairs.every((pair) => /^(\[?["'][\w-]+["']\]?|[\w-]+|\["[\w-]+" as string\])\s*:\s*(["'][^"'$`]*["']|-?\d+(\.\d+)?)$/.test(pair));
        if (constant) hits.push(`${slash(p)}: style={{${body.trim()}}}`);
      }
    }
    expect(hits).toEqual([]);
  });
});

// Security run 9: both drag-and-drop overlays are full-screen layers at the top of the stack. They must never take the
// pointer, or every click would be swallowed while a file is dragged over the page.
describe("drop overlays never take the pointer", () => {
  it.each([["components/pdf/file-uploader.css", "drop-anywhere"], ["components/shell/drop-overlay.css", "drop-overlay"]])("%s", (file, cls) => {
    const css = readFileSync(join(SRC, file), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => m[1].includes(`.${cls}`));
    const root = rules.find((m) => new RegExp(`(^|,)\\s*\\.${cls}\\s*$`).test(m[1].trim()));
    expect(root?.[2], `.${cls} rule`).toMatch(/pointer-events:\s*none/);
    for (const m of rules) expect(m[2], m[1].trim()).not.toMatch(/pointer-events:\s*(auto|all|visible)/);
  });
});
