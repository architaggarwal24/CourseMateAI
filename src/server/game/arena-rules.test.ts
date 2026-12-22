// @vitest-environment node
import { describe, expect, it } from "vitest";
import { MOVES, nextIntentFor, PREPARED, SPELLS } from "./arena-rules";
import type { Boss } from "./boss";

// audit run 19: the rules' tables can't be changed by a module that imports them, and the finale intent handed to a
// fight is its own copy
describe("the arena's rules", () => {
  it("are frozen", () => {
    expect(Object.isFrozen(MOVES) && Object.isFrozen(MOVES.heavy) && Object.isFrozen(PREPARED) && Object.isFrozen(SPELLS)).toBe(true);
    expect(() => { (MOVES.heavy as { cost: number }).cost = 0; }).toThrow();
  });
  it("a fight's finale intent is a fresh object", () => {
    const boss = { finale: { armed: true } } as unknown as Boss;
    const a = nextIntentFor(boss, "medium", 1), b = nextIntentFor(boss, "medium", 2);
    expect(a).toEqual(b);
    expect(a).not.toBe(b);
    expect(a.kind).toBe("finale");
  });
});
