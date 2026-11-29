// @vitest-environment node
import { describe, expect, it } from "vitest";
import { hasSessionCookie, safeNext } from "./session-cookie";

describe("the session cookie and where to go after signing in", () => {
  it("sees either cookie name", () => {
    expect(hasSessionCookie((n) => (n === "__Secure-coursemate.session_token" ? { value: "x" } : undefined))).toBe(true);
    expect(hasSessionCookie((n) => (n === "coursemate.session_token" ? { value: "x" } : undefined))).toBe(true);
    expect(hasSessionCookie(() => undefined)).toBe(false);
    expect(hasSessionCookie(() => ({ value: "" }))).toBe(false);
  });

  it("only follows internal app paths", () => {
    expect(safeNext("/study?tab=quiz&doc=d1", "/today")).toBe("/study?tab=quiz&doc=d1");
    for (const bad of ["https://evil.example", "//evil.example", "/\\evil.example", "javascript:alert(1)", "/login?next=/x", "/", "", null, "/a\nb"]) {
      expect(safeNext(bad, "/today")).toBe("/today");
    }
  });

  // Audit run 13: dot segments that resolve to "//host" (a router could read that as another site), or back to "/"
  // or the login page, fall back too; ordinary paths come back as the browser would resolve them.
  it("resolves dot segments, and refuses any that lead off the site or back to the login page", () => {
    for (const bad of ["/..//evil.test", "/%2e%2e//evil.test", "/a/../..//evil.test", "/./login", "/study/..", "/x/../login?next=/y"]) {
      expect(safeNext(bad, "/today"), bad).toBe("/today");
    }
    expect(safeNext("/study/../today#top", "/x")).toBe("/today#top");
    expect(safeNext("/study?tab=chat&doc=a%2Fb", "/today")).toBe("/study?tab=chat&doc=a%2Fb");
  });
});
