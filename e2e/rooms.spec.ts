// The room looks beyond Today (DESIGN.md): who starts with which, the working screens in a room (stamps, bell,
// highlighters, dock, focus bar), and Custom's studio: options, undo, share codes, stickers, Tiles.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { mockApi } from "./fixtures/api";
import { settle, tooSmall } from "./helpers";

const ARCHIT = "CM-0-4-3-1-2-4-1-1-1-0-e9e4d6-c7452f-100-87";
const wear = (page: Page, look: string, room?: object) => page.addInitScript(([l, r]) => {
  if (sessionStorage.getItem("seeded")) return;
  sessionStorage.setItem("seeded", "1");
  localStorage.setItem("cmai_appearance", JSON.stringify({ look: l })); localStorage.setItem("cmai_lamp_day", "x");
  if (r) localStorage.setItem("cmai_room", r);
}, [look, room ? JSON.stringify(room) : ""]);
const axe = async (page: Page) => (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`);
const wide = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const studio = (page: Page) => page.getByRole("complementary", { name: "Room studio" });

test("somebody new starts in Lamplight and stays there; a browser that knows the app keeps Current", async ({ browser, baseURL }) => {
  for (const [before, look] of [[null, "lamplight"], ["cmai_metadata", undefined]] as const) {
    const page = await (await browser.newContext({ baseURL })).newPage();
    await page.addInitScript((key) => { if (key) localStorage.setItem(key, "[]"); if (!localStorage.getItem("cmai_appearance")) sessionStorage.setItem("fresh", "1"); }, before);
    await page.goto("/");
    expect(await page.evaluate(() => document.documentElement.dataset.look)).toBe(look);
    await page.goto("/login");
    expect(await page.evaluate(() => [document.documentElement.dataset.look, JSON.parse(localStorage.getItem("cmai_appearance")!).look])).toEqual([look, look ?? "current"]);
    await page.context().close();
  }
});

test("Review in a room: the grade is a rubber stamp, by pointer and by key, and a card that isn't saved comes back", async ({ page }) => {
  await wear(page, "lamplight");
  await mockApi(page);
  await page.goto("/study?tab=review&doc=doc-1");
  const card = page.getByTestId("review-card");
  await expect(card).toHaveCSS("opacity", "1");
  await page.getByRole("button", { name: "Show answer" }).click();
  const stamps = page.getByRole("group", { name: "How well did you know it?" });
  await settle(page);
  expect(await axe(page)).toEqual([]);
  const sent = page.waitForRequest((r) => r.url().endsWith("/review/grade"));
  await stamps.getByRole("button", { name: /^Good/ }).click();
  expect((await sent).postDataJSON()).toMatchObject({ rating: 3 });
  await expect(card).toContainText("What does osmosis move across a membrane?");
  await settle(page);
  await expect(card).toHaveCSS("opacity", "1");
  await page.route("**/api/v1/review/grade", (r) => r.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: { code: "internal", message: "Something broke on our side." } }) }));
  await page.keyboard.press("Space");
  await expect(stamps).toBeVisible();
  await page.keyboard.press("1");
  await expect(page.getByLabel("Notifications").getByText(/Something broke/)).toBeVisible();
  await settle(page);
  await expect(card).toBeInViewport();
  await expect(page.locator(".room-mark")).toHaveCount(0);
});

test("Chat in a room: the bell sends, an answer can be highlighted, and the pens ask, quiz and make cards", async ({ page, isMobile }) => {
  await wear(page, "lamplight");
  await mockApi(page);
  const asked: string[] = [];
  await page.route("**/api/v1/chat/stream", (r) => {
    asked.push(r.request().postDataJSON().question ?? r.request().postDataJSON().message);
    return r.fulfill({ status: 200, contentType: "text/event-stream", body: `event: token\ndata: ${JSON.stringify({ text: "Most ATP is made by mitochondria." })}\n\nevent: sources\ndata: ${JSON.stringify({ mode: "chat", sources: [], citations: [], blocked: false, needs_clarification: false, rewards: null })}\n\n` });
  });
  await page.goto("/study?tab=chat&doc=doc-1");
  await page.getByRole("textbox", { name: "Message" }).fill("Where is ATP made?");
  await expect(page.locator(".room-bell")).toBeVisible();
  await page.getByRole("button", { name: "Send" }).click();
  const answer = page.locator(".chat-ai__body p").first();
  await expect(answer).toContainText("mitochondria");
  const select = () => answer.evaluate((p) => { const r = document.createRange(); r.selectNodeContents(p); const s = getSelection()!; s.removeAllRanges(); s.addRange(r); });
  await select();
  const pens = page.getByRole("toolbar", { name: "Highlighters" });
  await expect(pens.getByRole("button")).toHaveText(["Explain it", "Quiz me on it", "Make cards"]);
  const box = (await pens.boundingBox())!, w = page.viewportSize()!.width;
  expect(box.x).toBeGreaterThanOrEqual(0); expect(box.x + box.width).toBeLessThanOrEqual(w);
  await pens.getByRole("button", { name: "Explain it" }).click();
  await expect.poll(() => asked.length).toBe(2);
  expect(asked[1]).toBe('Explain this: "Most ATP is made by mitochondria."');
  await expect(pens).toHaveCount(0);
  if (isMobile) return;
  await expect(page.getByRole("button", { name: "Send" })).toBeVisible();
  await select();
  await pens.getByRole("button", { name: "Quiz me on it" }).click();
  await expect(page).toHaveURL(/tab=quiz&doc=doc-1&topic=Most(%20|\+)ATP/);
});

test("the studio: build a room, undo, share it, and every change is kept", async ({ page, isMobile }) => {
  const errors: string[] = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push(e.message));
  await wear(page, "lamplight");
  await mockApi(page);
  await page.goto("/account/settings");
  await page.getByRole("button", { name: "Build a room" }).click();
  await expect(page).toHaveURL(/\/today$/);
  await expect(studio(page)).toBeVisible();
  await settle(page);
  expect(await wide(page)).toBeLessThanOrEqual(0);
  expect(await axe(page)).toEqual([]);
  const html = page.locator("html"), tab = (name: string) => studio(page).getByRole("button", { name, exact: true }).first().click();

  // a friend's code: the owner's own room
  await studio(page).getByLabel("A friend's code").fill("CM-nonsense");
  await studio(page).getByRole("button", { name: "Use it" }).click();
  await expect(studio(page).getByRole("status")).toContainText("That code doesn't work");
  await studio(page).getByLabel("A friend's code").fill(ARCHIT);
  await studio(page).getByRole("button", { name: "Use it" }).click();
  await expect(html).toHaveAttribute("data-desk", "felt");
  await expect(html).toHaveAttribute("data-paper", "ruled");
  await expect(studio(page).locator(".studio__code")).toHaveText(ARCHIT);

  // one change, and back
  await tab("Room");
  await studio(page).getByRole("button", { name: "Cork" }).click();
  await expect(html).toHaveAttribute("data-desk", "cork");
  await tab("Start");
  await studio(page).getByRole("button", { name: "Undo" }).click();
  await expect(html).toHaveAttribute("data-desk", "felt");

  // things and stickers
  await tab("Things");
  await studio(page).getByRole("button", { name: "Champion" }).click();
  await expect(page.getByRole("link", { name: /Your champion/ })).toBeAttached();
  await studio(page).getByRole("button", { name: "Add a star sticker" }).click();
  const star = page.getByRole("button", { name: /^star sticker, 1 of 1/ });
  await expect(star).toHaveAttribute("aria-pressed", "true");
  const at = () => page.evaluate(() => JSON.parse(localStorage.getItem("cmai_room")!).stickers[0]);
  const was = await at();
  await star.focus();
  await page.keyboard.press("ArrowRight");
  expect((await at()).x).toBeCloseTo(was.x + 1, 5);
  await studio(page).getByRole("button", { name: "Close the studio" }).click();
  await expect(studio(page)).toHaveCount(0);
  await settle(page);
  expect(await axe(page)).toEqual([]);

  await page.reload();
  await expect(html).toHaveAttribute("data-desk", "felt");
  await expect(page.locator(".room-sticker")).toHaveCount(1);
  if (!isMobile) await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
  expect(errors).toEqual([]);
});

test("on a phone every control in a room can be hit with a finger", async ({ page, isMobile }) => {
  test.skip(!isMobile, "a phone");
  await wear(page, "lamplight");
  await mockApi(page);
  for (const path of ["/today", "/study?tab=chat&doc=doc-1", "/study?tab=review&doc=doc-1", "/study?tab=quiz&doc=doc-1", "/account", "/account/settings"]) {
    await page.goto(path);
    await expect(page.locator("html[data-dressed]")).toHaveCount(1);
    await page.waitForLoadState("networkidle");
    await settle(page);
    expect(await tooSmall(page), path).toEqual([]);
  }
});

test("Tiles: the student's colours and buttons on the usual layout, with the usual navigation", async ({ page, isMobile }) => {
  await wear(page, "custom", { layout: "tiles", wall: "#e9e4d6", tint: "#ffffff", font: "onest", buttons: "flat", accent: "#1c6b45", paint: ["#e9e4d6", "#e9e4d6"] });
  await mockApi(page);
  await page.goto("/today");
  await expect(page.getByRole("link", { name: "Start review" })).toBeVisible();
  await expect(page.locator(".room, .room-dock")).toHaveCount(0);
  await expect(page.locator(isMobile ? ".bottom" : "aside.side")).toBeVisible();
  await expect(page.locator(".app-shell")).toHaveCSS("background-color", "rgb(233, 228, 214)");
  await settle(page);
  expect(await wide(page)).toBeLessThanOrEqual(0);
  expect(await axe(page)).toEqual([]);
});

for (const id of ["cafe", "bench", "pixel", "seaside", "archit"]) {
  test(`the ${id} room is readable on Today and in Study`, async ({ page }) => {
    const { PRESETS } = await import("../src/lib/looks/room");
    await wear(page, "custom", PRESETS.find((p) => p.id === id)!.room);
    await mockApi(page);
    for (const path of ["/today", "/study?tab=quiz&doc=doc-1", "/account/settings"]) {
      await page.goto(path);
      await expect(page.locator("html[data-dressed]")).toHaveCount(1);
      await page.waitForLoadState("networkidle");
      await settle(page);
      expect(await axe(page), path).toEqual([]);
      expect(await wide(page), path).toBeLessThanOrEqual(0);
    }
  });
}
