// The source as text, for the rules a type or a browser can't check (a colour outside the tokens, a hidden import).
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";

const SRC = join(__dirname, "..");
export const ROOT = join(SRC, "..");
export const read = (file: string): string => readFileSync(join(SRC, file), "utf8");
export const withoutCssComments = (css: string): string => css.replace(/\/\*[\s\S]*?\*\//g, "");

export interface Source { file: string; text: string }

/** Every source file under src/`under` with this extension, tests aside. `file` is relative to src/, with forward slashes. */
export function sources(ext: RegExp, under = ""): Source[] {
  return readdirSync(join(SRC, under), { withFileTypes: true }).flatMap((e) => {
    const file = under ? `${under}/${e.name}` : e.name;
    if (e.isDirectory()) return file === "test" ? [] : sources(ext, file);
    return ext.test(e.name) && !/\.test\.tsx?$/.test(e.name) ? [{ file, text: read(file) }] : [];
  });
}

/** The names of the files a rule catches. */
export const offenders = (list: Source[], rule: RegExp): string[] => list.filter((f) => rule.test(f.text)).map((f) => f.file);

/** The file an import names, resolved as tsconfig does (`@/` is src/), relative to src/; null for a package. */
export function resolveImport(from: string, spec: string): string | null {
  const base = spec.startsWith("@/") ? join(SRC, spec.slice(2)) : spec.startsWith(".") ? resolve(SRC, dirname(from), spec) : null;
  const found = base && [base, `${base}.ts`, `${base}.tsx`, join(base, "index.ts"), join(base, "index.tsx")].find((p) => existsSync(p) && statSync(p).isFile());
  return found ? relative(SRC, found).split(sep).join("/") : null;
}

/** What a file's imports name, as written. Type-only imports are erased, so they never count; `lazy` adds import(). */
export function imports(text: string, { lazy = false } = {}): string[] {
  const out: string[] = [];
  for (const [, what, spec] of text.matchAll(/^\s*(?:import|export)\s+(?!type\b)([^;]*?)\s+from\s+["']([^"']+)["']/gm)) {   // [^;] crosses lines
    const names = what.trim().match(/^\{([^}]*)\}$/)?.[1].split(",").map((s) => s.trim()).filter(Boolean);
    if (!names || names.some((n) => !n.startsWith("type "))) out.push(spec);
  }
  for (const [, spec] of text.matchAll(/^\s*import\s+["']([^"']+)["']/gm)) out.push(spec);
  if (lazy) for (const [, spec] of text.matchAll(/import\(\s*["']([^"']+)["']\s*\)/g)) out.push(spec);
  return out;
}

/** Everything these files pull in, each with the chain that reached it. A package is "pkg:" and its name. */
export function reached(entries: string[], options?: { lazy?: boolean }): Map<string, string[]> {
  const seen = new Map<string, string[]>();
  const visit = (file: string, chain: string[]) => {
    if (seen.has(file)) return;
    const here = [...chain, file];
    seen.set(file, here);
    if (!/\.tsx?$/.test(file)) return;
    for (const spec of imports(read(file), options)) {
      const next = resolveImport(file, spec);
      if (next) visit(next, here);
      else if (!seen.has(`pkg:${spec}`)) seen.set(`pkg:${spec}`, [...here, spec]);
    }
  };
  for (const e of entries) visit(e, []);
  return seen;
}
