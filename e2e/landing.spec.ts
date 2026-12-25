import { test, expect } from "@playwright/test";
import { mockApi } from "./fixtures/api";

// A landing page for visitors, the app behind a login, and logging out lands back on it.
test("logged out: '/' is the landing page, and its buttons lead to sign-up and log-in", async ({ page }) => {
  await mockApi(page, { signedIn: false });
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("CourseMateAI");
  // the section links are in the top bar on wide screens (phones scroll the page instead)
  if ((page.viewportSize()?.width ?? 0) >= 900) await expect(page.getByRole("navigation", { name: "Sections" }).getByRole("link")).toHaveText(["How it works", "The game", "Features", "Free tools", "Plans"]);
  // "Features" is the features page itself (a crawlable link to it from every visit), the rest jump down this page
  if ((page.viewportSize()?.width ?? 0) >= 900) await expect(page.getByRole("navigation", { name: "Sections" }).getByRole("link", { name: "Features" })).toHaveAttribute("href", "/features");
  // the plans are a spec table whose numbers come from the server's catalogue
  await expect(page.getByRole("rowheader", { name: "price" })).toBeAttached();
  await expect(page.getByRole("row", { name: /^price/ })).toContainText("₹149");
  await page.locator(".lp-dock").getByRole("link", { name: "Start free" }).click();
  await expect(page).toHaveURL(/\/login\?mode=register/);
  await expect(page.getByRole("heading", { name: "Your account", exact: true })).toBeVisible();
});

test("logged out: an app page sends you to log in, and back to it afterwards", async ({ page }) => {
  await mockApi(page, { signedIn: false });
  await page.goto("/study?tab=quiz");
  await expect(page).toHaveURL(/\/login\?next=%2Fstudy%3Ftab%3Dquiz/);
  await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
});

test("signed in: '/' goes straight to Today", async ({ page, context, baseURL }) => {
  await mockApi(page);
  await context.addCookies([{ name: "coursemate.session_token", value: "e2e", url: baseURL! }]);
  await page.goto("/");
  await expect(page).toHaveURL(/\/today$/);
});

test("log out lands on the landing page", async ({ page, context, baseURL }) => {
  await mockApi(page);
  await page.goto("/account");
  await page.route("**/api/v1/auth/logout", async (route) => {
    await context.clearCookies();
    await route.fulfill({ status: 200, contentType: "application/json", body: "{\"ok\":true}" });
  });
  await context.addCookies([{ name: "coursemate.session_token", value: "e2e", url: baseURL! }]);
  await page.getByRole("button", { name: /Sign out/ }).first().click();
  await expect(page).toHaveURL(baseURL!.replace(/\/$/, "") + "/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("CourseMateAI");
});

/** Scroll a dissection chapter to the reading line its observer watches: the middle of a wide screen, two thirds
 * down a phone's, below the pinned product (Dissection.tsx). */
const readChapter = (page: import("@playwright/test").Page, n: number) =>
  page.locator(`[data-chapter="${n}"]`).evaluate((el) => {
    const r = el.getBoundingClientRect();
    const line = window.innerWidth < 900 ? 0.68 : 0.5;
    window.scrollBy(0, r.top + r.height / 2 - window.innerHeight * line);
  });

// The dissection: the product stays pinned while three chapters pass; the chapter being read outlines its part.
test("the dissection follows the scroll, one outlined part at a time, and the chapters are text", async ({ page }) => {
  await mockApi(page, { signedIn: false });
  await page.goto("/");
  const dissect = page.locator(".lp-dissect");
  await expect(page.getByRole("heading", { name: "The answer shows its page" })).toBeAttached();
  for (const n of [1, 2, 0]) {
    await readChapter(page, n);
    await expect(dissect).toHaveAttribute("data-active", String(n));
    await expect(page.locator(`[data-chapter="${n}"]`)).toHaveAttribute("aria-current", "step");
    await expect(page.locator(".lp-dissect__part[data-on]")).toHaveCount(1);
  }
});

test("the dock: a swatch puts that champion on the phone, and the hero has one button", async ({ page }) => {
  await mockApi(page, { signedIn: false });
  await page.goto("/");
  const swatches = page.getByRole("radiogroup", { name: "Champion on the phone" }).getByRole("radio");
  await expect(swatches).toHaveCount(4);
  await expect(swatches.first()).toHaveAttribute("aria-checked", "true");
  await swatches.nth(2).click();
  await expect(swatches.nth(2)).toHaveAttribute("aria-checked", "true");
  await expect(swatches.first()).toHaveAttribute("aria-checked", "false");
  await expect(page.locator(".lp-hero").getByRole("link")).toHaveCount(1);
});

test("the plan choice sets the closing price", async ({ page }) => {
  await mockApi(page, { signedIn: false });
  await page.goto("/");
  const strip = page.locator(".lp-strip");
  await expect(strip.locator(".lp-strip__price")).toHaveText("Free");
  await strip.getByRole("radio", { name: "Sage" }).click();
  await expect(strip.locator(".lp-strip__price")).toHaveText(/₹299/);
  await expect(strip.getByRole("link")).toHaveText("Start free, then choose Sage");
});

test("reduced motion: the light does not sweep across the page", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await mockApi(page, { signedIn: false });
  await page.goto("/");
  const light = page.locator(".lp-hero__pool");
  await expect(light).toBeAttached();
  expect(await light.evaluate((el) => getComputedStyle(el).animationName)).toBe("none");
});
