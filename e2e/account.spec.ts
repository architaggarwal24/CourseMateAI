import { test, expect } from "@playwright/test";
import { openPage } from "./helpers";
import { PAGES } from "./pages";

// On a phone, Sign out shrinks to its icon so the section tabs keep the room.
const by = (n: string) => PAGES.find((p) => p.name === n)!;
test("Sign out: named for screen readers, only its icon on a phone", async ({ page }, info) => {
  await openPage(page, by("account"));
  const out = page.getByRole("button", { name: "Sign out" });
  await expect(out).toBeVisible();
  const width = (await out.boundingBox())!.width;
  if (info.project.name === "mobile-360") expect(width).toBeLessThan(48);
  else await expect(out).toContainText("Sign out");
});
