import { test, expect } from "@playwright/test";
import { openPage } from "./helpers";
import { PAGES } from "./pages";

// Stage 8: each play page names itself with one level-1 heading, and on a phone the six Champion commands are all in
// view (two rows of three) instead of a strip that hides half of them.
const by = (n: string) => PAGES.find((p) => p.name === n)!;

for (const [name, title] of [["play: quests", "Quests"], ["play: arena", "Arena"], ["play: bestiary", "Bestiary"], ["play: shop", "Champion: Shop"]] as const) {
  test(`${name}: one level-1 heading, "${title}"`, async ({ page }) => {
    await openPage(page, by(name));
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
  });
}

test("Champion's commands are all in view", async ({ page }, info) => {
  await openPage(page, by("play: shop"));
  const tabs = page.getByRole("navigation", { name: "Champion" }).getByRole("link");
  await expect(tabs).toHaveCount(6);
  const width = page.viewportSize()!.width;
  for (const box of await Promise.all((await tabs.all()).map((t) => t.boundingBox()))) {
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(width);
    expect(box!.height).toBeGreaterThanOrEqual(43.5);
  }
  await page.screenshot({ path: `previews/stage-8-champion-tabs-${info.project.name}.png` });
});

// Security run 7: a bare link to /arena?invasion=1 (from anywhere) asks before it starts a battle.
test("a link alone does not start the invasion", async ({ page }) => {
  let started = false;
  page.on("request", (r) => { if (r.method() === "POST" && /\/api\/v1\/arena\/battles$/.test(r.url())) started = true; });
  await openPage(page, { ...by("play: arena"), path: "/arena?invasion=1&doc=s1" });
  await expect(page.getByRole("heading", { name: "This week's invasion" })).toBeVisible();
  expect(started).toBe(false);
});
