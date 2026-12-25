import { rewardText } from "@/lib/game/reward-text";
import { create } from "zustand";
import { announceAchievements, coinRain } from "@/lib/fx/celebrate";
import { toast } from "@/lib/toast";
import { claimQuest } from "@/lib/game/api";
import { parseApiError, rawApi } from "@/lib/api";
import { useHUDStore } from "@/hooks/useHUD";
import { idempotencyKey } from "@/lib/api/idempotency";
import { sharedRequest } from "@/lib/api/shared";
import { WEAR_SLOTS } from "@/lib/game/gear";

/**
 * The Hero area's one source of truth for what the hero owns, wears and can afford.
 *
 *   coins, level, XP, streak, quests, buffs -> useHUDStore (GET /hud)
 *   items, owned, equipped, previewed item  -> here        (GET /shop)
 *
 * The header, shop, inventory, champion tab and quests all read these stores (the champion itself: useChampion), and every change (buy, equip,
 * unequip, use, claim) goes through the actions below. An action patches the local state straight from what it
 * already knows (so the screen reacts at once), then quietly re-reads the server to confirm. A re-read that
 * started before the latest change is dropped (see useHUDStore._epoch and `shopEpoch` here), so an old answer can
 * never flip the screen back to a state it has already left.
 */

export type ShopItem = Record<string, any> & { id: string; category: string };
export interface ShopState {
  shop_unlocked: boolean;
  level: number;
  owned: string[];
  equipped: Record<string, string>;
  items: ShopItem[];
  category_status?: Record<string, any>;
  [key: string]: any;
}

interface HeroState {
  shop: ShopState | null;
  /** True only until the first answer (later re-reads are silent: no spinner flash). */
  /** The shop didn't load: the screen offers to try again. */
  failed: boolean;
  /** The item being tried on (shop / Champion tab): shown on every champion preview in the area. */
  previewId: string | null;
  /** Ids of quests / items with a request in flight (to disable their buttons). */
  pending: Record<string, true>;
  _shopEpoch: number;

  loadShop: () => Promise<void>;
  /** Re-read /shop and /hud together; calls overlapping an unfinished one are merged into a single extra pass. */
  reconcile: () => Promise<void>;
  setPreview: (id: string | null) => void;

  /** Buy one. `quiet`: no toast (the purchase screen celebrates it instead). */
  purchase: (item: ShopItem, opts?: { quiet?: boolean }) => Promise<boolean>;
  equip: (item: ShopItem) => Promise<boolean>;
  unequip: (slot: string, name?: string) => Promise<boolean>;
  toggleEquip: (item: ShopItem) => Promise<boolean>;
  /** (internal) wear or remove `item`. */
  toggleEquipTo: (item: ShopItem, wearing: boolean) => Promise<boolean>;
  useItem: (item: ShopItem) => Promise<boolean>;
  claim: (questType: string) => Promise<boolean>;
}

const RESULT_FALLBACK = "Not allowed right now";

const hud = () => useHUDStore.getState();

// ── Pure helpers (exported for the screens and the tests) ──────────────────────────────────────────────────────

export const isWearable = (item: { category: string }) => (WEAR_SLOTS as readonly string[]).includes(item.category);

/** What the champion wears while `previewId` is tried on: the equipped set with that item in its slot. */
export function previewEquipped(shop: ShopState | null, previewId: string | null): Record<string, string> {
  const base = shop?.equipped ?? {};
  if (!previewId || !shop) return base;
  const item = shop.items.find((i) => i.id === previewId);
  return item && isWearable(item) ? { ...base, [item.category]: item.id } : base;
}

/** Inventory tab -> which owned items it lists. */
export const INVENTORY_TABS = [
  { id: "equipment", name: "Equipment", match: (i: ShopItem) => ["headgear", "armor", "weapon"].includes(i.category) },
  { id: "pets", name: "Pets", match: (i: ShopItem) => i.category === "pet" },
  { id: "consumables", name: "Consumables", match: (i: ShopItem) => ["potion", "special"].includes(i.category) && !!i.consumable && (i.quantity ?? 0) > 0 },
  { id: "titles", name: "Titles", match: (i: ShopItem) => i.category === "title" },
  { id: "emotes", name: "Emotes", match: (i: ShopItem) => i.category === "emote" },
] as const;

