// Study bonuses from what the hero wears (shared by the server, which applies them, and the Hero pages, which show
// them). Only the best item for each stat counts: a +30% XP title and a +10% XP crown give +30% XP, not +40%. That
// keeps bonuses meaningful (five stacked items would reach +97% XP) and makes "which item gives what" easy to read.

const percent = (v: number) => `+${Math.round(v * 100)}%`;
const STATS = [
  { key: "xp_pct", label: "XP", fmt: percent },
  { key: "coin_pct", label: "Coins", fmt: percent },
  { key: "combo_xp_pct", label: "Combo XP", fmt: percent },
  /** Hints a fight brings: each takes one wrong answer away. */
  { key: "arena_hints", label: "Arena hints", fmt: (v: number) => `${v} a fight` },
  /** A pet gives a streak freeze every so many days: the shortest wait is the best. */
  { key: "streak_freeze_days", label: "Streak freeze", fmt: (v: number) => `every ${v} days`, least: true },
] as const satisfies readonly { key: string; label: string; fmt: (v: number) => string; least?: boolean }[];

type StatKey = (typeof STATS)[number]["key"];
export type BonusValues = Partial<Record<StatKey, number>>;
export interface BonusItem { id: string; name?: string; bonus?: BonusValues | null }
interface BonusStat { key: StatKey; label: string; value: string; amount: number; from: string; others: { name: string; value: string }[] }

export function studyBonuses(items: BonusItem[]) {
  const totals = Object.fromEntries(STATS.map((s) => [s.key, 0])) as Record<StatKey, number>;
  const best: Partial<Record<StatKey, string>> = {};
  const stats: BonusStat[] = [];
  for (const s of STATS) {
    const of = (i: BonusItem) => i.bonus?.[s.key] ?? 0;
    const having = items.filter((i) => of(i) > 0);
    if (!having.length) continue;
    const top = having.reduce((a, b) => (("least" in s ? of(b) < of(a) : of(b) > of(a)) ? b : a));
    totals[s.key] = of(top);
    best[s.key] = top.id;
    stats.push({ key: s.key, label: s.label, value: s.fmt(of(top)), amount: of(top), from: top.name ?? top.id,
      others: having.filter((i) => i !== top).map((i) => ({ name: i.name ?? i.id, value: s.fmt(of(i)) })) });
  }
  return { totals, best, stats };
}
