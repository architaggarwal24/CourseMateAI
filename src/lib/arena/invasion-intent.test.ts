import { afterEach, describe, expect, it } from "vitest";
import { markInvasionIntent, takeInvasionIntent } from "./invasion-intent";

afterEach(() => sessionStorage.clear());

describe("invasion intent", () => {
  it("a fresh mark from the button is taken once", () => {
    markInvasionIntent(1_000_000);
    expect(takeInvasionIntent(1_010_000)).toBe(true);
    expect(takeInvasionIntent(1_010_001)).toBe(false);
  });
  it("no mark (a link from elsewhere) is refused", () => {
    expect(takeInvasionIntent()).toBe(false);
  });
  it("a stale, future or junk mark is refused and removed", () => {
    markInvasionIntent(1_000_000);
    expect(takeInvasionIntent(1_000_000 + 61_000)).toBe(false);
    markInvasionIntent(2_000_000);
    expect(takeInvasionIntent(1_000_000)).toBe(false);
    sessionStorage.setItem("cmai_invasion_intent", "soon");
    expect(takeInvasionIntent()).toBe(false);
    expect(sessionStorage.getItem("cmai_invasion_intent")).toBeNull();
  });
});
