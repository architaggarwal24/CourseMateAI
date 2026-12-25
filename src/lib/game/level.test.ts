import { describe, expect, it } from "vitest";
import { levelProgress } from "./level";

describe("levelProgress", () => {
  it("says the XP earned inside this level, the same as the bar", () => {
    expect(levelProgress({ level: 2, xp: 130, level_xp: 100, next_level_xp: 250 })).toEqual({ pct: 20, text: "30/150 XP" });
  });
  it("is full at the top level", () => {
    expect(levelProgress({ level: 10, xp: 9000, level_xp: 2700, next_level_xp: null })).toEqual({ pct: 100, text: "Max level" });
  });
});
