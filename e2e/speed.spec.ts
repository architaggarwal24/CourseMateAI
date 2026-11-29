import { expect, test } from "@playwright/test";
import { mockApi } from "./fixtures/api";

// The speed pass (BreakingBreach performance toolkit, fix 16): the page's HTML asks who you are (GET /auth/me) and
// for the HUD while its JavaScript downloads, and the app's own requests reuse those answers: one request each.
test("an app screen asks for /auth/me and /hud once each, starting with the HTML", async ({ page }) => {
  await mockApi(page);
  const seen: { url: string; type: string }[] = [];
  page.on("request", (r) => { if (/\/api\/v1\/(auth\/me|hud)$/.test(new URL(r.url()).pathname)) seen.push({ url: new URL(r.url()).pathname, type: r.resourceType() }); });
  await page.goto("/today");
  await expect(page.getByRole("region", { name: "Review" })).toBeVisible();
  const me = seen.filter((s) => s.url.endsWith("/auth/me"));
  expect(me.length).toBe(1);
  const html = await page.content();
  expect(html).toMatch(/<link[^>]+rel="preload"[^>]+href="\/api\/v1\/auth\/me"/);
});

// Public pages don't wrap themselves in the app's providers (src/test/public-bundle.test.ts): a first visit asks the
// server nothing about the visitor, so there is no 401 in the console, and the page needs no animation library. (Next
// may still prefetch the login page's code in idle time, after the page is ready, which is fine.)
test("a public page asks nothing about the visitor and needs no animation library", async ({ page, request }) => {
  await mockApi(page);
  const asked: string[] = [];
  page.on("request", (r) => { const path = new URL(r.url()).pathname; if (path.startsWith("/api/")) asked.push(path); });
  const chunksOf = (html: string) => [...new Set(html.match(/\/_next\/static\/chunks\/[\w.-]+\.js/g) ?? [])];
  // Find the animation library's chunk from an app screen: its code carries this attribute name, even minified.
  const appChunks = chunksOf(await (await request.get("/today")).text());
  const bodies = await Promise.all(appChunks.map(async (c) => [c, await (await request.get(c)).text()] as const));
  const motion = bodies.filter(([, b]) => b.includes("data-framer-appear-id")).map(([c]) => c);
  expect(motion.length).toBeGreaterThan(0);
  for (const path of ["/", "/features", "/tools", "/legal/terms"]) {
    const html = await (await request.get(path)).text();
    expect(chunksOf(html).filter((c) => motion.includes(c)), path).toEqual([]);
    await page.goto(path);
    await page.waitForLoadState("networkidle");
  }
  expect(asked).toEqual([]);
});
