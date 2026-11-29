import { expect, test, type Locator } from "@playwright/test";
import { mockApi } from "./fixtures/api";
import { settle } from "./helpers";

// The polish pass (UX batch 3): layout slips found by looking at every screen on a phone and a laptop, pinned here so
// they stay fixed.

const box = async (l: Locator) => (await l.boundingBox())!;

test("phone: the Account bar hides its icon, so the tabs never slide over it", async ({ page }) => {
  test.skip((page.viewportSize()?.width ?? 0) >= 768, "phones only");
  await mockApi(page);
  await page.goto("/account/settings");
  await expect(page.getByRole("heading", { name: "Settings", level: 1 })).toBeVisible();
  await expect(page.locator(".ws-top .ws-doc__icon")).toBeHidden();
});

test("the free tools hub leaves room between its introduction and the cards", async ({ page }) => {
  await mockApi(page, { signedIn: false });
  await page.goto("/tools");
  const lede = await box(page.locator(".feature-hero .landing-hero__lede"));
  const card = await box(page.locator(".feature-hub__card").first());
  expect(card.y - (lede.y + lede.height)).toBeGreaterThanOrEqual(16);
});

test("the features hub: no rule cuts between the introduction and the cards", async ({ page }) => {
  await mockApi(page, { signedIn: false });
  await page.goto("/features");
  const border = await page.locator(".feature-hero + .landing-section").evaluate((el) => getComputedStyle(el).borderTopWidth);
  expect(border).toBe("0px");
});

test("quests: an odd last scroll takes the whole row when the board shows two across", async ({ page }) => {
  test.skip((page.viewportSize()?.width ?? 0) < 900, "two across on wide screens");
  await mockApi(page);
  await page.goto("/quests");
  const items = page.locator("#qboard-daily ~ .qboard__list > li");
  await expect(items.first()).toBeVisible();
  await settle(page);
  const n = await items.count();
  test.skip(n < 3 || n % 2 === 0, "needs an odd number of quests");
  const first = await box(items.nth(0));
  const second = await box(items.nth(1));
  test.skip(Math.abs(first.y - second.y) > 2, "the board is one column here");
  const last = await box(items.nth(n - 1));
  expect(last.width).toBeGreaterThan(first.width * 1.8);
});
