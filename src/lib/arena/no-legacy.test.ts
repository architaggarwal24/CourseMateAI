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

describe("the arena is React all the way down", () => {
  it("renders every piece of text through React: no innerHTML, no postMessage, no pop-up window, no hand-off through storage", () => {
    expect(arenaCode.length).toBeGreaterThan(8);
    for (const file of arenaCode) {
      const text = readFileSync(file, "utf8");
      expect(text, file).not.toMatch(/innerHTML|outerHTML|insertAdjacentHTML|dangerouslySetInnerHTML|document\.write/);
      expect(text, file).not.toMatch(/postMessage|window\.open|backend_url|localStorage|cmai_active_boss|\/arena\/prefetch/);
    }
  });
});
