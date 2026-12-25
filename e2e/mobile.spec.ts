import { test, expect } from "@playwright/test";
import { PAGES } from "./pages";
import { openPage, tooSmall } from "./helpers";

// 360px wide, touch: every screen fits without sideways scrolling and every control can be hit with a finger.
test.describe("360px", () => {
  test.beforeEach(({}, info) => { test.skip(info.project.name !== "mobile-360", "phone-width checks"); });

  for (const c of PAGES) {
    test(`fits and is tappable: ${c.name}`, async ({ page }) => {
      await openPage(page, c);

      const width = await page.evaluate(() => ({
        viewport: window.innerWidth, doc: document.documentElement.scrollWidth, body: document.body.scrollWidth,
      }));
      expect(width.viewport).toBe(360);
      expect(width.doc, "page scrolls sideways").toBeLessThanOrEqual(360);
      expect(width.body, "body scrolls sideways").toBeLessThanOrEqual(360);

      expect((await tooSmall(page)).join("\n"), "controls smaller than 44x44px").toBe("");
    });
  }
});

// The mobile pass: on a phone the screen goes to the content, not to chrome.
test.describe("360px: room for the content", () => {
  test.beforeEach(({}, info) => { test.skip(info.project.name !== "mobile-360", "phone-width checks"); });

  test("Today opens on the day's work: Review is on the first screen, above the Hero world's news", async ({ page }) => {
    test.skip(process.env.E2E_LOOK === "lamplight", "the Current look's Today; a room opens on its wall and desk");
    await openPage(page, PAGES.find((p) => p.name === "today")!);
    const review = (await page.getByRole("region", { name: "Review" }).boundingBox())!;
    expect(review.y).toBeLessThan(260);
    const news = page.getByText(/Something stirs in the Hero world/);
    if (await news.count()) expect((await news.boundingBox())!.y).toBeGreaterThan(review.y);
  });

  test("Study: the document bar is one slim row; the tools come up in a sheet that names their groups", async ({ page }) => {
    await openPage(page, PAGES.find((p) => p.name === "study: chat")!);
    const bar = (await page.locator("header[aria-label='Active document']").boundingBox())!;
    expect(bar.y + bar.height).toBeLessThanOrEqual(100);
    await page.getByRole("button", { name: /:\s*change tool/ }).click();
    await expect(page.getByRole("dialog", { name: "Study tools" }).getByRole("group", { name: "Practice" })).toBeVisible();
  });

  test("Hero: a slim header with a menu (no Esc on a phone), readable tab labels, compact arena modes", async ({ page }) => {
    await openPage(page, PAGES.find((p) => p.name === "play: arena")!);
    const header = (await page.getByTestId("hero-header").boundingBox())!;
    expect(header.height).toBeLessThanOrEqual(72);
    await page.getByTestId("hero-header").getByRole("button", { name: "Menu" }).click();
    await expect(page.getByRole("dialog", { name: "Paused" })).toBeVisible();
    await page.getByRole("button", { name: "Resume" }).click();
    const label = await page.locator(".bottom__link").first().evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
    expect(label).toBeGreaterThanOrEqual(11);
    const quick = (await page.getByRole("button", { name: /Quick Battle/ }).boundingBox())!;
    expect(quick.height).toBeLessThanOrEqual(130);                                     // a row, not a poster
  });
});