export function ownedItems(shop: ShopState | null): ShopItem[] {
  return (shop?.items ?? []).filter((i) => i.owned);
}

function mapItems(shop: ShopState, fn: (item: ShopItem) => ShopItem): ShopState {
  return { ...shop, items: shop.items.map(fn) };
}

/** The shop after buying `itemId` with `coins` left: the item owned (or one more of it), affordability redone. */
export function afterPurchase(shop: ShopState, itemId: string, coins: number, charged = true): ShopState {
  const owned = shop.owned.includes(itemId) ? shop.owned : [...shop.owned, itemId];
  return {
    ...mapItems(shop, (i) => {
      const bought = i.id === itemId;
      const next: ShopItem = { ...i, can_afford: !!i.can_afford && Number(i.price) <= coins };
      if (!bought) return next;
      return i.consumable
        ? { ...next, owned: true, quantity: (i.quantity ?? 0) + (charged ? 1 : 0) }
        : { ...next, owned: true, can_afford: false };
    }),
    owned,
  };
}

/** The shop after wearing `item` (or taking off whatever is in its slot when `item` is already worn). */
export function afterEquipToggle(shop: ShopState, item: ShopItem, wearing: boolean): ShopState {
  const equipped = { ...shop.equipped };
  if (wearing) equipped[item.category] = item.id;
  else delete equipped[item.category];
  return {
    ...mapItems(shop, (i) => (i.category !== item.category ? i : { ...i, equipped: wearing && i.id === item.id })),
    equipped,
  };
}

/** The shop after using a consumable: one fewer. */
export function afterUse(shop: ShopState, itemId: string): ShopState {
  return mapItems(shop, (i) => (i.id === itemId ? { ...i, quantity: Math.max(0, (i.quantity ?? 0) - 1) } : i));
}

// ── The store ──────────────────────────────────────────────────────────────────────────────────────────────

let reconciling: Promise<void> | null = null;
let reconcileAgain = false;
const shopLoad = sharedRequest();

