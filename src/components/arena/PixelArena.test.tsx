import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { FightOptions } from "@/lib/pixel/fight-beats";

// the scene is a stand-in: what it announces is said by hand
const scene = vi.hoisted(() => ({ opts: null as null | FightOptions }));
vi.mock("@/lib/pixel/fight", () => ({
  FightScene: class {
    constructor(_canvas: unknown, opts: FightOptions) { scene.opts = opts; }
    play() {} reset() {} destroy() {} setHero() {} setPet() {} setRage() {} setDown() {} setIntent() {} setShield() {}
  },
}));

import PixelArena from "./PixelArena";
import { HEROES } from "@/lib/pixel/heroes";

beforeEach(() => { vi.useFakeTimers(); vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({} as never); });
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

it("VICTORY goes up as the finisher's name comes down, and is not taken down with it", () => {
  render(<PixelArena hero={HEROES[0]} bossId="minotaur" stageId="labyrinth" rage={false} intent={null} shield={0} beats={[]} beatKey="" floaters={[]} label="Kaien faces the Minotaur" />);
  act(() => { scene.opts!.onBanner!("FINAL CUT", "ult"); });
  expect(screen.getByText("FINAL CUT")).toBeTruthy();
  act(() => { scene.opts!.onBanner!("VICTORY", "ko"); vi.advanceTimersByTime(1100); });          // both in one frame
  expect(screen.getByText("VICTORY")).toBeTruthy();
});
