// The script rules (scripts/csp.mjs): a page runs its own scripts and refuses any other, so text that slips into a page
// as markup can't run. Needs a real build (npm run build writes the rules).
import { expect, test } from "@playwright/test";
import { mockApi } from "./fixtures/api";

for (const [path, signedIn] of [["/", false], ["/login", false], ["/tools/ai-flashcard-maker", false], ["/legal/terms", false], ["/today", true], ["/study?tab=chat&doc=doc-1", true], ["/account/settings", true]] as const) {
  test(`${path}: its own scripts run, an injected one doesn't`, async ({ page }) => {
    await page.addInitScript(() => {
      const w = window as unknown as { refused: string[] }; w.refused = [];
      document.addEventListener("securitypolicyviolation", (e) => w.refused.push(`${e.effectiveDirective} ${e.blockedURI}`));
    });
    await mockApi(page, { signedIn });
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    const refused = () => page.evaluate(() => (window as unknown as { refused: string[] }).refused);
    expect(await refused()).toEqual([]);

    await page.evaluate(() => {
      const box = document.createElement("div");
      box.innerHTML = `<img src="data:," onerror="window.hacked = 1">`;
      document.body.append(box);
      const inline = document.createElement("script"); inline.textContent = "window.hacked = 2"; document.body.append(inline);
      const far = document.createElement("script"); far.src = "https://evil.example/x.js"; document.body.append(far);
    });
    await expect.poll(async () => (await refused()).sort()).toEqual(["script-src-attr inline", "script-src-elem https://evil.example/x.js", "script-src-elem inline"]);
    expect(await page.evaluate(() => (window as unknown as { hacked?: number }).hacked)).toBeUndefined();
  });
}
