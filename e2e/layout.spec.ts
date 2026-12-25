import { expect, test, type Locator } from "@playwright/test";
import { mockApi } from "./fixtures/api";
import { settle } from "./helpers";

// Layout slips a test in jsdom can't see: things that overlap, touch an edge or are cut off.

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

test("everything keeps clear of a phone's notch and home bar", async ({ page }) => {
  test.skip((page.viewportSize()?.width ?? 0) >= 768, "phones only");
  const TOP = 47, BOTTOM = 34;
  await mockApi(page);
  // what env(safe-area-inset-*) answers on such a phone, which no browser here emulates
  const notch = () => page.addStyleTag({ content: `:root { --safe-top: ${TOP}px !important; --safe-bottom: ${BOTTOM}px !important; }` });
  const height = page.viewportSize()!.height;
  await page.goto("/today");
  const greeting = page.getByRole("heading", { level: 1 });
  await expect(greeting).toBeVisible();
  await notch();
  await settle(page);
  expect((await box(greeting)).y).toBeGreaterThanOrEqual(TOP);                          // (a room's wall runs on under the notch)
  const link = await box(page.getByRole("navigation").getByRole("link").last());
  expect(link.y + link.height).toBeLessThanOrEqual(height - BOTTOM + 1);                // (the bar's hairline)
  await page.goto("/features");
  await notch();
  expect((await box(page.getByRole("banner").getByRole("link").first())).y).toBeGreaterThanOrEqual(TOP);
});

test("phone: the title of an account page shares its row with Sign out", async ({ page }) => {
  test.skip((page.viewportSize()?.width ?? 0) >= 768, "phones only");
  await mockApi(page);
  await page.goto("/account/settings");
  const title = await box(page.getByRole("heading", { name: "Settings", level: 1 })), out = await box(page.getByRole("button", { name: "Sign out" }));
  expect(out.y).toBeLessThan(title.y + title.height);
});

test("a skeleton waits 300 ms before it shows, reduced motion or not", async ({ page }) => {
  await mockApi(page, { signedIn: false });
  for (const reducedMotion of ["no-preference", "reduce"] as const) {
    await page.emulateMedia({ reducedMotion });
    await page.goto("/login");
    const [opacity, delay] = await page.evaluate(() => {
      const el = document.body.appendChild(Object.assign(document.createElement("div"), { className: "ui-skeleton" }));
      const s = getComputedStyle(el);
      return [s.opacity, s.animationDelay.split(", ")[0]];
    });
    expect(opacity).toBe("0");
    expect(delay).toBe("0.3s");
  }
});
