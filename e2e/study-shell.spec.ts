import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { COURSE, DOCUMENT, DOCUMENT_2, mockApi } from "./fixtures/api";
import { settle } from "./helpers";

// Stage 4: the Study shell is one rail and a tool bar; on a phone the tools come up in a bottom sheet.

test("desktop: one rail, and every tool in the tool bar (names on wide screens; on medium ones the open tool's name and tooltips)", async ({ page }, info) => {
  test.skip(info.project.name === "mobile-360", "the phone has its own test");
  test.skip(process.env.E2E_LOOK === "lamplight", "the Current look's rail; a room has the dock instead (rooms.spec.ts)");
  await mockApi(page, { documents: [DOCUMENT, DOCUMENT_2] });
  await page.goto(`/study?tab=chat&doc=${COURSE.id}`);
  await settle(page);
  const rail = page.locator("aside.side[data-rail]");
  await expect(rail).toBeVisible();
  expect((await rail.boundingBox())!.width).toBeLessThanOrEqual(65);
  await expect(page.getByRole("button", { name: /sidebar/i })).toHaveCount(0);
  const tools = page.getByRole("navigation", { name: "Study tools" });
  for (const name of ["Overview", "Chat", "Notes", "Map", "Quiz", "Flashcards", "Review", "Exam"]) {
    await expect(tools.getByRole("link", { name: new RegExp(`^${name}`) })).toBeVisible();
  }
  await expect(tools.getByRole("link", { name: "Chat" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("button", { name: /change tool/ })).toBeHidden();
  await page.screenshot({ path: `previews/stage-4-shell-${info.project.name}.png` });
  // the tool bar is one row
  const top = page.locator("header[aria-label='Active document']");
  expect((await top.boundingBox())!.height).toBeLessThan(80);
  const width = async (name: string) => (await tools.getByText(name, { exact: true }).boundingBox())?.width ?? 0;
  expect(await width("Chat")).toBeGreaterThan(10);                                 // 1280: the open tool says its name
  expect(await width("Quiz")).toBeLessThanOrEqual(1);                              // the rest are icons, named for screen readers
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect.poll(() => width("Chat")).toBeGreaterThan(10);                      // 1440: names show
  expect((await top.boundingBox())!.height).toBeLessThan(80);
  await page.screenshot({ path: `previews/stage-4-shell-1440-${info.project.name}.png` });

  await tools.getByRole("link", { name: "Quiz" }).click();
  await expect(page).toHaveURL(/tab=quiz/);

  await page.setViewportSize({ width: 1024, height: 768 });
  await expect.poll(() => width("Quiz")).toBeGreaterThan(10);                      // 1024: still the open tool's name, on one row
  expect(await width("Notes")).toBeLessThanOrEqual(1);
  expect((await top.boundingBox())!.height).toBeLessThan(80);
  await expect(tools.getByRole("link", { name: "Quiz" })).toBeVisible();
  await tools.getByRole("link", { name: "Notes" }).focus();
  await page.screenshot({ path: `previews/stage-4-shell-1024-${info.project.name}.png` });

  await settle(page);   // axe reads colours mid-fade otherwise (slower or faster machines)
  const axe = await new AxeBuilder({ page }).include("header[aria-label='Active document']").include("aside.side").analyze();
  expect(axe.violations).toEqual([]);
});

test("phone: the open tool is one button, and the tools come up in a sheet", async ({ page }, info) => {
  test.skip(info.project.name !== "mobile-360", "phones only");
  await mockApi(page, { documents: [DOCUMENT, DOCUMENT_2] });
  await page.goto(`/study?tab=chat&doc=${COURSE.id}`);
  await settle(page);
  await expect(page.getByRole("navigation", { name: "Study tools" }).first()).toBeHidden();
  const open = page.getByRole("button", { name: /Chat\s*: change tool/ });
  await expect(open).toBeVisible();
  expect((await open.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await open.click();
  const sheet = page.getByRole("dialog", { name: "Study tools" });
  await expect(sheet).toBeVisible();
  await expect(sheet.getByRole("link", { name: "Chat" })).toHaveAttribute("aria-current", "page");
  await page.screenshot({ path: `previews/stage-4-sheet-${info.project.name}.png` });
  await settle(page);   // axe reads colours mid-fade otherwise (slower or faster machines)
  const axe = await new AxeBuilder({ page }).include("[role='dialog']").analyze();
  expect(axe.violations).toEqual([]);
  await sheet.getByRole("link", { name: "Quiz" }).click();
  await expect(page).toHaveURL(/tab=quiz/);
  await expect(sheet).toBeHidden();
  await expect(page.getByRole("button", { name: /Quiz\s*: change tool/ })).toBeVisible();
});
