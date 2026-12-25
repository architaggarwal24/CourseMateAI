import { test, expect } from "@playwright/test";
import { COURSE } from "./fixtures/api";
import { openPage } from "./helpers";
import { PAGES } from "./pages";

// Stage 5: Today in three rows (the next thing and where you left off; the day's numbers, your hero and courses; the
// drop zone), and a course page whose numbers and weak spots lead somewhere.
const by = (n: string) => PAGES.find((p) => p.name === n)!;

test("Today: review first, the day's two numbers in one column, the drop zone across the bottom", async ({ page }, info) => {
  test.skip(process.env.E2E_LOOK === "lamplight", "the Current look's Today; a room's Today is a desk (rooms.spec.ts, lamplight.spec.ts)");
  await openPage(page, by("today"));
  const review = (await page.getByRole("region", { name: "Review" }).boundingBox())!;
  const streak = (await page.getByRole("region", { name: "Streak" }).boundingBox())!;
  const quests = (await page.getByRole("region", { name: "Daily quests" }).boundingBox())!;
  const add = (await page.getByRole("region", { name: "Add" }).boundingBox())!;
  expect(streak.y).toBeGreaterThan(review.y);
  if (info.project.name === "mobile-360") expect(Math.abs(streak.y - quests.y)).toBeLessThan(2);   // side by side
  else expect(quests.y).toBeGreaterThan(streak.y + streak.height - 1);                           // stacked
  expect(add.y).toBeGreaterThan(quests.y);
  await page.screenshot({ path: `previews/stage-5-today-${info.project.name}.png` });
});

test("a course page: a weak concept opens a quiz on it, and the cards due open the review", async ({ page }, info) => {
  await openPage(page, by("study: course"));
  const overview = page.getByRole("region", { name: "Course overview" });
  const weak = overview.locator(".course-weak a").first();
  await expect(weak).toHaveAttribute("href", new RegExp(`/study\\?tab=quiz&doc=${COURSE.id}&topic=`));
  await expect(overview.getByRole("link", { name: /cards due: review them/ })).toHaveAttribute("href", `/study?tab=review&doc=${COURSE.id}`);
  await expect(overview.getByRole("link", { name: "Ask the course" })).toBeVisible();
  await page.screenshot({ path: `previews/stage-5-course-${info.project.name}.png` });
});
