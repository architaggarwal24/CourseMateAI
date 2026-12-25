// The browser side of the Turnstile check: guarded auth requests carry a fresh token, others carry none, and with
// the check off nothing is loaded or sent.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetAuthConfigCache } from "./config";
import { resetCaptchaForTests, setCaptchaSlot } from "./captcha";
import { requestPasswordReset, sendVerificationCode, signIn, verifyEmail } from "./auth-api";

let calls: { url: string; headers: Record<string, string> }[] = [];
let tokens = 0;

function stubFetch(siteKey: string | null) {
  calls = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string | Request, init?: RequestInit) => {
    if (url instanceof Request) return new Response(JSON.stringify({ turnstile_site_key: siteKey }));      // how sign-in works (/auth/config)
    calls.push({ url, headers: (init?.headers ?? {}) as Record<string, string> });
    return new Response("{}");
  }));
}

function stubTurnstile() {
  let callback: ((t: string) => void) | null = null;
  window.turnstile = {
    render: vi.fn((_el: HTMLElement, opts: Record<string, unknown>) => { callback = opts.callback as (t: string) => void; return "w1"; }),
    execute: vi.fn(() => { tokens += 1; queueMicrotask(() => callback?.(`token-${tokens}`)); }),
    reset: vi.fn(),
    remove: vi.fn(),
  };
}

beforeEach(() => { resetAuthConfigCache(); resetCaptchaForTests(); tokens = 0; delete window.turnstile; });
afterEach(() => { vi.unstubAllGlobals(); document.body.innerHTML = ""; });

describe("Turnstile tokens on auth requests", () => {
  it("adds a fresh token to each guarded request, in the form's slot", async () => {
    stubFetch("site-key");
    stubTurnstile();
    const slot = document.createElement("div");
    document.body.appendChild(slot);
    setCaptchaSlot(slot);
    await signIn("a@example.com", "pw-pw-pw-1");
    await requestPasswordReset("a@example.com");
    await sendVerificationCode("a@example.com");                      // a resent verification code is guarded too (run 3)
    await verifyEmail("a@example.com", "123456");                     // not guarded
    expect(calls.map((c) => [c.url, c.headers["x-captcha-response"]])).toEqual([
      ["/api/auth/sign-in/email", "token-1"],
      ["/api/auth/email-otp/request-password-reset", "token-2"],
      ["/api/auth/email-otp/send-verification-otp", "token-3"],
      ["/api/auth/email-otp/verify-email", undefined],
    ]);
    expect(window.turnstile!.render).toHaveBeenCalledWith(slot, expect.objectContaining({ sitekey: "site-key", execution: "execute", appearance: "interaction-only" }));
  });

  it("with the check off, loads nothing and sends no header", async () => {
    stubFetch(null);
    await signIn("a@example.com", "pw-pw-pw-1");
    expect(calls[0].headers["x-captcha-response"]).toBeUndefined();
    expect(document.querySelector('script[src*="challenges.cloudflare.com"]')).toBeNull();
  });

  it("a failed check stops the request with a message instead of sending it", async () => {
    stubFetch("site-key");
    window.turnstile = {
      render: vi.fn((_el: HTMLElement, opts: Record<string, unknown>) => { queueMicrotask(() => (opts["error-callback"] as () => void)()); return "w1"; }),
      execute: vi.fn(), reset: vi.fn(), remove: vi.fn(),
    };
    const r = await signIn("a@example.com", "pw-pw-pw-1");
    expect(r).toMatchObject({ status: "failed", failure: { code: "CAPTCHA_FAILED" } });
    expect(calls).toHaveLength(0);
  });
});