export const useHeroStore = create<HeroState>((set, get) => {
  /** A change was made locally: older answers still on their way are out of date. */
  const change = (shop: ShopState | null, fields: Parameters<ReturnType<typeof hud>["patch"]>[0] = {}) => {
    set((s) => ({ shop, _shopEpoch: s._shopEpoch + 1 }));
    hud().patch(fields);
  };

  const readShop = async () => {
    const epoch = get()._shopEpoch;
    const { data } = await rawApi.GET<ShopState>("/shop").catch(() => ({ data: undefined }));
    if (get()._shopEpoch !== epoch) return;          // something changed while we waited: this answer is old
    if (data) set({ shop: data, failed: false }); else set({ failed: true });
  };

  const withPending = async <T,>(key: string, run: () => Promise<T>): Promise<T> => {
    set((s) => ({ pending: { ...s.pending, [key]: true } }));
    try { return await run(); }
    finally { set((s) => { const p = { ...s.pending }; delete p[key]; return { pending: p }; }); }
  };

  /** Shared tail of every game action: the answer `{ok, reason}` or a failed request, as a toast. Returns true on success. */
  const settle = (response: Response, data: unknown, error: unknown, onOk: (result: any) => void): boolean => {
    const result: any = data ?? error;
    if (response.ok && result?.ok) { onOk(result); return true; }
    if (response.ok) toast.error(result?.reason || RESULT_FALLBACK);       // the game said no (level, stock, funds ...)
    else toast.apiError(parseApiError(response.status, error));
    return false;
  };

  return {
    shop: null,
    failed: false,
    previewId: null,
    pending: {},
    _shopEpoch: 0,

    // Shares a load already in flight (the user menu and the Hero area both load it when the app opens). A change
    // made meanwhile moves _shopEpoch on, and readShop drops the old answer, so sharing never shows stale coins.
    loadShop: () => shopLoad.ask(readShop),

    reconcile: async () => {
      if (reconciling) { reconcileAgain = true; return reconciling; }
      reconciling = (async () => {
        do {
          reconcileAgain = false;
          await Promise.all([readShop(), hud().refresh()]);
        } while (reconcileAgain);
      })().finally(() => { reconciling = null; });
      return reconciling;
    },

    setPreview: (id) => set({ previewId: id }),

    purchase: async (item, opts) => {
      const { guestMode, coins } = hud();
      if (guestMode) { toast.error("Please login to purchase items"); return false; }
      if (coins < Number(item.price)) { toast.error(`Not enough coins: ${Number(item.price) - coins} more needed`); return false; }
      return withPending(item.id, async () => {
        try {
          const once = idempotencyKey("shop-purchase", { item_id: item.id });
          const { data, error, response } = await rawApi.POST("/shop/purchase", { body: { item_id: item.id }, headers: once.headers });
          if (response.ok) once.done();
          return settle(response, data, error, (result) => {
            if (!opts?.quiet) toast.success(`${item.name} bought`);
            const shop = get().shop;
            if (shop) {
              const charged = !result.already;                         // the server refused to charge twice
              const coins = charged ? Math.max(0, hud().coins - Number(item.price)) : hud().coins;
              change(afterPurchase(shop, item.id, coins, charged), { coins });
            }
            void get().reconcile();
          });
        } catch (e) { toast.apiError(e, { onRetry: () => { void get().purchase(item); } }); return false; }
      });
    },

    equip: async (item) => get().toggleEquipTo(item, true),
    unequip: async (slot, name) => {
      const shop = get().shop;
      const item = shop?.items.find((i) => i.category === slot && i.equipped);
      return get().toggleEquipTo(item ?? { id: "", category: slot, name: name ?? "Item" }, false);
    },
    toggleEquip: async (item) => get().toggleEquipTo(item, !item.equipped),

    // (internal) wear / remove `item`, optimistically; put the old state back if the server refuses.
    toggleEquipTo: async (item: ShopItem, wearing: boolean) => {
      if (hud().guestMode) { toast.error("Please login to equip items"); return false; }
      if (!isWearable(item)) return false;
      const before = get().shop;
      if (before) change(afterEquipToggle(before, item, wearing));
      try {
        const { data, error, response } = wearing
          ? await rawApi.POST("/shop/equip", { body: { item_id: item.id } })
          : await rawApi.POST("/shop/unequip", { body: { slot: item.category } });
        const ok = settle(response, data, error, () => {
          toast.success(wearing ? `${item.name} on` : `${item.name} off`);
        });
        if (!ok && before) change(before);
        void get().reconcile();
        return ok;
      } catch (e) {
        if (before) change(before);
        toast.apiError(e, { onRetry: () => { void get().toggleEquipTo(item, wearing); } });
        void get().reconcile();
        return false;
      }
    },

    useItem: async (item) => {
      if (hud().guestMode) { toast.error("Please login to use items"); return false; }
      return withPending(item.id, async () => {
        try {
          const { data, error, response } = await rawApi.POST("/items/use", { body: { item_id: item.id } });
          return settle(response, data, error, (result) => {
            toast.success(`${item.name} used! ${result.message || "Effect applied."}`);
            const shop = get().shop;
            if (shop) change(afterUse(shop, item.id));
            void get().reconcile();
          });
        } catch (e) { toast.apiError(e, { onRetry: () => { void get().useItem(item); } }); return false; }
      });
    },

    claim: async (questType) => {
      if (hud().guestMode) { toast.error("Please login to claim rewards"); return false; }
      return withPending(`quest:${questType}`, async () => {
        let result: any;
        try { result = await claimQuest(questType); }
        catch (e) { toast.apiError(e, { onRetry: () => { void get().claim(questType); } }); return false; }

        const markClaimed = (gained?: { xp: number; coins: number }) => {
          const h = hud();
          change(get().shop, {
            quests: h.quests.map((q: any) => (q.quest_type === questType ? { ...q, claimed: 1 } : q)),
            ...(gained ? { coins: h.coins + gained.coins, xp: h.xp + gained.xp, xpInto: h.xpInto + gained.xp } : {}),
          });
        };

        if (result?.ok) {
          toast.success("Quest claimed", { description: rewardText(result.xp_gained, result.coins_gained), duration: 3000 });
          coinRain(Number(result.coins_gained) || 0);
          announceAchievements(result.new_achievements);
          markClaimed({ xp: Number(result.xp_gained) || 0, coins: Number(result.coins_gained) || 0 });
          await get().reconcile();
          return true;
        }
        if (result?.already) {                                 // the server already had it: same end state
          markClaimed();
          await get().reconcile();
          return true;
        }
        toast.error(result?.reason || RESULT_FALLBACK);
        return false;
      });
    },
  };
});
