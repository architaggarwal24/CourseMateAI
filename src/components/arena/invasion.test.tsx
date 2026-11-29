import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

// Security run 7, pinned in run 10: a link to /arena?invasion=1 alone never starts a battle. Only the Quests page's
// button, which leaves a fresh mark, starts it at once; otherwise the arena asks first.
const nav = vi.hoisted(() => ({ search: "" }));
const battle = vi.hoisted(() => ({ summon: vi.fn() }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(nav.search), useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
vi.mock("@/hooks/useArenaBattle", async (orig) => ({
  ...(await orig<typeof import("@/hooks/useArenaBattle")>()),
  useArenaBattle: () => ({ phase: "summon", sessionId: "s1", battle: null, summon: battle.summon, summonGauntlet: vi.fn(), enterById: vi.fn() }),
}));
vi.mock("./ArenaHub", () => ({ default: () => <p>the arena hub</p> }));

import ArenaArea from "./ArenaArea";
import { markInvasionIntent } from "@/lib/arena/invasion-intent";

beforeEach(() => { nav.search = "invasion=1&doc=s1"; vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 404 }))); });
afterEach(() => { cleanup(); battle.summon.mockClear(); sessionStorage.clear(); vi.unstubAllGlobals(); });

describe("the invasion link", () => {
  it("without the button's mark: asks, and starts only when asked to", async () => {
    render(<ArenaArea />);
    expect(await screen.findByRole("heading", { name: "This week's invasion" })).toBeTruthy();
    expect(battle.summon).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Face the invasion" }));
    expect(battle.summon).toHaveBeenCalledWith("", "medium", "invasion");
  });

  it("a stale mark is refused too", async () => {
    markInvasionIntent(Date.now() - 61_000);
    render(<ArenaArea />);
    expect(await screen.findByRole("heading", { name: "This week's invasion" })).toBeTruthy();
    expect(battle.summon).not.toHaveBeenCalled();
  });

  it("with a fresh mark from the button: starts at once, and uses the mark up", async () => {
    markInvasionIntent();
    render(<ArenaArea />);
    await vi.waitFor(() => expect(battle.summon).toHaveBeenCalledTimes(1));
    expect(sessionStorage.getItem("cmai_invasion_intent")).toBeNull();
  });

  it("Not now goes to the arena hub", async () => {
    render(<ArenaArea />);
    fireEvent.click(await screen.findByRole("button", { name: "Not now" }));
    expect(screen.getByText("the arena hub")).toBeTruthy();
    expect(battle.summon).not.toHaveBeenCalled();
  });
});
