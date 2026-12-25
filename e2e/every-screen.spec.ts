import { test, expect } from "@playwright/test";
import { openPage, tooSmall } from "./helpers";
import { PAGES } from "./pages";

// Every screen fits its window (nothing scrolls sideways on a phone or a laptop), every control on a phone can be hit
// with a finger, and opening the screen logs no error to the console and no failed request.
for (const c of PAGES) {
  test(`${c.name}: fits the window, no console errors`, async ({ page }, info) => {
    const errors: string[] = [];
    page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
    page.on("pageerror", (e) => errors.push(String(e)));
    // A signed-out visitor's "who am I?" check answers 401 on purpose, and the browser logs that as an error. Every
    // other failed request counts.
    const failed: string[] = [];
    page.on("response", (r) => { if (r.status() >= 400 && !(r.status() === 401 && /\/api\/v1\/auth\/me$/.test(new URL(r.url()).pathname))) failed.push(`${r.status()} ${r.url()}`); });
    await openPage(page, c);
    await page.waitForTimeout(300);
    const { scroll, width, wide } = await page.evaluate(() => {
      const width = document.documentElement.clientWidth;
      const wide = [...document.querySelectorAll<HTMLElement>("body *")]
        .filter((el) => {
          const r = el.getBoundingClientRect();
          if (r.width === 0 || r.height === 0 || r.right <= width + 1) return false;
          // inside a box that scrolls or clips sideways on purpose (tab strips, tables, code)
          for (let p = el.parentElement; p; p = p.parentElement) {
            const o = getComputedStyle(p).overflowX;
            if (o === "auto" || o === "scroll" || o === "hidden" || o === "clip") return false;
          }
          return getComputedStyle(el).position !== "fixed";
        })
        .slice(0, 5).map((el) => `${el.tagName.toLowerCase()}.${[...el.classList].join(".")}`);
      return { scroll: document.documentElement.scrollWidth, width, wide };
    });
    expect(wide, "elements past the right edge").toEqual([]);
    expect(scroll).toBeLessThanOrEqual(width);
    if (info.project.name === "mobile-360") expect((await tooSmall(page)).join("\n"), "controls smaller than 44x44px").toBe("");
    expect(failed, "failed requests").toEqual([]);
    // ERR_NO_BUFFER_SPACE is Windows running out of socket buffers under four parallel browsers, not the page
    expect(errors.filter((e) => !/Download the React DevTools|\[Fast Refresh\]|status of 401|ERR_NO_BUFFER_SPACE/.test(e))).toEqual([]);
  });
}

// Every account page's title starts at the same left edge, Session history included.
test("account titles share one left edge", async ({ page }) => {
  const xs: number[] = [];
  for (const name of ["account: plan & usage", "account: settings", "account: history", "account: trash", "account: security", "account: admin"]) {
    await openPage(page, PAGES.find((p) => p.name === name)!);
    xs.push((await page.getByRole("heading", { level: 1 }).first().boundingBox())!.x);
  }
  // within a few pixels: the pages that scroll as a whole give up the scrollbar's width, which moves their centre
  for (const x of xs) expect(Math.abs(x - xs[0])).toBeLessThanOrEqual(5);
});

// On a phone, the empty chat shows its suggested questions above the composer, not under it.
test("empty chat: the suggestions fit above the composer", async ({ page }) => {
  await openPage(page, PAGES.find((p) => p.name === "study: chat")!);
  const prompts = page.locator(".study-prompt");
  await expect(prompts.first()).toBeVisible();
  const box = (await prompts.nth(1).boundingBox())!;
  const scroller = (await page.getByTestId("chat-scroll").boundingBox())!;
  expect(box.y + box.height).toBeLessThanOrEqual(scroller.y + scroller.height + 1);
});
