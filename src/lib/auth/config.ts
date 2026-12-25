// How sign-in works on this server (GET /api/v1/auth/config): which providers are on, and whether emails really go out.
import { rawApi } from "@/lib/api";

export interface AuthConfig {
  google: boolean;
  github: boolean;
  email_delivery: boolean;
  verification_required: boolean;
  /** Cloudflare Turnstile's site key when sign-up, sign-in and reset need a bot check (lib/auth/captcha.ts). */
  turnstile_site_key: string | null;
}

const FALLBACK: AuthConfig = { google: false, github: false, email_delivery: false, verification_required: false, turnstile_site_key: null };
let cached: Promise<AuthConfig> | null = null;

export function fetchAuthConfig(): Promise<AuthConfig> {
  cached ??= rawApi.GET<AuthConfig>("/auth/config")
    .then(({ data }) => ({ ...FALLBACK, ...data }))
    .catch(() => { cached = null; return FALLBACK; });
  return cached;
}

/** Tests start from a clean cache. */
export function resetAuthConfigCache(): void {
  cached = null;
}
