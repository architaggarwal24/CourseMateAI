/** @vitest-environment node */
import { getTableColumns, getTableName, is } from "drizzle-orm";
import { getTableConfig, SQLiteTable } from "drizzle-orm/sqlite-core";
import { expect, it } from "vitest";
import * as schema from "../db/schema";
import { EXPORTED, LEFT_OUT } from "./export";

it("every table that keeps something about an account is in the copy of your data, or left out for a reason", () => {
  const tables = (Object.entries(schema) as [string, unknown][]).filter((e): e is [string, SQLiteTable] => is(e[1], SQLiteTable));
  const personal = new Set<string>(tables.filter(([name, t]) => name === "user" || "userId" in getTableColumns(t)).map(([, t]) => getTableName(t)));
  // and what hangs under one of them
  for (const [, t] of tables) if (getTableConfig(t).foreignKeys.some((f) => personal.has(getTableName(f.reference().foreignTable)))) personal.add(getTableName(t));
  const handled = new Set<string>(EXPORTED.map((t) => getTableName(t)));
  const forgotten = tables.filter(([name, t]) => personal.has(getTableName(t)) && !handled.has(getTableName(t)) && !(name in LEFT_OUT)).map(([name]) => name);
  expect(forgotten).toEqual([]);
});
