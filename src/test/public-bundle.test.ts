// @vitest-environment node
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative as relativePath, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = fileURLToPath(new URL("../..", import.meta.url));
/** A path from the repository root with forward slashes on every system (Windows returns backslashes). */
const relative = (from: string, to: string) => relativePath(from, to).split(sep).join("/");
const src = join(root, "src");

/** Resolve an import the way the app's tsconfig does (`@/` is src/); packages resolve to null. */
function resolveImport(from: string, spec: string): string | null {
  let base: string;
  if (spec.startsWith("@/")) base = join(src, spec.slice(2));
  else if (spec.startsWith(".")) base = resolve(dirname(from), spec);
  else return null;
  for (const ext of ["", ".tsx", ".ts", "/index.tsx", "/index.ts"]) {
    const p = base + ext;
    if (existsSync(p) && statSync(p).isFile()) return p;
  }
  return null;
}

const IMPORT = /(?:import|export)[^"']*?from\s*["']([^"']+)["']|import\(\s*["']([^"']+)["']\s*\)/g;

/** Every module a file pulls in, static or lazy, with the chain that reached it (for a readable failure). */
function graph(entries: string[]): Map<string, string[]> {
  const reached = new Map<string, string[]>();
  const walk = (file: string, chain: string[]) => {
    if (reached.has(file) || file.endsWith(".css")) return;
    const here = [...chain, relative(root, file)];
    reached.set(file, here);
    for (const m of readFileSync(file, "utf8").matchAll(IMPORT)) {
      const spec = m[1] ?? m[2];
      reached.set(`pkg:${spec}`, reached.get(`pkg:${spec}`) ?? [...here, spec]);
      const next = resolveImport(file, spec);
      if (next) walk(next, here);
    }
  };
  for (const e of entries) walk(join(root, e), []);
  return reached;
}

/** Page and layout files of the public site: everything under src/app outside the signed-in app and login. */
function publicEntries(): string[] {
  const out: string[] = [];
  const visit = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const p = join(dir, name);
      if (statSync(p).isDirectory()) {
        if (name === "(app)" || name === "login" || name === "api") continue;
        visit(p);
      } else if (/^(page|layout|not-found|error|template)\.tsx$/.test(name)) out.push(relative(root, p));
    }
  };
  visit(join(src, "app"));
  return out;
}

// Public pages (the landing, features, tools, legal, CBSE chapters) are where a first visit on a slow phone lands. The
// root layout once wrapped every page in the app's providers, so each of them downloaded the animation library, the
// sign-in state (and asked the server who you are, getting a 401) and the toast host, none of which they use.
describe("public pages stay light", () => {
  const entries = publicEntries();
  const reached = graph(entries);
  const chainTo = (test: (key: string) => boolean) =>
    [...reached.entries()].filter(([k]) => test(k)).map(([, chain]) => chain.join(" <- "));

  it("finds the public pages", () => {
    expect(entries).toEqual(expect.arrayContaining(["src/app/layout.tsx", "src/app/page.tsx", "src/app/tools/page.tsx"]));
  });

  it("never load the animation library", () => {
    expect(chainTo((k) => k === "pkg:motion/react" || k.startsWith("pkg:motion"))).toEqual([]);
  });

  it("never load the sign-in state or the toast host", () => {
    expect(chainTo((k) => /contexts[\\/]AuthContext\.tsx$/.test(k) || /components[\\/]ui[\\/]Toast\.tsx$/.test(k))).toEqual([]);
  });

  it("the signed-in app and the login page bring their own providers", () => {
    for (const layout of ["src/app/(app)/layout.tsx", "src/app/login/layout.tsx"]) {
      expect(readFileSync(join(root, layout), "utf8"), layout).toMatch(/<Providers>/);
    }
  });
});
