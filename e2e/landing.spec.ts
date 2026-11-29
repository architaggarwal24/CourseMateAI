import { test, expect } from "@playwright/test";
import { mockApi } from "./fixtures/api";

// Round 7 stage 2: a landing page for visitors, the app behind a login, and logging out lands back on it.
test("logged out: '/' is the landing page, and its buttons lead to sign-up and log-in", async ({ page }) => {
  await mockApi(page, { signedIn: false });
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/Your PDFs, turned into a tutor/);
  // the section links are in the top bar on wide screens (phones scroll the page instead)
  if ((page.viewportSize()?.width ?? 0) >= 900) await expect(page.getByRole("navigation", { name: "Sections" }).getByRole("link")).toHaveText(["How it works", "The game", "Features", "Free tools", "Plans", "FAQ"]);
  // "Features" is the features page itself (a crawlable link to it from every visit), the rest jump down this page
  if ((page.viewportSize()?.width ?? 0) >= 900) await expect(page.getByRole("navigation", { name: "Sections" }).getByRole("link", { name: "Features" })).toHaveAttribute("href", "/features");
  await expect(page.getByRole("heading", { name: "Start free. Upgrade when the exams get serious." })).toBeAttached();
  await expect(page.locator(".landing-plan")).toHaveCount(4);
  await page.getByRole("link", { name: "Start studying free" }).first().click();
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
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/turned into a tutor/);
});

/** Scroll a story step to the reading line: the middle of a wide screen, the lower part of a phone's (Story.tsx). */
const readStep = (page: import("@playwright/test").Page, n: number) =>
  page.locator(`[data-story-step="${n}"]`).evaluate((el) => {
    const r = el.getBoundingClientRect();
    const phone = window.innerWidth < 900;
    window.scrollBy(0, phone ? r.top - window.innerHeight * 0.75 : r.top + r.height / 2 - window.innerHeight * 0.55);
  });

// The scroll story: one PDF page becomes an answer, a quiz, flashcards and a boss fight. The picture follows the step
// being read, and the last step opens the portal onto the Hero area's pixel world.
test("the story follows the scroll, ends in a boss fight, and the steps are real text", async ({ page }) => {
  await mockApi(page, { signedIn: false });
  await page.goto("/");
  const story = page.locator(".story");
  await expect(story).toHaveAttribute("data-step", "1");
  await expect(page.getByRole("heading", { name: "Ask it anything" })).toBeAttached();
  for (const n of [2, 3, 4, 5]) {
    await readStep(page, n);
    await expect(story).toHaveAttribute("data-step", String(n));
  }
  await expect(page.locator(`[data-story-step="5"]`)).toHaveAttribute("aria-current", "step");
  // the fighters load once the story nears the end, and draw on a canvas
  await expect(page.locator(".sv-portal canvas")).toHaveCount(2);
});

test("reduced motion: the story still changes step, with nothing moving", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await mockApi(page, { signedIn: false });
  await page.goto("/");
  await readStep(page, 3);
  await expect(page.locator(".story")).toHaveAttribute("data-step", "3");
  const moving = await page.locator(".sv-quiz").evaluate((el) => parseFloat(getComputedStyle(el).transitionDuration));
  expect(moving).toBeLessThan(0.01);
});
