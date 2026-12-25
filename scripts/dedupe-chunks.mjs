// Runs after `next build` (npm run build), before the Worker is bundled.
//
// Turbopack writes some server chunks twice, byte for byte, under two names: one for each group of routes that share
// them (the auth and database code, for one, for the 132 API routes and again for six others). OpenNext bundles every
// chunk into the Worker, so each copy counted against the free plan's 3 MiB limit: about 450 KB of it, gzipped.
//
// A chunk is a list of module factories (`module.exports=[id, factory, ...]`) that the runtime installs by id, and
// loading the same list twice changes nothing. So every copy is rewritten to hand back the first one's list, and the
// bundler keeps one. Only files that are such a list are touched: never code that runs when it is loaded.
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const MAP_COMMENT = /\n\/\/# sourceMappingURL=\S*\s*$/;

function files(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? files(join(dir, e.name)) : e.name.endsWith(".js") ? [join(dir, e.name)] : []);
}

/** Rewrites each repeated chunk under `dir` to re-export the first copy. Returns how many it rewrote and what that saved. */
export function dedupeChunks(dir) {
  if (!existsSync(dir)) return { copies: 0, groups: 0, bytes: 0 };
  const first = new Map();
  let copies = 0, bytes = 0;
  const groups = new Set();
  for (const file of files(dir).sort()) {
    const body = readFileSync(file, "utf8").replace(MAP_COMMENT, "");
    if (!body.startsWith("module.exports=[")) continue;
    const key = createHash("sha256").update(body).digest("hex");
    const original = first.get(key);
    if (!original) { first.set(key, file); continue; }
    let to = relative(dirname(file), original).split(sep).join("/");
    if (!to.startsWith(".")) to = `./${to}`;
    writeFileSync(file, `module.exports=require(${JSON.stringify(to)});\n`);
    copies += 1; bytes += body.length; groups.add(key);
  }
  return { copies, groups: groups.size, bytes };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const root = join(dirname(fileURLToPath(import.meta.url)), "..");
  // the build `next start` serves, and the standalone copy of it that OpenNext bundles into the Worker
  dedupeChunks(join(root, ".next/server/chunks"));
  const { copies, groups, bytes } = dedupeChunks(join(root, ".next/standalone/.next/server/chunks"));
  console.log(copies ? `chunks: ${copies} repeated copies of ${groups} server chunks now share the first (${Math.round(bytes / 1024)} KB less to bundle)` : "chunks: no server chunk is written twice");
}
