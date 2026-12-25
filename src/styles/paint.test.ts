// @vitest-environment node
// (1) Component CSS writes no raw hex in a declaration: a fixed colour is a named custom
// property (the --paint-* palette in tokens.css, or a local palette such as the map's --mm-*), so every colour has a
// name and one place to change it. Print styles may use plain black on white; tokens.css and the painted Bestiary book
// are where colours are defined. (2) No inline style whose values are all constants: those belong in a stylesheet.
// Inline styles stay for values that are computed (a width from a percentage, a colour from data).
import { describe, expect, it } from "vitest";
import { sources, withoutCssComments } from "../test/source";

const CSS = sources(/\.css$/).map((f) => ({ file: f.file, css: withoutCssComments(f.text) }));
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

describe("named colours and no constant inline styles", () => {
  it("component CSS uses raw hex only to define a named colour", () => {
    const hits: string[] = [];
    for (const { file, css } of CSS) {
      if (EXEMPT.has(file)) continue;
      for (const decl of withoutPrint(css).split(/[;{}]/)) {
        if (/#[0-9a-f]{3,8}\b/i.test(decl) && !/^\s*--[\w-]+\s*:/.test(decl)) hits.push(`${file}: ${decl.trim().slice(0, 100)}`);
      }
    }
    expect(hits).toEqual([]);
  });

  it("no inline style whose values are all constants", () => {
    const hits: string[] = [];
    for (const { file, text } of sources(/\.tsx$/)) {
      for (const m of text.matchAll(/style=\{\{([^{}]*)\}(?: as [\w.]+)?\}/g)) {
        const body = m[1];
        // a value is constant when every "key: value" pair has a quoted string or a plain number as its value
        const pairs = body.split(",").map((s) => s.trim()).filter(Boolean);
        const constant = pairs.length > 0 && pairs.every((pair) => /^(\[?["'][\w-]+["']\]?|[\w-]+|\["[\w-]+" as string\])\s*:\s*(["'][^"'$`]*["']|-?\d+(\.\d+)?)$/.test(pair));
        if (constant) hits.push(`${file}: style={{${body.trim()}}}`);
      }
    }
    expect(hits).toEqual([]);
  });
});

// Security run 9, tightened in run 10: the drag-and-drop overlay is a full-screen layer at the top of the stack. It
// must never take the pointer, or every click would be swallowed while a file is dragged over the page.
describe("drop overlays never take the pointer", () => {
  it(".drop-overlay", () => {
    const cls = "drop-overlay";
    let root = false;
    for (const { file, css } of CSS) {
      for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
        if (!new RegExp(`\\.${cls}(?![\\w-])|\\.${cls}__`).test(m[1])) continue;
        for (const v of m[2].matchAll(/pointer-events:\s*([^;]+)/g)) expect(v[1].trim(), `${file}: ${m[1].trim()}`).toBe("none");
        if (m[1].split(",").some((sel) => sel.trim() === `.${cls}`) && /pointer-events:\s*none/.test(m[2])) root = true;
      }
    }
    expect(root, `.${cls} sets pointer-events: none`).toBe(true);
  });
});

// Security run 8, pinned in run 10: a card's stretched link covers the card, so it must be the title link only. The
// only ::after overlay on a card's link is a heading's direct child.
describe("stretched card links", () => {
  it("only the title link of a feature or tool card stretches", () => {
    const { css } = CSS.find((f) => f.file === "components/landing/landing.css")!;
    const overlays = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => /feature-hub__card[^{]*a::after/.test(m[1]));
    expect(overlays.map((m) => m[1].trim())).toEqual([".feature-hub__card :is(h2, h3) > a::after"]);
  });
});
