/** @vitest-environment node */
// Security audit run 12: Better Auth turns its Origin and cross-site checks off when it sees a test environment, so no
// test exercised them. authOptions now keeps them on explicitly; these pin that another site can neither sign someone
// in (login CSRF, a form posted from its page) nor act with their cookie.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { localPlatform, type LocalPlatform } from "../test/platform";
import { Browser, fakeMailer, ORIGIN, testAuth } from "../test/auth-helpers";
import { authOptions } from "./index";
import { SETTINGS } from "../test/auth-helpers";

let p: LocalPlatform;
beforeEach(async () => { p = await localPlatform(); }, 60_000);
afterEach(async () => { await p?.dispose(); });

const EVIL = "https://evil.example";

/** A form another site posts into a top-level navigation, the way a browser sends it. */
const crossSiteForm = (path: string, fields: Record<string, string>) => new Request(`${ORIGIN}${path}`, {
  method: "POST",
  headers: {
    "content-type": "application/x-www-form-urlencoded", origin: EVIL,
    "sec-fetch-site": "cross-site", "sec-fetch-mode": "navigate", "sec-fetch-dest": "document",
  },
  body: new URLSearchParams(fields).toString(),
});

describe("requests from another site to /api/auth", () => {
  it("the checks are on whatever the environment says", () => {
    expect(authOptions({} as D1Database, { ...SETTINGS, NODE_ENV: "test" }).advanced?.disableOriginCheck).toBe(false);
  });

  it("a form posted from another site signs no one in and makes no account", async () => {
    const auth = testAuth(p.env.DB, fakeMailer(true));
    for (const [path, fields] of [
      ["/api/auth/sign-in/email", { email: "a@example.com", password: "attacker-pass-9" }],
      ["/api/auth/sign-up/email", { email: "b@example.com", password: "attacker-pass-9", name: "B", username: "bbb" }],
      ["/api/auth/sign-in/username", { username: "aaa", password: "attacker-pass-9" }],
    ] as const) {
      const res = await auth.handler(crossSiteForm(path, fields));
      expect(res.status, path).toBeGreaterThanOrEqual(400);
      expect(res.headers.getSetCookie().filter((c) => /session_token=[^;]/.test(c)), path).toEqual([]);
    }
  });

  it("a request carrying the visitor's cookie from a foreign Origin is refused", async () => {
    const auth = testAuth(p.env.DB, fakeMailer(true));
    const b = new Browser();
    b.cookies.set("coursemate.session_token", "anything");
    const res = await auth.handler(b.request("/api/auth/sign-out", { body: {}, headers: { origin: EVIL } }));
    expect(res.status).toBe(403);
  });
});
