// @vitest-environment node
import { describe, expect, it } from "vitest";
import { nextIntentFor } from "./arena-rules";
import type { Boss } from "./boss";

describe("the arena's rules", () => {
  it("a fight's finale intent is its own copy (a fight may change its intents)", () => {
    const boss = { finale: { armed: true } } as unknown as Boss;
    const a = nextIntentFor(boss, "medium", 1), b = nextIntentFor(boss, "medium", 2);
    expect(a).toEqual(b);
    expect(a).not.toBe(b);
    expect(a.kind).toBe("finale");
  });
});
