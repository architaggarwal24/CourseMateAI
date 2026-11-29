import { test, expect } from "@playwright/test";
import { DOCUMENT, DOCUMENT_2, mockApi } from "./fixtures/api";
import { pickTool } from "./helpers";

// Round 7 stage 1, Stage 4: the Study tools come in two named groups (Learn, Practice): a thin rule between them in the
// tool bar (their names for screen readers), headings in the phone's tool sheet.
test("Learn and Practice group the tools: named for screen readers in the tool bar, as headings in the phone sheet", async ({ page }) => {
  await mockApi(page);
  await page.goto("/study?tab=chat&doc=doc-1");
  // wait for the tool bar or the phone's tool button to render before asking which one this is (Stage 11: isVisible()
  // does not wait, so on a slow load a phone was taken for a laptop)
  const sheetButton = page.getByRole("button", { name: /:\s*change tool/ });
  await expect(sheetButton.or(page.getByRole("navigation", { name: "Study tools" })).first()).toBeVisible();
  const phone = await sheetButton.isVisible();
  if (phone) await page.getByRole("button", { name: /:\s*change tool/ }).click();
  const nav = phone ? page.getByRole("dialog", { name: "Study tools" }) : page.getByRole("navigation", { name: "Study tools" });
  const learn = nav.getByRole("group", { name: "Learn" });
  const practice = nav.getByRole("group", { name: "Practice" });
  await expect(learn.getByRole("link")).toHaveText(["Chat", "Notes", "Map"]);
  await expect(practice.getByRole("link")).toHaveText(["Quiz", "Flashcards", /^Review/, "Exam"]);
  if (phone) {
    await expect(learn.getByText("Learn", { exact: true })).toBeVisible();            // a heading over its rows
  } else {
    const cap = learn.locator(".sr-only");
    await expect(cap).toHaveText("Learn");
    expect((await cap.boundingBox())?.width ?? 0).toBeLessThanOrEqual(1);              // for screen readers only
  }
});

test("delete a PDF: no confirm, it moves to the Trash at once, Undo in the toast brings it back", async ({ page }) => {
  await mockApi(page, { documents: [{ ...DOCUMENT }, { ...DOCUMENT_2 }] });
  await page.goto("/study?tab=chat&doc=doc-1");
  await expect(page.locator("header[aria-label='Active document']")).toContainText("Cell Biology.pdf");
  const sent = page.waitForRequest((r) => r.method() === "DELETE" && r.url().endsWith("/documents/doc-1"));
  await page.getByRole("button", { name: "Delete PDF" }).click();
  await sent;                                                                    // at once: nothing to confirm
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  const toast = page.getByRole("status").filter({ hasText: "Cell Biology.pdf moved to the Trash" });
  await expect(toast).toBeVisible();
  await expect(page).toHaveURL(/tab=overview&doc=course-1/);
  await expect(page.locator("header[aria-label='Active document']")).toContainText("Life sciences");
  const restored = page.waitForRequest((r) => r.method() === "POST" && r.url().endsWith("/trash/doc-1/restore"));
  await toast.getByRole("button", { name: "Undo" }).click();
  await restored;
  await expect(page.getByText("Cell Biology.pdf is back")).toBeVisible();
});

