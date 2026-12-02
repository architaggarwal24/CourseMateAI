import { test, expect } from "@playwright/test";
import { openPage } from "./helpers";
import { PAGES } from "./pages";

// Lite mode (src/lib/lite.ts) and the slow-device check (PDF fix 31).
const by = (n: string) => PAGES.find((p) => p.name === n)!;

test("a weak device gets lite mode on its own: the Hero scene's decoration stands still, the app still works", async ({ page }, info) => {
  test.skip(info.project.name.startsWith("mobile"), "the Hero scene is on the side panel (desktop)");
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "deviceMemory", { get: () => 2 });
  });
  await openPage(page, by("play: quests"));
  await expect(page.locator("html")).toHaveClass(/(^|\s)lite(\s|$)/);
  const moving = await page.evaluate(() => [...document.querySelectorAll(".hscene *")]
    .filter((el) => getComputedStyle(el).animationName !== "none").length);
  expect(moving).toBe(0);
  await expect(page.getByRole("heading", { level: 1, name: "Quests" })).toBeAttached();
});

test("Settings: Lite mode On applies at once and survives a reload; Off removes it", async ({ page }) => {
  await openPage(page, by("account: settings"));
  const group = page.getByRole("group", { name: "Lite mode" });
  await expect(async () => {
    await group.getByRole("button", { name: "On" }).click();
    await expect(page.locator("html")).toHaveClass(/(^|\s)lite(\s|$)/, { timeout: 1000 });
  }).toPass();
  await page.reload();
  await expect(page.locator("html")).toHaveClass(/(^|\s)lite(\s|$)/);
  await page.getByRole("group", { name: "Lite mode" }).getByRole("button", { name: "Off" }).click();
  await expect(page.locator("html")).not.toHaveClass(/(^|\s)lite(\s|$)/);
});

test("a slow phone on a slow network (4x CPU, slow 3G): the landing page and Today are usable in time", async ({ page, browserName }, info) => {
  test.skip(browserName !== "chromium" || info.project.name !== "mobile-360", "CPU and network throttling need Chromium; one phone run is enough");
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  await cdp.send("Network.enable");
  await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 400, downloadThroughput: 500 * 1024 / 8 * 1.6, uploadThroughput: 500 * 1024 / 8 });
  for (const name of ["landing", "today"]) {
    const t0 = Date.now();
    await openPage(page, by(name));
    const ms = Date.now() - t0;
    console.log(`${name}: usable in ${ms} ms on a throttled phone`);
    expect(ms).toBeLessThan(20_000);
    const lcp = await page.evaluate(() => new Promise<number>((resolve) => {
      new PerformanceObserver((l) => { const e = l.getEntries(); resolve(e[e.length - 1]?.startTime ?? 0); }).observe({ type: "largest-contentful-paint", buffered: true });
      setTimeout(() => resolve(-1), 3000);
    }));
    console.log(`${name}: LCP ${Math.round(lcp)} ms`);
  }
  // the landing page's own footnote (src/lib/landing/measured.ts): from the request until a tap on the dock is answered
  const t0 = Date.now();
  await page.goto("/", { waitUntil: "commit" });
  const swatch = page.locator(".lp-dock__swatch").nth(1);
  await expect(async () => {
    await swatch.tap({ timeout: 2000 });
    await expect(swatch).toHaveAttribute("aria-checked", "true", { timeout: 100 });
  }).toPass({ timeout: 20_000, intervals: [50] });
  console.log(`landing: a tap answered ${Date.now() - t0} ms after the request`);
});
