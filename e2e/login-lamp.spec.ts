// The lamp on the login page hangs beside the form, whatever the width: it once covered the heading on a narrow laptop.
import { expect, test } from "@playwright/test";
import { mockApi } from "./fixtures/api";

test("the lamp never covers the login form", async ({ page, isMobile }) => {
  test.skip(isMobile, "phones have no lamp here");
  await mockApi(page, { signedIn: false });
  await page.goto("/login");
  for (const [width, height] of [[1024, 768], [1100, 700], [1280, 720], [1366, 768], [1536, 864], [1920, 1080]]) {
    await page.setViewportSize({ width, height });
    const lamp = (await page.locator(".login__lamp svg").boundingBox())!;
    const heading = (await page.getByRole("heading", { name: "Welcome back" }).boundingBox())!;
    // (the words, not the headline's box, which is as wide as its column)
    const pitch = await page.locator(".login__headline").evaluate((h) => { const r = document.createRange(); r.selectNodeContents(h); const b = r.getBoundingClientRect(); return { x: b.x, y: b.y, width: b.width, height: b.height }; });
    for (const [name, b] of [["the form's heading", heading], ["the headline", pitch]] as const) {
      const over = lamp.x < b.x + b.width && b.x < lamp.x + lamp.width && lamp.y < b.y + b.height && b.y < lamp.y + lamp.height;
      expect(over, `${width}px: over ${name}`).toBe(false);
    }
  }
  await page.setViewportSize({ width: 1024, height: 768 });
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
});
