import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import ChatMarkdown from "./ChatMarkdown";
import SourceChips from "./SourceChips";

afterEach(cleanup);

const ANSWER = [
  "# Cell energy",
  "## ATP",
  "ATP is the **energy currency** of the cell.",
  "",
  "- glycolysis",
  "- the Krebs cycle",
  "",
  "```python",
  "print('atp')",
  "```",
  "",
  "| Stage | Yield |",
  "| --- | --- |",
  "| Glycolysis | 2 ATP |",
  "",
  "<script>window.hacked = true</script><b>raw</b>",
].join("\n");

describe("ChatMarkdown", () => {
  it("renders headings, emphasis, lists, code and tables", () => {
    const { container } = render(<ChatMarkdown>{ANSWER}</ChatMarkdown>);
    expect(screen.getByRole("heading", { level: 1, name: "Cell energy" })).toBeTruthy();
    expect(screen.getByRole("heading", { level: 2, name: "ATP" })).toBeTruthy();
    expect(container.querySelector("strong")?.textContent).toBe("energy currency");
    expect(within(screen.getByRole("list")).getAllByRole("listitem").map((li) => li.textContent)).toEqual(["glycolysis", "the Krebs cycle"]);
    expect(container.querySelector("pre code")?.textContent).toContain("print(");
    const table = container.querySelector(".chat-table table");           // wrapped so a wide table scrolls, not the page
    expect(table).toBeTruthy();
    expect(within(table as HTMLElement).getAllByRole("columnheader").map((c) => c.textContent)).toEqual(["Stage", "Yield"]);
    expect(within(table as HTMLElement).getByRole("cell", { name: "2 ATP" })).toBeTruthy();
  });

});

describe("SourceChips", () => {
  it("shows one chip per source as 'file, p.N', without duplicates", () => {
    render(<SourceChips sources={["bio.pdf, p.4", "bio.pdf, p.9", "bio.pdf, p.4"]} />);
    const chips = within(screen.getByRole("list", { name: "Sources" })).getAllByRole("listitem");
    expect(chips.map((c) => c.textContent)).toEqual(["bio.pdf, p.4", "bio.pdf, p.9"]);
  });

  it("renders nothing when there are no sources", () => {
    const { container, rerender } = render(<SourceChips sources={[]} />);
    expect(container.firstChild).toBeNull();
    rerender(<SourceChips sources={undefined} />);
    expect(container.firstChild).toBeNull();
  });
});
