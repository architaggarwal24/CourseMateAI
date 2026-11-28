// How sign-in works on this server (GET /api/v1/auth/config): which providers are on, and whether emails really go out.
export interface AuthConfig {
  google: boolean;
  github: boolean;
  email_delivery: boolean;
  verification_required: boolean;
  invite_only: boolean;
  /** Cloudflare Turnstile's site key when sign-up, sign-in and reset need a bot check (lib/auth/captcha.ts). */
  turnstile_site_key: string | null;
}

const FALLBACK: AuthConfig = { google: false, github: false, email_delivery: false, verification_required: false, invite_only: false, turnstile_site_key: null };
let cached: Promise<AuthConfig> | null = null;

export function fetchAuthConfig(): Promise<AuthConfig> {
  cached ??= fetch("/api/v1/auth/config", { credentials: "same-origin" })
    .then(async (r) => (r.ok ? ({ ...FALLBACK, ...(await r.json()) } as AuthConfig) : FALLBACK))
    .catch(() => { cached = null; return FALLBACK; });
  return cached;
}

/** Tests start from a clean cache. */
export function resetAuthConfigCache(): void {
  cached = null;
}
