import { test, expect } from "@playwright/test";
import { openPage } from "./helpers";
import { PAGES } from "./pages";

// Stage 9: the public pages share one header and footer (the policy pages too), the footer never runs off a phone
// screen, four cards make two rows of two, and a whole card opens its page.
const by = (n: string) => PAGES.find((p) => p.name === n)!;

for (const name of ["landing", "features", "tools", "terms", "privacy"]) {
  test(`${name}: the site header and footer, nothing wider than the screen`, async ({ page }, info) => {
    await openPage(page, by(name));
    await expect(page.getByRole("link", { name: "CourseMateAI home" })).toBeVisible();
    const foot = page.getByRole("contentinfo");
    await expect(foot.getByRole("list", { name: "Legal" })).toBeVisible();
    const width = page.viewportSize()!.width;
    for (const link of await foot.getByRole("link").all()) {
      const b = (await link.boundingBox())!;
      expect(b.x + b.width).toBeLessThanOrEqual(width + 0.5);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    if (name === "terms") await page.screenshot({ path: `previews/stage-9-terms-${info.project.name}.png` });
  });
}

test("features: four cards in two rows of two, and a whole card opens its page", async ({ page }, info) => {
  await openPage(page, by("features"));
  const cards = page.locator(".feature-hub__card");
  await expect(cards).toHaveCount(4);
  const [a, b, c] = await Promise.all([0, 1, 2].map(async (i) => (await cards.nth(i).boundingBox())!));
  if (info.project.name !== "mobile-360") {
    expect(Math.abs(a.y - b.y)).toBeLessThan(2);     // first row: two cards
    expect(c.y).toBeGreaterThan(a.y + 10);           // the third starts the second row
  }
  await cards.nth(0).click({ position: { x: 20, y: a.height - 12 } });   // near the bottom, away from the title
  await expect(page).toHaveURL(/\/features\/ai-tutor$/);
  await page.goto("/features");
  await page.screenshot({ path: `previews/stage-9-features-${info.project.name}.png` });
});
