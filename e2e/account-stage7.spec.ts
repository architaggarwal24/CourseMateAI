import { test, expect } from "@playwright/test";
import { openPage } from "./helpers";
import { PAGES } from "./pages";

// Stage 7: every account page shares one frame (width, gutters, title), and on a phone Sign out shrinks to its icon
// so the section tabs keep the room.
const by = (n: string) => PAGES.find((p) => p.name === n)!;
const FRAMED = ["account", "account: plan & usage", "account: trash", "account: security", "account: admin"];

test("account pages share one frame", async ({ page }, info) => {
  const lefts: number[] = [];
  for (const name of FRAMED) {
    await openPage(page, by(name));
    const frame = page.locator(".acct-page").first();
    await expect(frame).toBeVisible();
    lefts.push((await frame.boundingBox())!.x);
  }
  // the same left edge on every page (within a pixel), so moving between tabs does not shift the content
  for (const x of lefts) expect(Math.abs(x - lefts[0])).toBeLessThan(1.5);
  await page.screenshot({ path: `previews/stage-7-admin-${info.project.name}.png` });
});

test("Sign out: named for screen readers, only its icon on a phone", async ({ page }, info) => {
  await openPage(page, by("account"));
  const out = page.getByRole("button", { name: "Sign out" });
  await expect(out).toBeVisible();
  const width = (await out.boundingBox())!.width;
  if (info.project.name === "mobile-360") expect(width).toBeLessThan(48);
  else await expect(out).toContainText("Sign out");
  await page.screenshot({ path: `previews/stage-7-profile-${info.project.name}.png` });
});
