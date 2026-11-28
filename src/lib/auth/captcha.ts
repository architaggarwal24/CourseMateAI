// Cloudflare Turnstile in the browser (security audit run 2): sign-up, sign-in and password-reset requests carry a
// fresh Turnstile token in the `x-captcha-response` header when the server has the bot check on (its site key comes
// from GET /api/v1/auth/config). Each token works once, so every guarded request asks for a new one.
//
// The widget runs in "execute" mode with appearance "interaction-only": most people never see it. When Cloudflare
// does want a click, the widget shows in the form's <TurnstileSlot> (or, with no slot on the page, in a small box
// at the bottom of the screen). The script is loaded only when a guarded request is about to be sent.
import { fetchAuthConfig } from "./config";

const SCRIPT = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
const TOKEN_TIMEOUT_MS = 60_000;

/** The auth paths the server guards (src/server/auth/index.ts CAPTCHA_PATHS). */
export const CAPTCHA_PATHS = new Set([
  "/sign-up/email", "/sign-in/email", "/sign-in/username",
  "/forget-password/email-otp", "/email-otp/request-password-reset", "/request-password-reset",
  "/email-otp/send-verification-otp", "/send-verification-email",
]);

interface TurnstileApi {
  render(el: HTMLElement, opts: Record<string, unknown>): string;
  execute(idOrEl: string | HTMLElement): void;
  reset(id: string): void;
  remove(id: string): void;
}
declare global { interface Window { turnstile?: TurnstileApi } }

let scriptLoad: Promise<TurnstileApi> | null = null;
let slot: HTMLElement | null = null;
let widget: { id: string; host: HTMLElement; siteKey: string } | null = null;
let waiting: { resolve: (t: string) => void; reject: (e: Error) => void } | null = null;

function loadScript(): Promise<TurnstileApi> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  scriptLoad ??= new Promise<TurnstileApi>((resolve, reject) => {
    const s = document.createElement("script");
    s.src = SCRIPT;
    s.async = true;
    s.onload = () => (window.turnstile ? resolve(window.turnstile) : reject(new Error("turnstile missing")));
    s.onerror = () => { scriptLoad = null; reject(new Error("turnstile load failed")); };
    document.head.appendChild(s);
  });
  return scriptLoad;
}

/** Where the widget may show itself; a form registers its slot while mounted. */
export function setCaptchaSlot(el: HTMLElement | null): void {
  slot = el;
  if (widget && el && widget.host !== el) dropWidget();
}

function dropWidget() {
  if (!widget) return;
  try { window.turnstile?.remove(widget.id); } catch { /* already gone */ }
  if (widget.host.dataset.captchaFallback) widget.host.remove();
  widget = null;
}

function hostElement(): HTMLElement {
  if (slot && slot.isConnected) return slot;
  const box = document.createElement("div");
  box.dataset.captchaFallback = "1";
  box.className = "captcha-fallback";
  document.body.appendChild(box);
  return box;
}

function settle(fn: (w: NonNullable<typeof waiting>) => void) {
  const w = waiting;
  waiting = null;
  if (w) fn(w);
}

/** A fresh Turnstile token, or null when the server has no bot check. */
export async function captchaToken(): Promise<string | null> {
  const { turnstile_site_key: siteKey } = await fetchAuthConfig();
  if (!siteKey) return null;
  const api = await loadScript();
  if (!widget || widget.siteKey !== siteKey || !widget.host.isConnected) {
    dropWidget();
    const host = hostElement();
    const id = api.render(host, {
      sitekey: siteKey,
      execution: "execute",
      appearance: "interaction-only",
      callback: (token: string) => settle((w) => w.resolve(token)),
      "error-callback": () => settle((w) => w.reject(new Error("captcha_failed"))),
      "expired-callback": () => { /* a new token is asked for on each request */ },
    });
    widget = { id, host, siteKey };
  } else {
    api.reset(widget.id);
  }
  settle((w) => w.reject(new Error("captcha_superseded")));
  const token = new Promise<string>((resolve, reject) => {
    waiting = { resolve, reject };
    setTimeout(() => settle((w) => w.reject(new Error("captcha_timeout"))), TOKEN_TIMEOUT_MS);
  });
  api.execute(widget.id);
  return token;
}

/** Tests: forget the widget and the slot. */
export function resetCaptchaForTests(): void {
  widget = null; slot = null; waiting = null; scriptLoad = null;
}
