// What a hero's build may hold. The server refuses anything else (server/game/build.ts); the Hero pages offer only this.

export const MAX_PERKS = 3, MAX_WEAKNESSES = 2;
/** The bottom skill of a branch needs this many points above it. */
const LAST_TIER = 6, POINTS_FOR_LAST = 5;

export interface SkillNode { id: string; branch: string; tier: number; name: string; ranks: number }
export type SkillPoints = Record<string, number | undefined>;

/** Why these skill points can't be spent like this, or null. A branch opens from the top down. */
export function treeProblem(nodes: SkillNode[], tree: SkillPoints, points: number): string | null {
  let total = 0;
  for (const [id, r] of Object.entries(tree)) {
    const n = nodes.find((x) => x.id === id);
    if (!n) return `There is no skill called ${id}.`;
    if (!Number.isInteger(r) || r! < 0 || r! > n.ranks) return `${n.name} takes 0 to ${n.ranks} points.`;
    total += r!;
  }
  if (total > points) return `That needs ${total} skill points; you have ${points}.`;
  for (const n of nodes) {
    if (!tree[n.id]) continue;
    const branch = nodes.filter((x) => x.branch === n.branch), above = branch.find((x) => x.tier === n.tier - 1);
    if (above && !tree[above.id]) return `${n.name} needs a point in ${above.name} first.`;
    if (n.tier === LAST_TIER && branch.reduce((a, x) => a + (x.tier < LAST_TIER ? tree[x.id] ?? 0 : 0), 0) < POINTS_FOR_LAST) return `${n.name} needs ${POINTS_FOR_LAST} points in its branch first.`;
  }
  return null;
}

interface Loadout { passive: string; ultimate: string; perks: string[]; weaknesses: string[] }
/** The loadout points a build takes: what it brings, less what its extra weaknesses give back. */
export function loadoutCost(b: Loadout, price: { passive: (id: string) => number; ultimate: (id: string) => number; perk: (id: string) => number; weakness: (id: string) => number }): number {
  const sum = (ids: string[], of: (id: string) => number) => ids.reduce((a, id) => a + of(id), 0);
  return price.passive(b.passive) + price.ultimate(b.ultimate) + sum(b.perks, price.perk) - sum(b.weaknesses, price.weakness);
}
