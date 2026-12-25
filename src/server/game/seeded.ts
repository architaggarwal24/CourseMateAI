// A seeded random source: the same seed always gives the same map, offers and invader.
export function seeded(seed: string) {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) { h = Math.imul(h ^ seed.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
  let a = h >>> 0;
  const random = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  return {
    random,
    choice: <T,>(list: readonly T[]) => list[Math.floor(random() * list.length)],
    weighted: <T,>(list: T[], weights: number[]) => {
      let r = random() * weights.reduce((x, y) => x + y, 0);
      for (let i = 0; i < list.length; i++) { if (r < weights[i]) return list[i]; r -= weights[i]; }
      return list[list.length - 1];
    },
  };
}
