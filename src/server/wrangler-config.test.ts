/** @vitest-environment node */
// wrangler.jsonc names the bindings the code reads (env.DB, env.FILES). `wrangler d1 create` and
// `wrangler r2 bucket create` offer to add entries of their own with other names: those are never used.
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { unstable_readConfig } from "wrangler";

const CONFIG = fileURLToPath(new URL("../../wrangler.jsonc", import.meta.url));

type D1Entry = { binding: string; database_id?: string; migrations_dir?: string };
type R2Entry = { binding: string; bucket_name?: string };

describe("wrangler.jsonc", () => {
  const raw = unstable_readConfig({ config: CONFIG }) as unknown as {
    name?: string; d1_databases?: D1Entry[]; r2_buckets?: R2Entry[]; services?: { binding: string; service: string }[];
  };
  const config = { d1_databases: raw.d1_databases ?? [], r2_buckets: raw.r2_buckets ?? [] };

  it("has the D1 database as DB, with its migrations folder", () => {
    const db = config.d1_databases.find((d) => d.binding === "DB");
    expect(db, 'wrangler.jsonc needs a D1 binding named "DB" (the code reads env.DB)').toBeTruthy();
    expect(db!.migrations_dir).toBe("migrations");
  });

  it("has the file bucket as FILES", () => {
    expect(config.r2_buckets.find((b) => b.binding === "FILES"), 'wrangler.jsonc needs an R2 binding named "FILES"').toBeTruthy();
  });

  it("has no second binding to the same database or bucket", () => {
    const ids = config.d1_databases.map((d) => d.database_id);
    const buckets = config.r2_buckets.map((b) => b.bucket_name);
    expect(new Set(ids).size, "two D1 bindings point at one database: keep only DB").toBe(ids.length);
    expect(new Set(buckets).size, "two R2 bindings point at one bucket: keep only FILES").toBe(buckets.length);
  });

  it("WORKER_SELF_REFERENCE points at this Worker's own name (rename both together)", () => {
    const self = (raw.services ?? []).find((x) => x.binding === "WORKER_SELF_REFERENCE");
    expect(self?.service, `"services" WORKER_SELF_REFERENCE must name "${raw.name}"`).toBe(raw.name);
  });

  it("staging has its own Worker, database, bucket and index, never production's (security testing runs there)", () => {
    const st = unstable_readConfig({ config: CONFIG, env: "staging" }) as unknown as {
      name?: string; d1_databases?: D1Entry[] & { database_name?: string }[]; r2_buckets?: R2Entry[];
      vectorize?: { binding: string; index_name: string }[]; services?: { binding: string; service: string }[];
    };
    const prodVec = (raw as unknown as { vectorize?: { index_name: string }[] }).vectorize ?? [];
    expect(st.name).toBe("coursemateai-staging");
    expect(st.services?.find((x) => x.binding === "WORKER_SELF_REFERENCE")?.service).toBe(st.name);
    expect(st.d1_databases?.find((d) => d.binding === "DB")?.database_id).not.toBe(config.d1_databases[0].database_id);
    expect(st.r2_buckets?.find((b) => b.binding === "FILES")?.bucket_name).not.toBe(config.r2_buckets[0].bucket_name);
    expect(st.vectorize?.find((v) => v.binding === "VECTORS")?.index_name).not.toBe(prodVec[0]?.index_name);
  });

  // Workers Issues (docs/alerts.md): errors are grouped so an automation can send them on
  it("turns on Workers Issues with observability", () => {
    const obs = (raw as unknown as { observability?: { enabled?: boolean; issues?: { enabled?: boolean } } }).observability;
    expect(obs?.enabled).toBe(true);
    expect(obs?.issues?.enabled).toBe(true);
  });

  // The runbooks once named the database "coursemateai", which no command finds: every `wrangler d1 <command> <name>`
  // in the docs must name a database in this file (or the restore drill's throwaway copy).
  it("the docs' wrangler d1 commands name a database this file has", () => {
    const docs = fileURLToPath(new URL("../../docs/", import.meta.url));
    const names = new Set(config.d1_databases.map((d) => (d as { database_name?: string }).database_name));
    names.add("DB");
    const bad: string[] = [];
    for (const f of readdirSync(docs).filter((n) => n.endsWith(".md"))) {
      const text = readFileSync(docs + f, "utf8");
      for (const m of text.matchAll(/wrangler d1 (?:execute|export|time-travel (?:info|restore)|migrations apply) ([\w-]+)/g)) {
        if (!names.has(m[1]) && !m[1].endsWith("-restore-test") && !m[1].endsWith("-staging")) bad.push(`${f}: ${m[0]}`);
      }
    }
    expect(bad).toEqual([]);
  });
});
