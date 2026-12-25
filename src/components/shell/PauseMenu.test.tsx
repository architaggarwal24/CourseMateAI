import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => "/arena", useSearchParams: () => new URLSearchParams("") }));

const toasts = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), info: vi.fn(), apiError: vi.fn(), dismiss: vi.fn() }));
vi.mock("@/components/ui/Toast", async (orig) => ({ ...(await orig<typeof import("@/components/ui/Toast")>()), toast: toasts }));

import PauseMenu, { CONTROLS, RelaxedClockRow } from "./PauseMenu";
import { useHUDStore } from "@/hooks/useHUD";
import { usePause } from "@/hooks/usePause";
import { usePortal } from "@/hooks/usePortal";

beforeEach(() => { vi.useFakeTimers(); usePause.setState({ open: false, view: "menu" }); usePortal.setState({ phase: "idle", to: null, href: null }); });
afterEach(() => { cleanup(); vi.useRealTimers(); });
const esc = (target: Window | Element = window) => act(() => { fireEvent.keyDown(target, { key: "Escape" }); vi.advanceTimersByTime(1); });

describe("the pause menu (two worlds, Stage 3)", () => {
  it("Esc opens it: Resume, Options, Controls, Return to Study", () => {
    render(<PauseMenu />);
    esc();
    const dialog = screen.getByRole("dialog", { name: "Paused" });
    expect(within(dialog).getAllByRole("button").map((b) => b.textContent)).toEqual(expect.arrayContaining(["Resume", "Options", "Controls", "Return to Study"]));
    fireEvent.click(within(dialog).getByRole("button", { name: "Resume" }));
    expect(usePause.getState().open).toBe(false);
  });

  it("an Esc that a screen used for itself (Continue's give up) or typed in a field doesn't open it", () => {
    render(<><input aria-label="topic" /><PauseMenu /></>);
    const used = (e: KeyboardEvent) => e.preventDefault();
    window.addEventListener("keydown", used);
    esc();
    window.removeEventListener("keydown", used);
    expect(usePause.getState().open).toBe(false);
    esc(screen.getByLabelText("topic"));
    expect(usePause.getState().open).toBe(false);
  });

  it("Controls lists every key; Options holds the sound switches; Return to Study goes through the portal", () => {
    render(<PauseMenu />);
    act(() => { usePause.getState().show("controls"); });
    const dialog = screen.getByRole("dialog", { name: "Controls" });
    for (const g of CONTROLS) expect(within(dialog).getByRole("region", { name: g.group })).toBeTruthy();
    expect(dialog.textContent).toContain("Pause menu");
    fireEvent.click(within(dialog).getByRole("button", { name: "Back" }));
    fireEvent.click(screen.getByRole("button", { name: "Options" }));
    expect(within(screen.getByRole("dialog", { name: "Options" })).getByRole("button", { name: "Sound" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    fireEvent.click(screen.getByRole("button", { name: "Return to Study" }));
    expect(usePause.getState().open).toBe(false);
    expect(usePortal.getState()).toMatchObject({ phase: "cover", to: "study", href: "/today" });
  });
});

describe("the relaxed clock switch (Hero settings and the pause menu's Options)", () => {
  const posts: unknown[] = [];
  const serve = (status: number) => vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const req = input instanceof Request ? input : new Request(new URL(String(input), "http://localhost"), init);
    posts.push([new URL(req.url).pathname, await req.json()]);
    return new Response(JSON.stringify(status === 200 ? { ok: true, relaxed_clock: true } : { error: { code: "internal", message: "no", action: null, details: null } }),
                        { status, headers: { "content-type": "application/json" } });
  }));
  beforeEach(() => { vi.useRealTimers(); posts.length = 0; toasts.error.mockClear(); useHUDStore.setState({ relaxedClock: false, guestMode: false }); });
  afterEach(() => { vi.unstubAllGlobals(); });

  it("turning it on saves it for the next fight", async () => {
    serve(200);
    render(<RelaxedClockRow />);
    fireEvent.click(screen.getByRole("button", { name: "Relaxed clock" }));
    expect(screen.getByRole("button", { name: "Relaxed clock" }).getAttribute("aria-pressed")).toBe("true");
    await vi.waitFor(() => expect(posts).toEqual([["/api/v1/arena/clock", { relaxed: true }]]));
    expect(useHUDStore.getState().relaxedClock).toBe(true);
  });

  it("a save that fails turns it back off and says so; a guest has no switch", async () => {
    serve(500);
    const { unmount } = render(<RelaxedClockRow />);
    fireEvent.click(screen.getByRole("button", { name: "Relaxed clock" }));
    await vi.waitFor(() => expect(toasts.error).toHaveBeenCalledWith("That didn't save. Check your connection and try again."));
    expect(screen.getByRole("button", { name: "Relaxed clock" }).getAttribute("aria-pressed")).toBe("false");
    unmount();
    useHUDStore.setState({ guestMode: true });
    render(<RelaxedClockRow />);
    expect(screen.queryByRole("button", { name: "Relaxed clock" })).toBeNull();
  });
});
