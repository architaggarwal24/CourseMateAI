import { test } from "@playwright/test";
import { PAGES } from "./pages";
import { axeClean, openPage } from "./helpers";

// Done = zero serious or critical findings on every screen, at desktop width and at 360px, in light and dark mode
// (the Ink theme follows the device; dark is checked at desktop width only, to keep the run short).
for (const mode of ["light", "dark"] as const) for (const c of PAGES) {
  test(`axe: ${c.name}${mode === "dark" ? " (dark)" : ""}`, async ({ page }, info) => {
    test.skip(mode === "dark" && info.project.name !== "desktop", "dark mode is checked at desktop width");
    await page.emulateMedia({ colorScheme: mode });
    await openPage(page, c);
    await axeClean(page, `${info.project.name}, ${mode}, ${c.name}`);
  });
}
