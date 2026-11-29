// @vitest-environment node
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

// Numbers and dates are written the same way on every machine (Stage 11 hand-over: an admin test read "1,01,400" on an
// en-IN Windows machine and "101,400" in CI). A bare toLocaleString() follows the machine's region, so the same screen
// differs between computers, and a server-rendered page can disagree with the browser that hydrates it. Every call
// names its locale.
const SRC = join(__dirname, "..");
function files(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) files(p, out);
    else if (/\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name)) out.push(p);
  }
  return out;
}

describe("locale", () => {
  it("every toLocaleString, toLocaleDateString and toLocaleTimeString names its locale", () => {
    const hits: string[] = [];
    for (const p of files(SRC)) {
      const text = readFileSync(p, "utf8");
      for (const m of text.matchAll(/\.toLocale(?:Date|Time)?String\(\s*(?:\)|undefined\b)/g)) hits.push(`${relative(SRC, p)}: ${m[0]}`);
    }
    expect(hits).toEqual([]);
  });
});
