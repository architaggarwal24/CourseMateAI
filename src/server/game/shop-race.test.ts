/** @vitest-environment node */
// Security audit run 3: purchase()'s stack-limit refund is paid only when the extra potion really comes back out of
// the bag; coins and potions always balance. One fixed interleaving of two purchases and one use, forced with gates on the shop's own reads
// (inventory / activeBuffs, wrapped per request with AsyncLocalStorage; the real functions still run). Local D1, dummy account.
import { AsyncLocalStorage } from "node:async_hooks";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Gate = { name: string; inv: number; buffs: number };
const als = new AsyncLocalStorage<Gate>();
const waiters = new Map<string, () => void>();
const arrived = new Map<string, () => void>();
const arrivedP = new Map<string, Promise<void>>();
function point(key: string) {
  if (!arrivedP.has(key)) arrivedP.set(key, new Promise<void>((r) => arrived.set(key, r)));
  return arrivedP.get(key)!;
}
async function pause(key: string) {
  point(key);
  arrived.get(key)!();
  await new Promise<void>((r) => waiters.set(key, r));
}
const release = (key: string) => waiters.get(key)!();

vi.mock("../game/store", async (orig) => {
  const real = await orig<typeof import("../game/store")>();
  return {
    ...real,
    async inventory(ctx: any, userId: number) {
      const g = als.getStore();
      if (!g) return real.inventory(ctx, userId);
      g.inv++;
      if (g.inv === 1) { const v = await real.inventory(ctx, userId); await pause(`${g.name}:inv1`); return v; }   // the pre-check, held before paying
      await pause(`${g.name}:inv2`);                                                                                  // the recount, held before reading
      return real.inventory(ctx, userId);
    },
  };
});
vi.mock("../game/progression", async (orig) => {
  const real = await orig<typeof import("../game/progression")>();
  return {
    ...real,
    async activeBuffs(ctx: any, userId: number) {
      const g = als.getStore();
      if (!g) return real.activeBuffs(ctx, userId);
      g.buffs++;
      const v = await real.activeBuffs(ctx, userId);
      if (g.buffs === 2) await pause(`${g.name}:buffs2`);                                                           // the recount read, held before consumeInventory
      return v;
    },
  };
});

import * as purchase from "@/app/api/v1/shop/purchase/route";
import * as useRoute from "@/app/api/v1/items/use/route";
import * as profileRoute from "@/app/api/v1/profile/route";
import { requestContext, setMailerForTests } from "../context";
import { setEnvForTests } from "../env";
import { setSearchForTests } from "../search";
import { type Browser, fakeMailer, json, SETTINGS } from "../test/auth-helpers";
import { localPlatform, type LocalPlatform } from "../test/platform";
import { fakeEmbedder, fakeVectors } from "../test/search-fakes";
import { person } from "../test/flows";
import { recordRewardEvent } from "../game/store";

let p: LocalPlatform;
let mail: ReturnType<typeof fakeMailer>;
beforeEach(async () => {
  p = await localPlatform();
  setEnvForTests(p.env);
  mail = fakeMailer(true);
  setMailerForTests(mail);
  setSearchForTests({ embedder: fakeEmbedder(), vectors: fakeVectors() });
  for (const [k, v] of Object.entries(SETTINGS)) vi.stubEnv(k, v as string);
}, 60_000);
afterEach(async () => {
  setEnvForTests(null); setMailerForTests(null); setSearchForTests(null);
  vi.unstubAllEnvs();
  await p?.dispose();
});

const post = (b: Browser, path: string, body: unknown) => b.request(path, { body });
const state = async (id: number) => ({
  coins: await p.env.DB.prepare("SELECT coins AS n FROM user_progress WHERE user_id = ?").bind(id).first<number>("n"),
  inventory: (await p.env.DB.prepare("SELECT quantity AS n FROM user_inventory WHERE user_id = ? AND item_id = 'potion_health_small'").bind(id).first<number>("n")) ?? 0,
  heal_charges: JSON.parse((await p.env.DB.prepare("SELECT buffs_json AS j FROM user_buffs WHERE user_id = ?").bind(id).first<string>("j")) || "{}")?.heal_1?.count ?? 0,
});

describe("a potion purchase racing a use", () => {
  it("never ends with both the potion and the coins", async () => {
    const b = await person(mail, "free@example.com", "free");
    const id = Number((await json(await profileRoute.GET(b.request("/api/v1/profile")))).progress.user_id);
    const ctx = await requestContext(b.request("/api/v1/profile"));
    await recordRewardEvent(ctx, id, "test", 50_000, 2000, null, "seed");
    for (let i = 0; i < 2; i++) {                                         // two heal charges queued, none in the bag
      expect((await json(await purchase.POST(post(b, "/api/v1/shop/purchase", { item_id: "potion_health_small" })))).ok).toBe(true);
      expect((await useRoute.POST(post(b, "/api/v1/items/use", { item_id: "potion_health_small" }))).status).toBe(200);
    }
    const start = await state(id);
    const A = als.run({ name: "A", inv: 0, buffs: 0 }, () => purchase.POST(post(b, "/api/v1/shop/purchase", { item_id: "potion_health_small" })));
    const B = als.run({ name: "B", inv: 0, buffs: 0 }, () => purchase.POST(post(b, "/api/v1/shop/purchase", { item_id: "potion_health_small" })));
    await point("A:inv1"); await point("B:inv1");                        // both passed nothing yet: each read held = 2
    release("A:inv1"); await point("A:inv2");                            // A paid and added one (bag 1)
    release("B:inv1"); await point("B:inv2");                            // B paid and added one (bag 2)
    release("A:inv2"); await point("A:buffs2");                          // A's recount: 2 + 2 = 4 > 3
    release("B:inv2"); await point("B:buffs2");                          // B's recount: 2 + 2 = 4 > 3
    const used = await useRoute.POST(post(b, "/api/v1/items/use", { item_id: "potion_health_small" }));   // bag 1, charges 3
    release("A:buffs2"); const a = await json(await A);
    release("B:buffs2"); const bb = await json(await B);
    const end = await state(id);
    const events = await p.env.DB.prepare("SELECT kind, coins, idempotency_key FROM reward_events WHERE user_id = ? AND kind IN ('shop_purchase','shop_refund') ORDER BY id").bind(id).all();
    expect(used.status).toBe(200);
    expect([a.ok, bb.ok].filter(Boolean)).toHaveLength(1);              // one purchase stands, one is refunded
    const spent = (start.coins! - end.coins!) / 80;
    const gained = (end.inventory + end.heal_charges) - (start.inventory + start.heal_charges);
    expect(spent).toBe(gained);
    expect(events.results.filter((e) => e.kind === "shop_refund")).toHaveLength(1);
  }, 120_000);
});
