import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";

const nav = vi.hoisted(() => ({ path: "/study", query: "tab=chat" }));
vi.mock("next/navigation", () => ({
  usePathname: () => nav.path,
  useSearchParams: () => new URLSearchParams(nav.query),
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock("@/components/shell/UserMenu", () => ({ default: () => <button type="button">Alice: account menu</button> }));

import NavSidebar from "./NavSidebar";
import { useCourses } from "@/hooks/useCourses";
import { useReview } from "@/hooks/useReview";

beforeEach(() => {
  localStorage.clear();
  document.documentElement.dataset.sidebar = "expanded";
  nav.path = "/study"; nav.query = "tab=chat";
  useCourses.setState({ loaded: true, locked: false, courses: [
    { id: "course-1", name: "Cell Biology", documents: [{}, {}, {}], ready: 3 } as never,
  ] });
  useReview.setState({ stats: { due: 7, new: 0, total: 20 } as never });
});
afterEach(cleanup);

const main = () => screen.getByRole("navigation", { name: "Main" });
const link = (name: RegExp) => within(main()).getByRole("link", { name });

describe("the sidebar", () => {
  it("is one rail (Stage 4): Study (Today first, with Review and Mock exam); the Hero world is behind a portal", () => {
    render(<NavSidebar />);
    expect(screen.getByRole("complementary").hasAttribute("data-rail")).toBe(true);
    expect(within(within(main()).getByRole("group", { name: "Study" })).getAllByRole("link")[0].getAttribute("href")).toBe("/today");
    expect(within(main()).queryByRole("group", { name: "Courses" })).toBeNull();   // courses are picked in the tool bar
    expect(within(main()).queryByRole("group", { name: "Play" })).toBeNull();
    expect(link(/^Review/).getAttribute("href")).toBe("/study?tab=review");
    expect(link(/^Review/).textContent).toContain("7 cards to review");          // the due count lives on Review
    expect(link(/^Mock exam/).getAttribute("href")).toBe("/study?tab=exam");
    // the play pages live in the Hero world (its own panel); here one portal leads there
    for (const h of ["Quests", "Arena", "Bestiary", "Champion", "Shop"]) expect(within(main()).queryByRole("link", { name: new RegExp(`^${h}`) })).toBeNull();
    expect(screen.getByRole("link", { name: "Enter the Hero world" }).getAttribute("href")).toBe("/arena");
    expect(screen.getByRole("button", { name: /Go to/ })).toBeTruthy();
  });

  it("marks where you are, including tabs that live in the query string", () => {
    render(<NavSidebar />);
    expect(link(/^Study/).getAttribute("aria-current")).toBe("page");
    cleanup();
    nav.query = "tab=review";
    render(<NavSidebar />);
    expect(link(/^Review/).getAttribute("aria-current")).toBe("page");
    expect(link(/^Study/).getAttribute("aria-current")).toBeNull();
    cleanup();
    nav.path = "/today"; nav.query = "";
    render(<NavSidebar />);
    expect(link(/^Today/).getAttribute("aria-current")).toBe("page");
    expect(link(/^Study/).getAttribute("aria-current")).toBeNull();
    cleanup();
    nav.path = "/study"; nav.query = "tab=overview&doc=course-1";            // a course's page: not "Study" (a course is picked in the tool bar)
    render(<NavSidebar />);
    expect(link(/^Study/).getAttribute("aria-current")).toBeNull();
  });

  it("has no collapse button; every link keeps its name for screen readers and shows it as a tooltip", () => {
    render(<NavSidebar />);
    expect(screen.queryByRole("button", { name: /sidebar/i })).toBeNull();
    expect(link(/^Review/)).toBeTruthy();
    expect(link(/^Review/).getAttribute("data-tip")).toBe("Review");
    expect(link(/^Mock exam/).getAttribute("data-tip")).toBe("Mock exam");
  });

  it("Ctrl+B does nothing while typing", () => {
    render(<><NavSidebar /><input aria-label="note" /></>);
    const input = screen.getByLabelText("note");
    input.focus();
    act(() => { fireEvent.keyDown(input, { key: "b", ctrlKey: true }); });
    expect(document.documentElement.dataset.sidebar).toBe("expanded");
  });
});
