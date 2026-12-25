import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { COURSE, DOCUMENT, DOCUMENT_2, mockApi } from "./fixtures/api";
import { settle } from "./helpers";

// A course groups PDFs; the header's name switches between courses and documents, and a course
// opens on its overview (progress, every tool over the whole course, its documents).

test("a course opens on its overview and every tool works on the whole course", async ({ page }) => {
  const { unanswered } = await mockApi(page, { documents: [DOCUMENT, DOCUMENT_2] });
  await page.goto(`/study?tab=overview&doc=${COURSE.id}`);
  const header = page.locator("header[aria-label='Active document']");
  await expect(header.getByText("Life sciences")).toBeVisible();
  await expect(header.getByText("2 PDFs")).toBeVisible();
  const overview = page.getByRole("region", { name: "Course overview" });
  await expect(overview.getByText("Concepts mastered")).toBeVisible();
  await expect(overview.getByText("40%")).toBeVisible();
  await expect(overview.getByRole("link", { name: "Ask the course" })).toHaveAttribute("href", `/study?tab=chat&doc=${COURSE.id}`);
  await settle(page);
  const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  expect(axe.violations.map((v) => v.id)).toEqual([]);
  expect(unanswered).toEqual([]);
});

test("the document name is a switcher between courses and documents", async ({ page }) => {
  await mockApi(page, { documents: [DOCUMENT, DOCUMENT_2] });
  await page.goto("/study?tab=quiz&doc=doc-1");
  const trigger = page.getByRole("button", { name: /switch course or PDF/ });
  await trigger.click();
  const menu = page.getByRole("menu");
  await expect(menu.getByRole("menuitem", { name: /^Life sciences/ })).toBeVisible();
  await expect(menu.getByRole("menuitem", { name: /^Organic Chemistry\.pdf/ })).toBeVisible();
  await settle(page);
  const axe = await new AxeBuilder({ page }).include("[role=menu]").analyze();
  expect(axe.violations.map((v) => v.id)).toEqual([]);
  await page.keyboard.press("ArrowDown");
  await menu.getByRole("menuitem", { name: /^Life sciences/ }).click();
  await expect(page).toHaveURL(new RegExp(`tab=overview&doc=${COURSE.id}`));
  await expect(page.getByRole("region", { name: "Course overview" })).toBeVisible();
  await page.getByRole("link", { name: "Quiz", exact: true }).first().click();
  await expect(page).toHaveURL(new RegExp(`tab=quiz&doc=${COURSE.id}`));
});

test("Edit course opens the editor with the course's documents", async ({ page }) => {
  await mockApi(page, { documents: [DOCUMENT, DOCUMENT_2] });
  await page.goto(`/study?tab=overview&doc=${COURSE.id}`);
  await page.getByRole("button", { name: "Edit course" }).click();
  const dialog = page.getByRole("dialog", { name: "Edit course" });
  await expect(dialog.getByLabel("Name")).toHaveValue("Life sciences");
  await expect(dialog.getByRole("checkbox", { name: /Cell Biology\.pdf/ })).toBeChecked();
  await settle(page);
  const axe = await new AxeBuilder({ page }).include("[role=dialog]").analyze();
  expect(axe.violations.map((v) => v.id)).toEqual([]);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
});

// An exam date on a course (docs/research-notes.md): set in the editor, counted down on the course and on Today.
test("an exam date is set on the course, then counted on the course page and on Today", async ({ page }) => {
  await mockApi(page, { documents: [DOCUMENT, DOCUMENT_2] });
  const day = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
  let examDate: string | null = null;
  const sent: { exam_date?: string | null }[] = [];
  await page.route("**/api/v1/courses", (r) => (r.request().method() === "GET" ? r.fulfill({ json: { courses: [{ ...COURSE, exam_date: examDate }] } }) : r.fallback()));
  await page.route(`**/api/v1/courses/${COURSE.id}`, async (r) => {
    if (r.request().method() !== "PUT") return r.fallback();
    const body = r.request().postDataJSON() as { exam_date?: string | null };
    sent.push(body);
    examDate = body.exam_date ?? null;
    await r.fulfill({ json: { ...COURSE, exam_date: examDate, updated_at: new Date().toISOString() } });
  });

  await page.goto(`/study?tab=overview&doc=${COURSE.id}`);
  const overview = page.getByRole("region", { name: "Course overview" });
  await overview.getByRole("button", { name: "Set an exam date" }).click();
  const dialog = page.getByRole("dialog", { name: "Edit course" });
  await dialog.getByLabel("Exam date (optional)").fill(day(12));
  await settle(page);
  expect((await new AxeBuilder({ page }).include("[role=dialog]").analyze()).violations.map((v) => v.id)).toEqual([]);
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await expect(overview.getByText("Exam in 12 days")).toBeVisible();
  await expect(overview).toContainText("Review also brings up the cards that would come back after it");
  expect(sent).toHaveLength(1);
  expect(sent[0].exam_date).toBe(day(12));
  await settle(page);
  expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze()).violations.map((v) => v.id)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  await page.goto("/today");
  await expect(page.getByText(/Life sciences exam in 12 days\./)).toBeVisible();
  await expect(page.getByRole("link", { name: /Life sciences.*Exam in 12 days/ })).toBeVisible();
});
