/** @vitest-environment node */
// No import cycles in the source. In a cycle, whichever file the bundler happens to load first sees the others
// half-built: `export const A = B` at the top of a file then throws "Cannot access 'B' before initialization".
// Vitest loads files in another order than Next's dev server, so the tests can pass while every API route 500s
// (it happened: documents -> trash -> courses -> documents). Type-only imports are erased, so they don't count.
import { describe, expect, it } from "vitest";
import { imports, resolveImport, sources } from "@/test/source";

function cycles(): string[] {
  const graph = new Map(sources(/\.tsx?$/).map((f) => [f.file, imports(f.text).map((spec) => resolveImport(f.file, spec))]));
  const found: string[] = [], seen = new Set<string>(), stack: string[] = [];
  const visit = (n: string) => {
    seen.add(n); stack.push(n);
    for (const d of graph.get(n) ?? []) {
      if (!d || !graph.has(d)) continue;
      if (stack.includes(d)) found.push(stack.slice(stack.indexOf(d)).join(" -> "));
      else if (!seen.has(d)) visit(d);
    }
    stack.pop();
  };
  for (const f of graph.keys()) if (!seen.has(f)) visit(f);
  return found;
}

describe("imports", () => {
  it("type-only imports don't count, value imports do", () => {
    expect(imports(`import type { A } from "./courses";\nimport { type B } from "./courses";`)).toEqual([]);
    expect(imports(`import {\n  C, type D\n} from "./courses";\nimport "./x.css";`)).toEqual(["./courses", "./x.css"]);
    expect(resolveImport("server/study/trash.ts", "./courses")).toBe("server/study/courses.ts");
  });

  // A lazy import() is not a load-time edge, so a loader may import its component lazily while the component imports
  // shared keys from a third file.
  it("have no cycles", () => {
    expect(cycles()).toEqual([]);
  });
});
