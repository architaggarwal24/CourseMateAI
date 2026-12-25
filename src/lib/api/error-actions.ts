// One place that decides what the user is told, and which button they are offered, for a failed request.
// Both the inline <ErrorState> and `toast.apiError()` read this, so a code looks and behaves the same everywhere.
// The button is the one the server's `action` names (relogin / retry / reupload / plans); only a 429 is
// special: its Retry waits for Retry-After.
import { ApiError, type ApiErrorAction } from "@/lib/api/errors";
import { ROUTES } from "@/lib/routes";

type ErrorActionKind = "retry" | "reupload" | "login" | "plans";

interface ErrorAction {
  kind: ErrorActionKind;
  label: string;
  /** Set for the actions that are a link; retry / reupload are done by the screen. */
  href?: string;
}

export interface ErrorInfo {
  code: string;
  message: string;
  action: ErrorAction | null;
  /** rate_limited: seconds to wait before the retry is allowed. */
  retryAfter: number | null;
}

/** Used when a 429 carries no Retry-After at all. */
export const DEFAULT_RETRY_AFTER = 5;

export const NETWORK_ERROR_MESSAGE = "Couldn't reach the server. Check your connection and try again.";

const login = (): ErrorAction => ({ kind: "login", label: "Log in", href: ROUTES.loginFromHere() });
const RETRY: ErrorAction = { kind: "retry", label: "Retry" };
const REUPLOAD: ErrorAction = { kind: "reupload", label: "Re-upload" };
const PLANS: ErrorAction = { kind: "plans", label: "See plans", href: ROUTES.accountUsage };

const BY_SERVER_ACTION: Record<Exclude<ApiErrorAction, null | "relogin">, ErrorAction> = {
  retry: RETRY, reupload: REUPLOAD, plans: PLANS,
};

export function describeError(err: unknown, fallbackMessage?: string): ErrorInfo {
  // Not an API error: the request never got an answer (offline, DNS, a dropped connection ...). The raw text of
  // such an error ("Failed to fetch") means nothing to the user, so it is never shown.
  if (!(err instanceof ApiError)) {
    return { code: "network_error", message: fallbackMessage ?? NETWORK_ERROR_MESSAGE, action: RETRY, retryAfter: null };
  }

  // (a 429 with no error body at all is still "slow down")
  if (err.status === 429 && (err.code === "rate_limited" || err.code === "unknown")) {
    return { code: "rate_limited", message: err.code === "unknown" ? "Too many requests. Please try again shortly." : err.message, action: RETRY, retryAfter: err.retryAfter ?? DEFAULT_RETRY_AFTER };
  }
  return { code: err.code, message: err.message, action: err.action === "relogin" ? login() : err.action ? BY_SERVER_ACTION[err.action] : null, retryAfter: null };
}
