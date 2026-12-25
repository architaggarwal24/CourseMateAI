// @vitest-environment node
// The client names its routes as text, so nothing but this notices a path or a method the server doesn't have.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ROOT, sources } from "@/test/source";

const ROUTES = join(ROOT, "src/app/api/v1");
const VALUE = "\u0000";                                              // a value in the path: at`/documents/${id}`

/** The route file that answers a path, a value matching only a dynamic folder. */
function routeFile(path: string): string | null {
  let dir = ROUTES;
  for (const part of path.split("/").filter(Boolean)) {
    const folders = readdirSync(dir), dynamic = folders.find((f) => f.startsWith("["));
    const next = part === VALUE ? dynamic : folders.includes(part) ? part : dynamic;
    if (!next) return null;
    dir = join(dir, next);
  }
  return existsSync(join(dir, "route.ts")) ? join(dir, "route.ts") : null;
}

const calls = sources(/\.tsx?$/).flatMap(({ file, text }) =>
  [...text.matchAll(/\b(?:api|rawApi)\.(GET|POST|PUT|DELETE)(?:<[^\n]*?>)?\(\s*(?:"([^"]+)"|at`([^`]+)`)/g)]
    .map((m) => ({ file, method: m[1], path: (m[2] ?? m[3]).replace(/\$\{[^}]*\}/g, VALUE) })));

describe("the API paths the client asks for", () => {
  it("finds the calls", () => { expect(calls.length).toBeGreaterThan(90); });

  it("have a route that answers the method", () => {
    const missing = calls.filter(({ method, path }) => {
      const file = routeFile(path);
      return !file || !new RegExp(`export (?:const|async function|function) ${method}\\b`).test(readFileSync(file, "utf8"));
    });
    expect(missing).toEqual([]);
  });
});
