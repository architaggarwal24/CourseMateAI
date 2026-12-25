// The admin's AI settings, one row per key in app_settings.
import { eq } from "drizzle-orm";
import type { Db } from "../db";
import { appSettings } from "../db/schema";
import { stamp } from "../time";

export async function saveSetting(db: Db, key: string, value: string): Promise<void> {
  const updatedAt = stamp();
  await db.insert(appSettings).values({ key, value, updatedAt }).onConflictDoUpdate({ target: appSettings.key, set: { value, updatedAt } });
}

export async function clearSetting(db: Db, key: string): Promise<void> {
  await db.delete(appSettings).where(eq(appSettings.key, key));
}
