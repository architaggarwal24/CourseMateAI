// @vitest-environment node
// scripts/dedupe-chunks.mjs: Turbopack writes some server chunks twice, byte for byte; the Worker should carry one.
import { createRequire } from "node:module";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { dedupeChunks } from "../../scripts/dedupe-chunks.mjs";

let dir = "";
afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ""; });
const BIG = `module.exports=[101,(e,t,r)=>{t.exports="${"x".repeat(300)}"},202,e=>{e.v(7)}]`;

function chunks(files: Record<string, string>) {
  dir = mkdtempSync(join(tmpdir(), "chunks-"));
  for (const [name, text] of Object.entries(files)) { const p = join(dir, name); mkdirSync(join(p, ".."), { recursive: true }); writeFileSync(p, text); }
  return (name: string) => readFileSync(join(dir, name), "utf8");
}

describe("server chunks written twice", () => {
  it("every copy hands back the first one's modules; anything that differs is left alone", () => {
    const read = chunks({
      "a.js": `${BIG}\n//# sourceMappingURL=a.js.map`,
      "b.js": `${BIG}\n//# sourceMappingURL=b.js.map`,                    // the same but for its map's name
      "ssr/c.js": `${BIG}\n//# sourceMappingURL=c.js.map`,
      "other.js": `module.exports=[303,e=>{e.v(8)}]\n//# sourceMappingURL=other.js.map`,
      "[turbopack]_runtime.js": "const loaded = new Set();\nmodule.exports = (name) => loaded.add(name);\n",
      "twin-runtime.js": "const loaded = new Set();\nmodule.exports = (name) => loaded.add(name);\n",
    });
    const before = { other: read("other.js"), runtime: read("[turbopack]_runtime.js") };
    expect(dedupeChunks(dir)).toMatchObject({ copies: 2, groups: 1 });

    expect(read("a.js")).toContain("module.exports=[101");
    expect(read("b.js")).toBe('module.exports=require("./a.js");\n');
    expect(read("ssr/c.js")).toBe('module.exports=require("../a.js");\n');
    const load = createRequire(join(dir, "x.js"));
    expect(load("./b.js")).toBe(load("./a.js"));                           // the very same modules
    expect(load("./ssr/c.js")[0]).toBe(101);
    expect(read("other.js")).toBe(before.other);
    expect(read("[turbopack]_runtime.js")).toBe(before.runtime);           // code that runs when loaded is never shared
    expect(read("twin-runtime.js")).toBe(before.runtime);
  });

  it("a second run changes nothing, and a build with nothing written twice is left as it was", () => {
    const read = chunks({ "a.js": BIG, "b.js": BIG });
    expect(dedupeChunks(dir).copies).toBe(1);
    const after = read("b.js");
    expect(dedupeChunks(dir)).toMatchObject({ copies: 0, groups: 0 });
    expect(read("b.js")).toBe(after);
    expect(read("a.js")).toBe(BIG);
  });
});
