// Real Cloudflare bindings for server tests: wrangler's local platform (workerd + miniflare) with an in-memory D1
// and R2, migrated with the same files `wrangler d1 migrations apply` runs. Each call gets a fresh, empty platform.
// The bindings come from wrangler.test.jsonc (next to this file), not the root wrangler.jsonc, so a remote or
// renamed binding in your own setup can never point a test at real data.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { getPlatformProxy } from "wrangler";

const ROOT = fileURLToPath(new URL("../../..", import.meta.url));
export const MIGRATIONS_DIR = join(ROOT, "migrations");

/** The SQL statements of every migration, in order (drizzle-kit separates them with `--> statement-breakpoint`). */
export function migrationStatements(dir = MIGRATIONS_DIR): string[] {
  return readdirSync(dir)
    .filter((f) => f.endsWith(".sql"))
    .sort()
    .flatMap((f) => readFileSync(join(dir, f), "utf8").split("--> statement-breakpoint"))
    .map((s) => s.trim())
    .filter(Boolean);
}

// One batch (one round trip, all or nothing) instead of a call per statement: about 0.45 s less per platform.
export async function migrate(db: D1Database): Promise<void> {
  await db.batch(migrationStatements().map((statement) => db.prepare(statement)));
}

export interface LocalPlatform {
  env: CloudflareEnv;
  dispose: () => Promise<void>;
}

// One platform per test file (CI audit): starting workerd and migrating takes about 1 s, and the server tests used to
// pay it before every test (362 times a run). The first localPlatform() in a file starts it; each later call empties
// it instead (every table back to what the migrations left, every stored file gone), so each test still starts
// from a fresh, migrated database. src/test/setup-timeouts.ts shuts it down after the file.
type Proxy = Awaited<ReturnType<typeof getPlatformProxy<CloudflareEnv>>>;
let shared: { proxy: Proxy; seed: { table: string; rows: Record<string, unknown>[] }[]; tables: string[] } | null = null;

async function snapshot(db: D1Database) {
  const tables = (await db.prepare(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' AND name NOT LIKE 'd1_%'",
  ).all<{ name: string }>()).results.map((r) => r.name);
  const seed: { table: string; rows: Record<string, unknown>[] }[] = [];
  for (const table of tables) {
    const rows = (await db.prepare(`SELECT * FROM "${table}"`).all<Record<string, unknown>>()).results;
    if (rows.length) seed.push({ table, rows });
  }
  return { tables, seed };
}

async function reset(env: CloudflareEnv) {
  const { tables, seed } = shared!;
  const db = env.DB;
  await db.batch([
    db.prepare("PRAGMA defer_foreign_keys = on"),
    ...tables.map((t) => db.prepare(`DELETE FROM "${t}"`)),
    db.prepare("DELETE FROM sqlite_sequence"),
    ...seed.flatMap(({ table, rows }) => rows.map((row) => {
      const cols = Object.keys(row);
      return db.prepare(`INSERT INTO "${table}" (${cols.map((c) => `"${c}"`).join(", ")}) VALUES (${cols.map(() => "?").join(", ")})`)
        .bind(...cols.map((c) => row[c] ?? null));
    })),
  ]);
  for (let cursor: string | undefined, more = true; more;) {
    const page = await env.FILES.list({ cursor });
    if (page.objects.length) await env.FILES.delete(page.objects.map((o) => o.key));
    more = page.truncated;
    cursor = page.truncated ? page.cursor : undefined;
  }
}

export async function localPlatform(): Promise<LocalPlatform> {
  if (shared) {
    await reset(shared.proxy.env);
    return { env: shared.proxy.env, dispose: async () => {} };
  }
  const proxy = await getPlatformProxy<CloudflareEnv>({
    configPath: join(ROOT, "src", "server", "test", "wrangler.test.jsonc"),
    persist: false,
    remoteBindings: false,
    envFiles: [],
  });
  if (!proxy.env.DB || !proxy.env.FILES) throw new Error("src/server/test/wrangler.test.jsonc must declare the DB and FILES bindings");
  await migrate(proxy.env.DB);
  shared = { proxy, ...(await snapshot(proxy.env.DB)) };
  (globalThis as { __disposeLocalPlatform?: () => Promise<void> }).__disposeLocalPlatform = disposeLocalPlatform;
  return { env: proxy.env, dispose: async () => {} };
}

/** Shuts the file's platform down (src/test/setup-timeouts.ts, after each test file). */
export async function disposeLocalPlatform(): Promise<void> {
  const s = shared;
  shared = null;
  await s?.proxy.dispose();
}
