import { describe, expect, it } from "vitest";
import { loadoutCost, treeProblem, type SkillNode } from "./build-rules";

const node = (id: string, tier: number, name: string, ranks = 3, branch = "offence"): SkillNode => ({ id, branch, tier, name, ranks });
const NODES = [node("o1", 1, "Sharpened"), node("o2", 2, "Opening"), node("d1", 1, "Hardy", 3, "defence")];
const DEEP = [1, 2, 3, 4, 5, 6].map((t) => node(`o${t}`, t, `Tier ${t}`, t === 6 ? 1 : 2));

describe("skill points", () => {
  it("open a branch from the top down, within what you have", () => {
    expect(treeProblem(NODES, { o1: 1 }, 3)).toBeNull();
    expect(treeProblem(NODES, { o1: 2, o2: 1 }, 3)).toBeNull();
    expect(treeProblem(NODES, { o2: 1 }, 3)).toBe("Opening needs a point in Sharpened first.");
    expect(treeProblem(NODES, { o1: 2, d1: 2 }, 3)).toBe("That needs 4 skill points; you have 3.");
    expect(treeProblem(NODES, { o1: 4 }, 9)).toBe("Sharpened takes 0 to 3 points.");
    expect(treeProblem(NODES, { o1: 0.5 }, 9)).toBe("Sharpened takes 0 to 3 points.");
    expect(treeProblem(NODES, { x9: 1 }, 9)).toBe("There is no skill called x9.");
  });

  it("the last skill of a branch waits for five points above it", () => {
    const five = { o1: 1, o2: 1, o3: 1, o4: 1, o5: 1, o6: 1 };
    expect(treeProblem(DEEP, five, 20)).toBeNull();
    expect(treeProblem(DEEP.filter((n) => n.tier !== 4), { o5: 2, o6: 1 }, 20)).toBe("Tier 6 needs 5 points in its branch first.");
  });
});

describe("a loadout's cost", () => {
  const price = { passive: () => 2, ultimate: (id: string) => (id === "overdrive" ? 4 : 2), perk: () => 1, weakness: () => 3 };
  it("adds what it brings and gives back for extra weaknesses", () => {
    expect(loadoutCost({ passive: "a", ultimate: "b", perks: [], weaknesses: [] }, price)).toBe(4);
    expect(loadoutCost({ passive: "a", ultimate: "overdrive", perks: ["lucky_coin"], weaknesses: ["glass_body"] }, price)).toBe(4);
  });
});
