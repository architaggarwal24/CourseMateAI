import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

const nav = vi.hoisted(() => ({ path: "/hero", replace: vi.fn() }));
const auth = vi.hoisted(() => ({ loading: false, user: { user_id: 1 } as unknown }));
vi.mock("next/navigation", () => ({
  usePathname: () => nav.path,
  useSearchParams: () => new URLSearchParams(""),
  useRouter: () => ({ push: vi.fn(), replace: nav.replace }),
}));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => auth }));
vi.mock("./NavSidebar", () => ({ default: () => <aside data-testid="side" /> }));
vi.mock("./HeroSidebar", () => ({ default: () => <aside data-testid="hero-side" /> }));
vi.mock("./BottomNav", () => ({ default: () => <nav data-testid="bottom" /> }));
vi.mock("./CommandPaletteLoader", () => ({ default: () => null, openCommandPalette: () => {} }));

import AppShell from "./AppShell";

afterEach(() => { cleanup(); nav.replace.mockReset(); auth.user = { user_id: 1 }; });

const themeOf = (el: Element) => el.closest("[data-theme]")?.getAttribute("data-theme");

describe("the app shell", () => {
  it("two worlds: in Hero the whole frame turns Play, with the Hero panel instead of the Study sidebar", async () => {
    nav.path = "/arena";
    render(<AppShell><p>arena</p></AppShell>);
    expect(screen.queryByTestId("side")).toBeNull();
    expect(themeOf(await screen.findByTestId("hero-side"))).toBe("play");   // the Hero panel loads with the Hero world
    expect(themeOf(screen.getByTestId("bottom"))).toBe("play");
    expect(themeOf(screen.getByText("arena"))).toBe("play");
    expect(screen.getByText("arena").closest(".app-shell")!.getAttribute("data-world")).toBe("hero");
  });

  it("needs an account: signed out, it shows no app screen and goes to the login page, coming back here after", () => {
    auth.user = null;
    nav.path = "/study";
    window.history.replaceState(null, "", "/study?tab=quiz&doc=d1");
    render(<AppShell><p>secret</p></AppShell>);
    expect(screen.queryByText("secret")).toBeNull();
    expect(screen.getByText(/Taking you to the login page/)).toBeTruthy();
    expect(nav.replace).toHaveBeenCalledWith("/login?next=%2Fstudy%3Ftab%3Dquiz%26doc%3Dd1");
  });

  it("is Study throughout outside Hero", () => {
    nav.path = "/today";
    render(<AppShell><p>today</p></AppShell>);
    expect(themeOf(screen.getByText("today"))).toBe("study");
    expect(document.querySelector('[data-theme="play"]')).toBeNull();
  });

  // audit run 18: the Terms dialog loads on demand; until it is up, nothing behind it can be used
  it("an account that still has to accept the Terms can't use the page while the dialog loads", async () => {
    nav.path = "/today";
    auth.user = { user_id: 1, terms_version: null };
    render(<AppShell><button type="button">Start review</button></AppShell>);
    expect(screen.getByRole("status", { name: "Loading the Terms" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Start review" })).toBeNull();
    expect(await screen.findByRole("dialog", { name: "Before you start" })).toBeTruthy();
  });

  it("an account that has accepted them sees the page at once", () => {
    nav.path = "/today";
    auth.user = { user_id: 1, terms_version: "2026-11-14" };
    render(<AppShell><button type="button">Start review</button></AppShell>);
    expect(screen.getByRole("button", { name: "Start review" })).toBeTruthy();
  });
});
