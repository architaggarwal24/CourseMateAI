// Lamplight (DESIGN.md): Today as a room, end to end on a desktop and a phone, with the same data and actions as the
// Current look: review, focus timer, radio, plant, upload, the way to every screen, and switching back.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { mockApi } from "./fixtures/api";
import { settle } from "./helpers";

async function open(page: Page, prefs: Record<string, unknown> = {}, before?: () => Promise<unknown>) {
  const errors: string[] = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript((p) => {
    if (!sessionStorage.getItem("seeded")) { localStorage.setItem("cmai_appearance", JSON.stringify({ look: "lamplight", ...p })); sessionStorage.setItem("seeded", "1"); }
  }, prefs);
  const mock = await mockApi(page);
  await before?.();
  await page.goto("/today");
  await expect(page.getByRole("button", { name: "Show answer" })).toBeVisible();
  await expect(page.locator(".room[data-waking]")).toHaveCount(0);
  return { errors, mock };
}
const review = (page: Page) => page.getByRole("region", { name: /^Review/ });

test("the day is all there, with no error and no sideways scroll, and passes axe", async ({ page }) => {
  const { errors, mock } = await open(page);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/^Good (morning|afternoon|evening), Alice$/);
  await expect(page.locator(".side, .bottom")).toHaveCount(0);
  const nav = page.getByRole("navigation", { name: "Main" });
  for (const name of [/^Today/, /^Study/, /^Review/, /^Hero/, /^Me/]) await expect(nav.getByRole("link", { name })).toBeVisible();
  await expect(page.getByRole("region", { name: "Today's quests" }).getByRole("listitem")).toHaveCount(3);
  await expect(page.getByRole("link", { name: /Life sciences.*2 PDFs/ })).toHaveAttribute("href", /tab=overview&doc=course-1/);
  await expect(page.getByRole("button", { name: "Add files to Life sciences" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Level 7 hero" })).toContainText("320 coins");
  await expect(page.getByRole("link", { name: /Your champion, level 7/ })).toBeVisible();
  await settle(page);
  const widths = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
  expect(widths[0]).toBeLessThanOrEqual(widths[1]);
  const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
  expect(errors).toEqual([]);
  expect(mock.unanswered).toEqual([]);
});

test("a card is turned and stamped on the desk, by pointer and then by keyboard; the count and the badge follow", async ({ page }) => {
  await open(page);
  const nav = page.getByRole("navigation", { name: "Main" });
  await expect(nav.getByTestId("review-badge")).toContainText("2");
  await page.getByRole("button", { name: "Show answer" }).click();
  const stamps = page.getByRole("group", { name: "How well did you know it?" });
  await expect(stamps.getByRole("button")).toHaveCount(4);
  // turning the card brings the stamps clear of the dock, on a phone too
  await expect.poll(async () => { const s = (await stamps.boundingBox())!, d = (await page.locator(".room-dock").boundingBox())!; return s.y + s.height <= d.y; }).toBe(true);
  const sent = page.waitForRequest((r) => r.url().endsWith("/review/grade"));
  await stamps.getByRole("button", { name: /^Good/ }).click();
  expect((await sent).postDataJSON()).toMatchObject({ rating: 3 });
  await expect(nav.getByTestId("review-badge")).toContainText("1");
  // the focus stayed with the deck: Enter turns the next card, 1 stamps it Again
  const show = page.getByRole("button", { name: "Show answer" });
  await expect(show).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(stamps.getByRole("button", { name: /^Good/ })).toBeFocused();
  await page.keyboard.press("1");
  await expect(review(page)).toContainText("You're done for today");
  await expect(review(page)).toContainText("2 cards stamped: 1 Again, 1 Good.");
  await expect(page.getByText("Today's reviews are done")).toBeVisible();
  await expect(nav.getByTestId("review-badge")).toHaveCount(0);
});

test("a grade that isn't saved puts the card back and says why", async ({ page }) => {
  await open(page, {}, () => page.route("**/api/v1/review/grade", (r) => r.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: { code: "internal", message: "Something broke on our side." } }) })));
  await page.getByRole("button", { name: "Show answer" }).click();
  await page.getByRole("button", { name: /^Easy/ }).click();
  await expect(page.getByLabel("Notifications").getByText(/Something broke/)).toBeVisible();
  await settle(page);
  await expect(page.getByRole("group", { name: "How well did you know it?" })).toBeVisible();
  await expect(page.locator(".room-card")).toHaveCSS("opacity", "1");
  await expect(page.locator(".room-mark")).toHaveCount(0);
});

