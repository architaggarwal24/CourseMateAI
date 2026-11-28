// Stage 4: the Study tool bar (SubNav variant="toolbar") and, on phones, the tools in a bottom sheet (ToolSheet).
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { ListChecks, MessageSquare, Repeat } from "@/components/ui/icons";

vi.mock("next/navigation", () => ({ usePathname: () => "/study" }));
vi.mock("next/link", () => ({
  default: ({ href, children, onClick, ...rest }: { href: string; children: React.ReactNode; onClick?: (e: React.MouseEvent) => void }) =>
    <a href={href} onClick={(e) => { e.preventDefault(); onClick?.(e); }} {...rest}>{children}</a>,
}));
import SubNav from "./SubNav";
import ToolSheet from "./ToolSheet";

afterEach(cleanup);

const ITEMS = [
  { href: "/study?tab=chat", label: "Chat", group: "Learn", icon: MessageSquare, current: true },
  { href: "/study?tab=quiz", label: "Quiz", group: "Practice", icon: ListChecks },
  { href: "/study?tab=review", label: "Review", group: "Practice", icon: Repeat, badge: { count: 4, label: "4 cards due" } },
];

describe("the Study tool bar", () => {
  it("is one row of icon buttons, each named and with a tooltip; groups are named for screen readers only", () => {
    render(<SubNav label="Study tools" items={ITEMS} variant="toolbar" />);
    const nav = screen.getByRole("navigation", { name: "Study tools" });
    expect(nav.className).toContain("ws-toolstrip");
    const chat = within(nav).getByRole("link", { name: "Chat" });
    expect(chat.getAttribute("aria-current")).toBe("page");
    expect(chat.getAttribute("data-tip")).toBe("Chat");
    expect(chat.querySelector("svg")).toBeTruthy();
    expect(within(nav).getByRole("link", { name: /Review/ }).textContent).toContain("4 cards due");
    expect(screen.getByRole("group", { name: "Practice" })).toBeTruthy();
    for (const cap of nav.querySelectorAll("[id]")) expect(cap.className).toBe("sr-only");
  });
});

describe("the phone tool sheet", () => {
  it("shows the open tool; the sheet lists every tool by group, and picking one closes it", () => {
    render(<ToolSheet items={ITEMS} />);
    const button = screen.getByRole("button", { name: /Chat: change tool/ });
    expect(button.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(button);
    const dialog = screen.getByRole("dialog", { name: "Study tools" });
    expect(within(dialog).getByRole("group", { name: "Learn" })).toBeTruthy();
    const links = within(dialog).getAllByRole("link");
    expect(links.map((l) => l.getAttribute("href"))).toEqual(ITEMS.map((i) => i.href));
    expect(within(dialog).getByRole("link", { name: "Chat" }).getAttribute("aria-current")).toBe("page");
    expect(within(dialog).getByRole("link", { name: /Review/ }).textContent).toContain("4 cards due");
    fireEvent.click(within(dialog).getByRole("link", { name: "Quiz" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