test("the Trash: a deleted PDF waits there with its days left; Restore brings it back, Delete forever asks first", async ({ page }) => {
  await mockApi(page, { documents: [{ ...DOCUMENT }, { ...DOCUMENT_2 }] });
  await page.goto("/study?tab=chat&doc=doc-1");
  const sent = page.waitForRequest((r) => r.method() === "DELETE" && r.url().endsWith("/documents/doc-1"));
  await page.getByRole("button", { name: "Delete PDF" }).click();
  await sent;
  await page.goto("/account/trash");
  const list = page.getByRole("list", { name: "Deleted items" });
  await expect(list.getByRole("listitem")).toHaveCount(2);
  await expect(list).toContainText("Cell Biology.pdf");
  await expect(list.getByRole("listitem").filter({ hasText: "Old chemistry" })).toContainText("3 days left");
  const restored = page.waitForRequest((r) => r.method() === "POST" && r.url().endsWith("/trash/doc-1/restore"));
  await list.getByRole("listitem").filter({ hasText: "Cell Biology.pdf" }).getByRole("button", { name: "Restore" }).click();
  await restored;
  await expect(page.getByText("Cell Biology.pdf is back")).toBeVisible();
  await page.getByRole("button", { name: "Delete Old chemistry forever" }).click();
  const ask = page.getByRole("dialog", { name: "Delete forever?" });
  await expect(ask).toContainText("can't be undone");
  await ask.getByRole("button", { name: "Delete forever" }).click();
  await expect(page.getByText("Nothing in the Trash")).toBeVisible();
});

test("admin: Test connection shows the reply, or the error with a hint", async ({ page }) => {
  await mockApi(page);
  await page.goto("/account/admin");
  const fast = page.getByRole("button", { name: "Test" }).first();
  await fast.scrollIntoViewIfNeeded();
  await fast.click();
  await expect(page.getByText(/answered in 742 ms/)).toBeVisible();
  await page.goto("/account/settings");
});

// Round 7: Study remembers what you were doing - the notes on screen and what was typed come back after Hero.
test("notes and a half-typed question are still there after going to Hero and back", async ({ page }) => {
  await mockApi(page);
  await page.route("**/api/v1/notes", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({
    mode: "notes", format: "summary", sources: [], citations: [], rewards: null, content: "# Cell energy\n\nATP is the energy currency.",
  }) }));
  await page.goto("/study?tab=notes&doc=doc-1");
  await page.getByRole("textbox", { name: /notes on/ }).fill("cell energy");
  await page.getByRole("button", { name: "Generate notes" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Cell energy" })).toBeVisible();
  await pickTool(page, "Chat");
  await page.getByRole("textbox", { name: "Message" }).fill("what is glycolysis");

  await page.goto("/quests");
  await page.goto("/study?tab=notes&doc=doc-1");
  await expect(page.getByRole("heading", { level: 1, name: "Cell energy" })).toBeVisible();
  await pickTool(page, "Chat");
  await expect(page.getByRole("textbox", { name: "Message" })).toHaveValue("what is glycolysis");
  // New starts empty; the old notes stay in History
  await pickTool(page, "Notes");
  await page.getByRole("button", { name: "New notes" }).click();
  await expect(page.getByRole("button", { name: "Generate notes" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("button", { name: "Generate notes" })).toBeVisible();
});

// Round 7: notes keep being written while you are on another tool; the writing panel shows meanwhile.
test("notes keep generating after switching to Chat, and are on screen when you come back", async ({ page }, info) => {
  await mockApi(page);
  let release!: () => void;
  const ready = new Promise<void>((r) => { release = r; });
  await page.route("**/api/v1/notes", async (route) => {
    await ready;
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({
      mode: "notes", format: "outline", sources: [], citations: [], rewards: null, content: "# Spectral biclustering\n\nRows and columns clustered together.",
    }) });
  });
  await page.goto("/study?tab=notes&doc=doc-1");
  await page.getByRole("textbox", { name: /notes on/ }).fill("Spectral Biclustering");
  await page.getByText("Outline", { exact: true }).click();
  await page.getByRole("button", { name: "Generate notes" }).click();
  await expect(page.getByRole("heading", { name: /Writing outline notes on “Spectral Biclustering”/ })).toBeVisible();
  if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/notes-writing-${info.project.name}.png` });
  await pickTool(page, "Chat");
  await expect(page.getByRole("textbox", { name: "Message" })).toBeVisible();
  release();
  await expect(page.getByText(/notes on “Spectral Biclustering” are ready/)).toBeVisible();
  await pickTool(page, "Notes");
  await expect(page.getByRole("heading", { level: 1, name: "Spectral biclustering" })).toBeVisible();
});
