// @vitest-environment node
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { SPECULATION_RULES, SiteHeader } from "./SiteChrome";

// UX details #7: prerender other public pages on hover or press, never the app, the API, the login page or a link
// that changes data.
describe("speculation rules", () => {
  it("the site header carries them as JSON", () => {
    const html = renderToStaticMarkup(<SiteHeader links={[]} />);
    const m = html.match(/<script type="speculationrules">([\s\S]*?)<\/script>/);
    expect(m).toBeTruthy();
    expect(JSON.parse(m![1])).toEqual(JSON.parse(JSON.stringify(SPECULATION_RULES)));
  });

  it("moderate eagerness, public read-only pages only", () => {
    const rule = SPECULATION_RULES.prerender[0];
    expect(rule.eagerness).toBe("moderate");
    const allowed = rule.where.and[0].href_matches as readonly string[];
    for (const p of allowed) expect(p).toMatch(/^\/(features|tools|legal|cbse)/);
    const text = JSON.stringify(SPECULATION_RULES);
    for (const banned of ["/login", "/logout", "/account", "/study", "/today", "/arena"]) expect(text).not.toContain(`"${banned}`);
    expect(text).toContain("/api/*");
  });
});