test("the dial starts, pauses, turns and stops the focus clock; the radio plays on its own", async ({ page }) => {
  await open(page);
  const dial = page.getByRole("slider", { name: "Focus timer" });
  await dial.focus();
  await page.keyboard.press("ArrowRight");
  await expect(dial).toHaveAttribute("aria-valuetext", /^5 minutes of focus left$/);
  await page.keyboard.press("ArrowRight");
  await expect(dial).toHaveAttribute("aria-valuetext", /^10 minutes of focus left$/);
  await page.keyboard.press(" ");
  await expect(dial).toHaveAttribute("aria-valuetext", /paused$/);
  await expect(page.getByRole("button", { name: /^Volume:/ })).toHaveCount(0);       // no knob on a radio that is off
  await page.getByRole("button", { name: "Radio, off. Change station" }).click();
  await expect(page.getByRole("button", { name: "Radio, rain. Change station" })).toBeVisible();
  await expect(page.locator(".room-rain")).toHaveCount(1);
  await page.getByRole("button", { name: "Volume: high. Change volume" }).click();   // its knob: low, medium, high
  await expect(page.getByRole("button", { name: "Volume: low. Change volume" })).toBeVisible();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("cmai_appearance")!).ambientVolume)).toBe(1);
  await dial.focus();
  await page.keyboard.press("Escape");
  await expect(dial).toHaveAttribute("aria-valuetext", /^Off/);
  await expect(page.getByRole("button", { name: "Radio, rain. Change station" })).toBeVisible();
  // turned by hand: a quarter of the way round is 15 minutes
  const b = (await dial.boundingBox())!, cx = b.x + b.width / 2, cy = b.y + b.height / 2, r = b.width * 0.36;
  await page.mouse.move(cx, cy - r); await page.mouse.down();
  for (let a = 5; a <= 90; a += 5) await page.mouse.move(cx + r * Math.sin((a * Math.PI) / 180), cy - r * Math.cos((a * Math.PI) / 180));
  await page.mouse.up();
  await expect(dial).toHaveAttribute("aria-valuetext", /^15 minutes of focus left$/);
  // the clock comes along to Study, in its bar
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: /^Study/ }).click();
  await expect(page.getByRole("region", { name: "Focus mode" }).getByRole("timer")).toHaveText(/^14:5\d$/);
});

test("reduced motion and Lite mode: a still light, a solid dock, and everything still works", async ({ page }) => {
  await open(page, { reduceAnimations: true, lite: "on" });
  await expect(page.locator(".room-dock")).toHaveCSS("backdrop-filter", "none");
  const at = () => page.locator("canvas[data-light='pool']").evaluate((c) => (c as HTMLElement).style.transform);
  const before = await at();
  await page.mouse.move(40, 40); await page.mouse.move(900, 500);
  await page.waitForTimeout(200);
  expect(await at()).toBe(before);
  await page.getByRole("button", { name: "Show answer" }).click();
  await page.getByRole("button", { name: /^Hard/ }).click();
  await expect(review(page)).toContainText("1 card due");
});

test("the lamp follows the mouse, and the chain switches it off", async ({ page, isMobile }) => {
  test.skip(isMobile, "a mouse");
  await open(page);
  const x = () => page.locator("canvas[data-light='pool']").evaluate((c) => new DOMMatrix(getComputedStyle(c).transform).e + c.clientWidth / 2);
  await page.mouse.move(1000, 420);
  await expect.poll(x).toBeGreaterThan(980);
  await page.mouse.move(200, 420);
  await expect.poll(x).toBeLessThan(220);
  const lamp = page.getByRole("button", { name: "Desk lamp" });
  await expect(lamp).toHaveAttribute("aria-pressed", "true");
  await page.locator(".room-lamp__chain").click();
  await expect(lamp).toHaveAttribute("aria-pressed", "false");
});

test("Settings switches the look at once, keeps it, and saving the text size does not lose it", async ({ page }) => {
  await open(page, { theme: "dark", accent: "teal" });
  await page.goto("/account/settings");
  const looks = page.getByRole("radiogroup", { name: "Look" });
  await expect(looks.getByRole("radio", { name: /^Lamplight/ })).toHaveAttribute("aria-checked", "true");
  await page.getByRole("button", { name: "Apply appearance" }).click();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("cmai_appearance")!))).toMatchObject({ look: "lamplight", theme: "dark", accent: "teal", fontSize: "normal" });
  await looks.getByRole("radio", { name: /^Lamplight/ }).focus();
  await page.keyboard.press("ArrowLeft");
  await expect(page.locator("html")).not.toHaveAttribute("data-look", /./);
  await page.goto("/today");
  await expect(page.getByRole("link", { name: "Start review" })).toBeVisible();
  await expect(page.locator(".room")).toHaveCount(0);
});
