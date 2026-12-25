import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";

vi.mock("next/navigation", () => ({ usePathname: () => "/study" }));
import SubNav from "./SubNav";

afterEach(cleanup);

describe("SubNav groups", () => {
  it("the tool bar names each group for screen readers", () => {
    render(<SubNav label="Study tools" items={[
      { href: "/a", label: "Chat", group: "Learn", current: true },
      { href: "/b", label: "Notes", group: "Learn" },
      { href: "/c", label: "Quiz", group: "Practice" },
    ]} variant="toolbar" />);
    const nav = screen.getByRole("navigation", { name: "Study tools" });
    const groups = within(nav).getAllByRole("group");
    expect(groups.map((g) => g.getAttribute("aria-labelledby") && document.getElementById(g.getAttribute("aria-labelledby")!)?.textContent)).toEqual(["Learn", "Practice"]);
    expect(within(screen.getByRole("group", { name: "Learn" })).getAllByRole("link").map((l) => l.textContent)).toEqual(["Chat", "Notes"]);
    expect(within(screen.getByRole("group", { name: "Practice" })).getAllByRole("link").map((l) => l.textContent)).toEqual(["Quiz"]);
  });
});
