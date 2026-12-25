import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/react";
import * as Icons from "./icons";

afterEach(cleanup);

describe("icons", () => {

  it("are Heroicons outline, with Lucide only for what Heroicons lacks (game icons), drawn at the same line weight", () => {
    const { container } = render(<><Icons.BookOpen size={20} /><Icons.Swords size={20} /></>);
    const [hero, lucide] = [...container.querySelectorAll("svg")];
    expect(hero.getAttribute("data-icon-pack")).toBe("heroicons");
    expect(lucide.getAttribute("data-icon-pack")).toBe("lucide");
    for (const svg of [hero, lucide]) {
      expect(svg.getAttribute("width")).toBe("20");
      expect(svg.getAttribute("stroke-width")).toBe("1.5");
      expect(svg.getAttribute("aria-hidden")).toBe("true");                 // decorative unless labelled
    }
  });

  it("small icons get a slightly heavier line so they don't go faint, and a label makes an icon speak", () => {
    const { container, getByRole } = render(<><Icons.Check size={14} /><Icons.X size={16} aria-label="Close" aria-hidden={false} /></>);
    expect(container.querySelector("svg")!.getAttribute("stroke-width")).toBe("2");
    expect(getByRole("img", { name: "Close" })).toBeTruthy();
  });
});
