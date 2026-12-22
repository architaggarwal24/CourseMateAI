/** @vitest-environment node */
// Cloudflare Turnstile on the auth routes (security audit run 2 follow-up): with TURNSTILE_SECRET_KEY set, sign-up,
// sign-in and password-reset requests need a token Cloudflare accepts; other routes and a server without the secret
// are unchanged. Cloudflare's siteverify is faked here; nothing leaves the test.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { localPlatform, type LocalPlatform } from "../test/platform";
import { Browser, fakeMailer, json, SETTINGS, testAuth } from "../test/auth-helpers";
import { CAPTCHA_PATHS, turnstileSiteKey } from "./index";
import { CAPTCHA_PATHS as CLIENT_PATHS } from "@/lib/auth/captcha";

let p: LocalPlatform;
beforeEach(async () => { p = await localPlatform(); }, 60_000);
afterEach(async () => { vi.restoreAllMocks(); await p?.dispose(); });

const KEYS = { ...SETTINGS, TURNSTILE_SITE_KEY: "site-key", TURNSTILE_SECRET_KEY: "secret-key" };
const SIGN_UP = { email: "bot@example.com", password: "correct-horse-1", name: "Bot Person", username: "botperson" };

/** Cloudflare's siteverify, faked: "good" passes, anything else fails. Other fetches go through. */
function fakeSiteverify() {
  const real = globalThis.fetch;
  const seen: { secret?: string; response?: string }[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (url.startsWith("https://challenges.cloudflare.com/turnstile/v0/siteverify")) {
      const body = JSON.parse(String(init?.body ?? "{}"));
      seen.push(body);
      const ok = body.response === "good" || body.response === "other-site";
      const hostname = body.response === "other-site" ? "evil.example" : "study.example.com";
      return new Response(JSON.stringify({ success: ok, hostname }), { headers: { "content-type": "application/json" } });
    }
    return real(input, init);
  });
  return seen;
}

describe("Turnstile on the auth routes", () => {
  it("is off without the secret: the site key isn't offered and nothing is checked", async () => {
    expect(turnstileSiteKey(SETTINGS)).toBeNull();
    expect(turnstileSiteKey({ ...SETTINGS, TURNSTILE_SITE_KEY: "site-key" })).toBeNull();
    expect(turnstileSiteKey(KEYS)).toBe("site-key");
    const auth = testAuth(p.env.DB, fakeMailer(false));
    expect((await auth.handler(new Browser().request("/api/auth/sign-up/email", { body: SIGN_UP }))).status).toBe(200);
  });

  it("with the secret, sign-up, sign-in and reset need a token Cloudflare accepts", async () => {
    const seen = fakeSiteverify();
    const auth = testAuth(p.env.DB, fakeMailer(false), KEYS);
    const req = (path: string, body: unknown, token?: string) =>
      new Browser("203.0.113.40").request(path, { body, headers: token ? { "x-captcha-response": token } : {} });

    const none = await auth.handler(req("/api/auth/sign-up/email", SIGN_UP));
    expect(none.status).toBe(400);
    expect((await json(none)).code).toBe("MISSING_RESPONSE");
    const bad = await auth.handler(req("/api/auth/sign-up/email", SIGN_UP, "forged"));
    expect(bad.status).toBe(403);
    expect((await json(bad)).code).toBe("VERIFICATION_FAILED");
    // a token solved on another site (its hostname isn't this app's) is refused too
    expect((await auth.handler(req("/api/auth/sign-up/email", SIGN_UP, "other-site"))).status).toBe(403);
    expect((await auth.handler(req("/api/auth/sign-up/email", SIGN_UP, "good"))).status).toBe(200);
    expect(seen.at(-1)).toMatchObject({ secret: "secret-key", response: "good" });

    expect((await auth.handler(req("/api/auth/sign-in/email", { email: SIGN_UP.email, password: SIGN_UP.password }))).status).toBe(400);
    expect((await auth.handler(req("/api/auth/sign-in/email", { email: SIGN_UP.email, password: SIGN_UP.password }, "good"))).status).toBe(200);
    expect((await auth.handler(req("/api/auth/sign-in/username", { username: "botperson", password: SIGN_UP.password }))).status).toBe(400);
    expect((await auth.handler(req("/api/auth/email-otp/request-password-reset", { email: SIGN_UP.email }))).status).toBe(400);
    expect((await auth.handler(req("/api/auth/email-otp/request-password-reset", { email: SIGN_UP.email }, "good"))).status).toBe(200);
    // every other door that mails a code to a named address asks too (audit run 3)
    expect((await auth.handler(req("/api/auth/email-otp/send-verification-otp", { email: SIGN_UP.email, type: "email-verification" }))).status).toBe(400);
    expect((await auth.handler(req("/api/auth/email-otp/send-verification-otp", { email: SIGN_UP.email, type: "email-verification" }, "good"))).status).toBe(200);
    expect((await auth.handler(req("/api/auth/send-verification-email", { email: SIGN_UP.email }))).status).toBe(400);
    // and a reset code never comes from the verification door, token or not
    const reset = await auth.handler(req("/api/auth/email-otp/send-verification-otp", { email: SIGN_UP.email, type: "forget-password" }, "good"));
    expect(reset.status).toBe(400);
    expect((await json(reset)).code).toBe("INVALID_OTP_TYPE");
    // a route that isn't guarded doesn't ask
    expect((await auth.handler(new Browser().request("/api/auth/get-session", { method: "GET" }))).status).toBe(200);
  });

  it("the browser guards the same paths as the server", () => {
    expect([...CLIENT_PATHS].sort()).toEqual([...CAPTCHA_PATHS].sort());
  });
});
