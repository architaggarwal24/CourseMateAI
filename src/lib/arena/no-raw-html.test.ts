// @vitest-environment node
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const SRC = join(__dirname, "../..");

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return sources(full);
    return /\.(tsx?|css)$/.test(name) && !/\.test\./.test(name) ? [full] : [];
  });
}
const arenaCode = [
  ...sources(join(SRC, "components/arena")), ...sources(join(SRC, "lib/arena")), join(SRC, "hooks/useArenaBattle.ts"),
];

// Questions, answers and boss names are written by a model from the student's own PDF: none of it may reach the page
// as HTML.
describe("the arena never writes raw HTML", () => {
  it("renders every piece of text through React: no innerHTML, no document.write", () => {
    expect(arenaCode.length).toBeGreaterThan(8);
    for (const file of arenaCode) {
      const text = readFileSync(file, "utf8");
      expect(text, file).not.toMatch(/innerHTML|outerHTML|insertAdjacentHTML|dangerouslySetInnerHTML|document\.write/);
    }
  });
});
