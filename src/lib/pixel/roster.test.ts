// @vitest-environment node
import { describe, expect, it } from "vitest";
import { fighterLabel, HEROES } from "./heroes";
import { ROSTER, rosterName } from "./roster";

// The light roster (ids and names, no pixel data) is what the signed-in app's shell reads; it must name exactly the
// champions the full definitions draw, in the same order.
describe("the champion roster", () => {
  it("matches the full hero definitions", () => {
    expect(ROSTER).toEqual(HEROES.map((h) => ({ id: h.id, name: h.name })));
  });
  it("names a fighter as the full label does", () => {
    for (const id of ["kaien", "thorne", "hero", "nobody", null]) expect(rosterName(id)).toBe(fighterLabel(id).name);
  });
});
