import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useHUDStore } from "@/hooks/useHUD";
import { ACHIEVEMENTS } from "@/server/game/content";
import AchievementsView, { COUNTED } from "./AchievementsView";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("the trophy case", () => {
  it("can say what every achievement counts", () => {
    expect(ACHIEVEMENTS.map((a) => a.unlock_type).filter((t) => !COUNTED[t])).toEqual([]);
  });

  it("says when it didn't load, and asks again", async () => {
    let up = false;
    useHUDStore.setState({ guestMode: false });
    const row = { achievement_id: "scribe", name: "Bestiary Scribe", description: "Beat 10 creatures", unlock_type: "bestiary_creatures_defeated", unlock_threshold: 10, reward_xp: 5, reward_coins: 5, tier: "rare" };
    vi.stubGlobal("fetch", vi.fn(async () => up
      ? Response.json({ achievements: [row], unlocked: {}, progress: { bestiary_creatures_defeated: 4 } })
      : Response.json({ error: { code: "down", message: "down" } }, { status: 400 })));
    render(<AchievementsView />);
    const again = await screen.findByRole("button", { name: "Try again" });
    up = true;
    fireEvent.click(again);
    expect(await screen.findByText("4 / 10 creatures beaten")).toBeTruthy();
  });
});
