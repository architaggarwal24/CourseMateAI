import { test, expect } from "@playwright/test";
import { openPage, pickTool } from "./helpers";
import { PAGES } from "./pages";

// Stage 6: the study tools share one setup card, one count control and one prompt tile. On a phone a slider keeps a
// 44px touch target but draws a thin track.
const by = (n: string) => PAGES.find((p) => p.name === n)!;

test("the quiz, flashcards and exam setups sit in the same card", async ({ page }, info) => {
  await openPage(page, by("study: quiz"));
  await expect(page.locator("form.study-card")).toBeVisible();
  await expect(page.getByRole("button", { name: "More questions" })).toBeVisible();
  await pickTool(page, "Flashcards");
  await expect(page.locator("form.study-card, .study-card").first()).toBeVisible();
  await expect(page.getByRole("button", { name: "More cards" })).toBeVisible();
  await pickTool(page, "Exam");
  const card = page.locator(".exam-setup.study-card");
  await expect(card).toBeVisible();
  await expect(card.getByRole("button", { name: "Start exam" })).toBeVisible();   // the summary row is inside the card
  await page.screenshot({ path: `previews/stage-6-exam-${info.project.name}.png` });
});

test("a slider on a phone: a 44px target, a thin track", async ({ page }, info) => {
  test.skip(info.project.name !== "mobile-360", "touch sizing is for phones");
  await openPage(page, by("study: flashcards"));
  const slider = page.getByLabel("Cards", { exact: true });
  const box = (await slider.boundingBox())!;
  expect(box.height).toBeGreaterThanOrEqual(43.5);
  const clip = await slider.evaluate((el) => getComputedStyle(el).backgroundClip);
  expect(clip).toBe("content-box");
  await page.screenshot({ path: `previews/stage-6-flashcards-${info.project.name}.png` });
});

test("prompt tiles do not jump on hover", async ({ page }, info) => {
  test.skip(info.project.name === "mobile-360", "no hover on phones");
  await openPage(page, by("study: quiz"));
  const tile = page.locator(".study-prompt").first();
  await tile.scrollIntoViewIfNeeded();                                     // hovering scrolls to it; that is not the jump meant here
  const before = (await tile.boundingBox())!;
  await tile.hover();
  await page.waitForTimeout(300);
  const after = (await tile.boundingBox())!;
  expect(Math.abs(after.y - before.y)).toBeLessThan(0.5);
});
