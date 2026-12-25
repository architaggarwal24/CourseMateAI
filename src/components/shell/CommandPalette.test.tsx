import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";

const nav = vi.hoisted(() => ({ push: vi.fn(), path: "/today" }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: nav.push }), usePathname: () => nav.path }));
const auth = vi.hoisted(() => ({ user: { user_id: 1, is_admin: false } as Record<string, unknown>, logout: vi.fn(async () => {}) }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => auth }));

import CommandPalette from "./CommandPalette";
import { shortcutLabel } from "@/lib/keys";

beforeEach(() => {
  // jsdom has neither: cmdk measures its list and scrolls the selected item into view
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  Element.prototype.scrollIntoView = () => {};
});
afterEach(() => { cleanup(); nav.push.mockReset(); auth.logout.mockClear(); vi.unstubAllGlobals(); });

const open = () => act(() => { fireEvent.keyDown(window, { key: "k", ctrlKey: true }); });

describe("shortcut labels", () => {
  it("say ⌘ on a Mac and Ctrl elsewhere", () => {
    vi.stubGlobal("navigator", { ...navigator, platform: "MacIntel", userAgent: "Macintosh" });
    expect(shortcutLabel(["mod", "K"])).toBe("⌘K");
    vi.stubGlobal("navigator", { ...navigator, platform: "Win32", userAgent: "Windows NT 10.0" });
    expect(shortcutLabel(["mod", "K"])).toBe("Ctrl+K");
  });
});

describe("the command menu", () => {
  it("Ctrl+K opens every page, including the concept map, and actions like logging out", async () => {
    render(<CommandPalette />);
    open();
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(screen.getByText("Concept map")).toBeTruthy();
    expect(screen.getByText("Today")).toBeTruthy();
    expect(screen.getByText("Plan & usage")).toBeTruthy();
    expect(screen.queryByText("Admin")).toBeNull();                    // admins only
    fireEvent.click(screen.getByText("Log out"));
    await act(async () => {});
    expect(auth.logout).toHaveBeenCalledTimes(1);
  });

  it("shows its own shortcut, and Ctrl+K closes it again", () => {
    render(<CommandPalette />);
    open();
    expect(screen.getByText(/Ctrl\+K/)).toBeTruthy();
    open();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("a row with its own shortcut shows it (Ctrl+B here, ⌘B on a Mac), and choosing it runs the action", () => {
    vi.stubGlobal("navigator", { ...navigator, platform: "Win32", userAgent: "Windows NT 10.0" });
    document.documentElement.dataset.sidebar = "expanded";
    nav.path = "/arena";                                                                          // (only the Hero world has a panel that folds)
    render(<CommandPalette />);
    open();
    const row = screen.getByText("Collapse or expand the side panel").closest("[cmdk-item]") as HTMLElement;
    expect(row.querySelector("kbd")?.textContent).toBe("Ctrl+B");
    fireEvent.click(row);
    expect(document.documentElement.dataset.sidebar).toBe("collapsed");
    nav.path = "/today";
  });

  it("lists Admin for admins", () => {
    auth.user = { user_id: 1, is_admin: true };
    render(<CommandPalette />);
    open();
    fireEvent.click(screen.getByText("Admin"));
    expect(nav.push).toHaveBeenCalledWith("/account/admin");
    auth.user = { user_id: 1, is_admin: false };
  });

  // Audit run 15: two focus traps would fight, so the shortcut leaves another open dialog alone
  it("Ctrl+K does not open over another dialog, and does once it is gone", () => {
    const other = document.createElement("div");
    other.setAttribute("role", "dialog"); other.setAttribute("aria-modal", "true");
    document.body.appendChild(other);
    render(<CommandPalette />);
    open();
    expect(screen.queryByPlaceholderText(/Where to/)).toBeNull();
    other.remove();
    open();
    expect(screen.getByPlaceholderText(/Where to/)).toBeTruthy();
  });

  it("switches between light and dark from anywhere", () => {
    document.documentElement.dataset.mode = "dark";
    render(<CommandPalette />);
    open();
    fireEvent.click(screen.getByText("Switch to light mode"));
    expect(document.documentElement.dataset.mode).toBe("light");
    open();
    expect(screen.getByText("Switch to dark mode")).toBeTruthy();
    localStorage.clear();
  });
});

// The palette's code (cmdk, the dialog) left the first load of every page. A small
// loader listens for ⌘K / the search button and mounts the palette already open.
describe("the palette loader", () => {
  it("the first Ctrl+K loads the palette and opens it; the search button does the same", async () => {
    const { default: CommandPaletteLoader } = await import("./CommandPaletteLoader");
    const { openCommandPalette } = await import("@/lib/palette");
    const first = render(<CommandPaletteLoader />);
    expect(screen.queryByRole("dialog")).toBeNull();
    open();
    expect(await screen.findByRole("dialog")).toBeTruthy();
    expect(screen.getByText("Concept map")).toBeTruthy();
    first.unmount();
    render(<CommandPaletteLoader />);
    act(() => openCommandPalette());
    expect(await screen.findByRole("dialog")).toBeTruthy();
  });
});
