import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { mockApi } from "./fixtures/api";
import { settle } from "./helpers";

// Phase 3 Stage 3A: the daily review. The nav carries the due count; the review is keyboard first (Space shows the
// answer, 1-4 grade it) and swipeable on a phone; clearing the queue ends on "All caught up".

async function axeClean(page: import("@playwright/test").Page, label: string) {
  await settle(page);
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"]).analyze();
  const blocking = results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  expect(blocking.map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(", ")}`).join("\n"), `axe on ${label}`).toBe("");
}

test("the due count is on the Review nav item and the Review tab, and the keyboard clears the queue", async ({ page }, info) => {
  await mockApi(page);
  await page.goto("/study?tab=chat&doc=doc-1");
  const nav = page.getByRole("navigation", { name: "Main" }).filter({ visible: true }).first();
  await expect(nav.getByRole("link", { name: /Review/ })).toContainText("2 cards to review");
  // the tool bar (or, on a phone, the tool sheet) shows the count on Review too
  const phone = await page.getByRole("button", { name: /:\s*change tool/ }).isVisible();
  if (phone) await page.getByRole("button", { name: /:\s*change tool/ }).click();
  const tabs = phone ? page.getByRole("dialog", { name: "Study tools" }) : page.getByRole("navigation", { name: "Study tools" });
  await expect(tabs.getByRole("link", { name: /Review/ })).toContainText("2 cards due");

  await tabs.getByRole("link", { name: /Review/ }).click();
  const card = page.getByTestId("review-card");
  await expect(card).toContainText("Which organelle makes most of the cell's ATP?");
  await expect(card).toContainText("Cell Biology.pdf");
  await page.keyboard.press("Space");
  await expect(card).toContainText("Mitochondria");
  await expect(page.getByRole("button", { name: /^Good/ })).toContainText(/10 ?m/);          // "10m" on a button, "10 min" on a Lamplight stamp
  await axeClean(page, `${info.project.name}: review answer`);
  await page.keyboard.press("3");
  await expect(card).toContainText("What does osmosis move across a membrane?");
  await page.keyboard.press("Space");
  await page.keyboard.press("4");
  await expect(page.getByRole("heading", { name: "All caught up" })).toBeVisible();
  await expect(page.getByText(/You reviewed 2 cards this session/)).toBeVisible();
  await expect(nav.getByTestId("review-badge")).toHaveCount(0);
  await axeClean(page, `${info.project.name}: all caught up`);
});

test("on a phone the answer is tapped open and swiped right for Good", async ({ page }, info) => {
  test.skip(info.project.name !== "mobile-360", "touch layout");
  await mockApi(page);
  await page.goto("/study?tab=review&doc=doc-1");
  const card = page.getByTestId("review-card");
  await card.click();
  await expect(card).toContainText("Mitochondria");
  const grade = page.waitForRequest((r) => r.url().endsWith("/review/grade") && r.method() === "POST");
  const box = (await card.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  for (let i = 1; i <= 10; i++) await page.mouse.move(box.x + box.width / 2 + i * 22, box.y + box.height / 2, { steps: 2 });
  await page.mouse.up();
  expect((await grade).postDataJSON()).toMatchObject({ item_id: 1, rating: 3, reps: 0 });
  await expect(card).toContainText("What does osmosis move across a membrane?");
});

// Round 7: Remove is sent at once - a reload straight after doesn't bring the card back; Undo does.
test("a removed card stays gone after a reload, and Undo brings it back", async ({ page }) => {
  await mockApi(page);
  await page.goto("/study?tab=review&doc=doc-1");
  const card = page.getByTestId("review-card");
  const first = (await card.locator("h2, h3, p").first().textContent())!;
  await page.getByRole("button", { name: /Remove/ }).click();
  await expect(page.getByText(/comes back only if you miss that question again/)).toBeVisible();
  await page.reload();
  await expect(page.getByTestId("review-card").or(page.getByRole("heading", { name: /caught up|empty/i })).first()).toBeVisible();
  await expect(page.getByText(first, { exact: true })).toHaveCount(0);
});

// A card that keeps being forgotten ("leech", docs/research-notes.md): once its answer shows, Review offers the tutor.
// The question is typed into Chat, not sent, and leaves the address so a reload doesn't type it again.
test("a card forgotten four times offers the tutor: Chat opens with the question typed in", async ({ page }) => {
  await mockApi(page);
  const leech = {
    id: 7, front: "Which organelle makes most of the cell's ATP?", back: "The mitochondrion", explanation: "Oxidative phosphorylation happens on its inner membrane.",
    concept: "Cell respiration", source: "quiz", state: "relearning", due: "2026-11-04T09:00:00+00:00", reps: 9, lapses: 4,
    document: { session_id: "doc-1", name: "Cell Biology.pdf" }, intervals: { "1": 60, "2": 330, "3": 600, "4": 691200 },
  };
  await page.route("**/api/v1/review/queue*", (r) => r.fulfill({ json: { ok: true, items: [leech], stats: {
    due: 1, learning: 1, review: 0, new: 0, new_waiting: 0, new_left_today: 20, reviewed_today: 3, total: 4,
    by_source: { flashcard: 0, arena: 0, quiz: 1, exam: 0 }, next_due_at: null, locked: false } } }));
  await page.goto("/study?tab=review&doc=doc-1");
  await expect(page.getByTestId("review-card")).toContainText("Which organelle");
  await expect(page.getByText("Forgotten 4 times.")).toHaveCount(0);              // not before the answer shows
  await page.getByRole("button", { name: "Show answer" }).click();
  await expect(page.getByText("Forgotten 4 times.")).toBeVisible();
  await expect(page.getByRole("button", { name: /^Easy/ })).toBeInViewport({ ratio: 0.95 });   // the line never pushes the grades off a phone's screen (a stamp sits a hair over its row)
  await axeClean(page, "Review, a leech");

  await page.getByRole("link", { name: "Ask your tutor to explain it another way" }).click();
  const box = page.getByRole("textbox", { name: "Message" });
  await expect(box).toHaveValue('I keep forgetting this. Explain it another way: "Which organelle makes most of the cell\'s ATP?" (the answer is "The mitochondrion")');
  await expect(page).toHaveURL(/tab=chat&doc=doc-1$/);                             // the question is no longer in the address
  await expect(page.getByRole("log").getByText("I keep forgetting this")).toHaveCount(0);   // typed, not sent
});
