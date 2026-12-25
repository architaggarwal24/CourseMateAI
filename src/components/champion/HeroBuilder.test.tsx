import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useMyHero } from "@/hooks/useMyHero";
import HeroBuilder from "./HeroBuilder";
import { heroView } from "./hero-fixture";

beforeEach(() => { vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); useMyHero.setState(useMyHero.getInitialState(), true); });

describe("your hero's workshop", () => {
  it("shows how a locked style is reached, saves a loadout within budget, and saves skills", async () => {
    const saveBuild = vi.fn().mockResolvedValue(true), saveTree = vi.fn().mockResolvedValue(true);
    useMyHero.setState({ view: heroView(), saveBuild, saveTree, load: vi.fn() });
    render(<HeroBuilder onEditLook={() => {}} />);
    expect(screen.getByText(/Unlocks: Kaien at 100% mastery/)).toBeTruthy();
    expect(screen.getByRole("progressbar", { name: /Kaien at 100% mastery/ }).getAttribute("aria-valuenow")).toBe("42");
    expect(screen.getByRole("button", { name: /Player Lv 12/ })).toHaveProperty("disabled", true);

    fireEvent.click(screen.getByRole("tab", { name: /Loadout/ }));
    const ults = screen.getByRole("radiogroup", { name: "Ultimate" });
    fireEvent.click(within(ults).getByRole("radio", { name: /Overdrive/ }));
    expect(screen.getByRole("status").textContent).toMatch(/6 \/ 7/);
    fireEvent.click(screen.getByRole("radio", { name: /Riposte/ }));                // locked: nothing happens
    expect(screen.getByRole("radio", { name: /Second Wind/ }).getAttribute("aria-checked")).toBe("true");
    fireEvent.click(screen.getByRole("checkbox", { name: /Lucky Coin/ }));
    fireEvent.click(screen.getByRole("checkbox", { name: /Lucky Coin/ }));
    fireEvent.click(screen.getByRole("button", { name: "Save loadout" }));
    await waitFor(() => expect(saveBuild).toHaveBeenCalledWith({ style: "apprentice", passive: "second_wind", ultimate: "overdrive", perks: [], weaknesses: [] }));

    fireEvent.click(screen.getByRole("tab", { name: /Skills/ }));
    expect(screen.getByRole("button", { name: "Put a point in Opening" })).toHaveProperty("disabled", true);
    fireEvent.click(screen.getByRole("button", { name: "Put a point in Sharpened" }));
    fireEvent.click(screen.getByRole("button", { name: "Put a point in Opening" }));
    fireEvent.click(screen.getByRole("button", { name: "Save skills" }));
    await waitFor(() => expect(saveTree).toHaveBeenCalledWith({ o1: 1, o2: 1 }));
  });
});
