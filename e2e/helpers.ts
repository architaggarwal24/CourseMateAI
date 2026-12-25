import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";
import { mockApi } from "./fixtures/api";
import type { PageCase } from "./pages";

/**
 * Wait until nothing is mid-animation (a dialog popping in, a toast sliding in, a panel fading in), so axe measures
 * what the user ends up seeing: a half-faded panel otherwise reads as low contrast on a slower machine. Endless
 * animations (pulses) are left running.
 */
export async function settle(page: Page) {
  await page.evaluate(async () => {
    const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
    const running = () => document.getAnimations().filter((x) => {
      const t = x.effect?.getComputedTiming();
      return x.playState === "running" && t && Number.isFinite(t.endTime as number);
    });
    // motion/react may start a fade a frame or two after mount, and some of it is written to inline styles each frame:
    // done once two checks in a row see no finite animation running and no inline opacity / transform changing.
    const sample = () => [...document.querySelectorAll<HTMLElement>("[style*='opacity'], [style*='transform']")]
      .map((el) => `${el.style.opacity}|${el.style.transform}|${getComputedStyle(el).opacity}`).join(";");
    const until = Date.now() + 4000;
    let last = "", quiet = 0;
    // An element motion is fading in still has an inline opacity below 1 (a staggered list waits on a delay first).
    const fading = () => [...document.querySelectorAll<HTMLElement>("[style*='opacity']")]
      .some((el) => el.style.opacity !== "" && Number(el.style.opacity) < 1 && el.getClientRects().length > 0);
    while (Date.now() < until && quiet < 2) {
      await sleep(100);
      const busy = running();
      if (busy.length) { quiet = 0; await Promise.race([Promise.all(busy.map((x) => x.finished.catch(() => {}))), sleep(1500)]); continue; }
      if (fading()) { quiet = 0; continue; }
      const now = sample();
      quiet = now === last ? quiet + 1 : 0;
      last = now;
    }
  });
}

/** Opens a screen with the API mocked and waits until it has rendered (and settled). */
export async function openPage(page: Page, c: PageCase) {
  const mock = await mockApi(page, { signedIn: c.auth });
  await page.goto(c.path);
  if (c.before) {
    await page.getByRole("button", { name: /Sign up/ }).click();
    if (c.before === "register-step-2") {
      await page.getByLabel("Full name").fill("Alice Example");
      await page.getByLabel("Username").fill("alice");
      await page.getByLabel("Email").fill("alice@example.com");
      await page.getByLabel("Password", { exact: true }).fill("correct-horse-1");
      await page.getByLabel("Confirm password").fill("correct-horse-1");
      await page.getByRole("checkbox", { name: /I'm 12 or older/ }).check();
      await page.getByRole("button", { name: "Create account", exact: true }).click();
    }
  }
  await page.locator(c.ready).first().waitFor({ state: "visible" });
  await page.waitForLoadState("networkidle");
  // let enter animations finish before measuring contrast or sizes: a fixed wait was too short on a slower machine
  // (a Windows run measured the exam setup mid-entrance, every control at half size)
  await page.waitForTimeout(300);
  await settle(page);
  return mock;
}

/**
 * Open a Study tool by name: from the tool bar on a wide screen, or, on a phone, from the sheet that the
 * open tool's button brings up.
 */
export async function pickTool(page: Page, name: string) {
  const sheetButton = page.getByRole("button", { name: /:\s*change tool/ });
  // one of the two is on screen once Study has rendered; isVisible() alone does not wait for that
  await sheetButton.or(page.getByRole("navigation", { name: "Study tools" })).first().waitFor();
  if (await sheetButton.isVisible()) {
    await sheetButton.click();
    const sheet = page.getByRole("dialog", { name: "Study tools" });
    await sheet.getByRole("link", { name: new RegExp(`^${name}`) }).click();
    await sheet.waitFor({ state: "hidden" });
    return;
  }
  await page.getByRole("navigation", { name: "Study tools" }).getByRole("link", { name: new RegExp(`^${name}`) }).click();
}

/** No serious or critical accessibility problem on the page as it now stands. */
export async function axeClean(page: Page, label: string) {
  await settle(page);
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"]).analyze();
  const blocking = violations.filter((v) => v.impact === "serious" || v.impact === "critical")
    .map((v) => `${v.id} (${v.impact}): ${v.help}\n  ${v.nodes.slice(0, 6).map((n) => `${n.target.join(" ")}: ${n.any[0]?.message ?? n.all[0]?.message ?? n.none[0]?.message ?? ""}`).join("\n  ")}`);
  expect(blocking.join("\n"), `axe on ${label}`).toBe("");
}

/** The controls on the page that a finger could miss: smaller than 44x44px. */
export async function tooSmall(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const selector = 'a[href], button, input:not([type=hidden]), select, textarea, summary, [role=button], [role=tab], [role=link], [role=checkbox], [role=switch], [tabindex]:not([tabindex="-1"])';
    const out: string[] = [];
    for (const el of Array.from(document.querySelectorAll<HTMLElement>(selector))) {
      const style = getComputedStyle(el);
      const box = el.getBoundingClientRect();
      if (box.width === 0 || box.height === 0 || style.visibility === "hidden" || style.display === "none") continue;
      if (el.closest("[aria-hidden='true']") || el.classList.contains("skip-link")) continue;
      if (style.display === "inline" && el.tagName === "A") continue;                // a link inside a sentence
      if (el.tagName === "DIV" && el.scrollHeight > el.clientHeight) continue;         // a focusable scroll region, not a control
      // A checkbox / switch / radio is hit through its label: the label counts.
      const hit = el instanceof HTMLInputElement && (el.type === "checkbox" || el.type === "radio") && el.labels?.[0] ? el.labels[0].getBoundingClientRect() : box;
      if (hit.width < 44 - 0.5 || hit.height < 44 - 0.5) {
        out.push(`<${el.tagName.toLowerCase()} class="${String(el.className).slice(0, 60)}"> ${Math.round(hit.width)}x${Math.round(hit.height)} "${(el.getAttribute("aria-label") || el.textContent || "").trim().slice(0, 30)}"`);
      }
    }
    return out;
  });
}
