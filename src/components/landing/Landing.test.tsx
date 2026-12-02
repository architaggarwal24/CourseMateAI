import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { LandingPlan } from "./Landing";

const PLANS: LandingPlan[] = [
  { tier: "free", name: "Apprentice", tagline: "Try it", price_month: 0, limits: { documents: 3, ai_calls_day: 25, courses: 1, pdf_mb: 10 }, highlights: [] },
  { tier: "scholar", name: "Scholar", tagline: "More", price_month: 149, limits: { documents: 15, ai_calls_day: 150, courses: 3, pdf_mb: 25 }, highlights: [] },
  { tier: "archmage", name: "Archmage", tagline: "Most", price_month: 599, limits: { documents: 150, ai_calls_day: 1200, courses: 30, pdf_mb: 50 }, highlights: [] },
];
const GAME = { creatures: 13, myths: 6, tiers: 4 };

async function renderLanding(review: unknown) {
  vi.resetModules();
  vi.doMock("@/lib/landing/review", () => ({ REVIEW: review }));
  const { default: Landing } = await import("./Landing");
  return render(<Landing plans={PLANS} game={GAME} />);
}

describe("the landing page", () => {
  afterEach(cleanup);

  it("names the product once, and quotes the plans and the game from the data it is given", async () => {
    await renderLanding(null);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toContain("CourseMateAI");
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    const price = screen.getByRole("row", { name: /^price/ });
    expect(price.textContent).toContain("Scholar ₹149, Archmage ₹599 a month");
    expect(screen.getByRole("row", { name: /^documents/ }).textContent).toContain("3 PDFs on Apprentice, up to 150 on Archmage");
    expect(screen.getByRole("heading", { name: "creatures to hunt, from 6 mythologies" })).toBeTruthy();
  });

  it("shows no review until a real one is set", async () => {
    await renderLanding(null);
    expect(screen.queryByRole("region", { name: "What a student said" })).toBeNull();
    expect(document.querySelector("blockquote")).toBeNull();
  });

  it("sets a review large, its opening mark hung and hidden from screen readers", async () => {
    await renderLanding({ quote: "It found the page my teacher meant.", name: "A student", detail: "Class 10" });
    const quote = screen.getByRole("region", { name: "What a student said" });
    expect(quote.textContent).toContain("It found the page my teacher meant.");
    expect(quote.querySelector(".lp-review__mark")?.getAttribute("aria-hidden")).toBe("true");
    expect(quote.textContent).toContain("A student, Class 10");
  });

  it("the footer is the wordmark and one line of links, with no link columns", async () => {
    await renderLanding(null);
    const foot = screen.getByRole("contentinfo");
    expect(within(foot).getAllByRole("list")).toHaveLength(1);
    expect(within(foot).getAllByRole("link").map((a) => a.textContent)).toEqual(["Features", "Free tools", "Terms", "Privacy", "Refunds"]);
  });

  it("the hero has one button, and its dock offers the champions as a radio group", async () => {
    await renderLanding(null);
    const dock = screen.getByRole("group", { name: "Start studying" });
    expect(within(dock).getAllByRole("link")).toHaveLength(1);
    expect(within(dock).getAllByRole("radio")).toHaveLength(4);
  });
});

describe("the dock's swatch colours (audit run 14)", () => {
  it("only a #rrggbb colour reaches the style attribute", async () => {
    const { swatchColour, DOCK_CHAMPIONS } = await import("./HeroStage");
    for (const h of DOCK_CHAMPIONS) expect(swatchColour(h.accent)).toBe(h.accent);
    for (const bad of ["url(https://evil.test/x)", "red; background: url(x)", "#fff", "#12345g", "var(--x)", ""]) {
      expect(swatchColour(bad)).toBe("transparent");
    }
  });
});
