// The one place that talks HTTP to the app's own API (/api/v1, src/app/api/v1): the address, the login cookie, the
// player's time zone, JSON in and out, and what a failure means. paths.test.ts checks that every path asked for
// here has a route. (Signing in talks to /api/auth: lib/auth/auth-api.ts.)
import { ROUTES } from "../routes";
import { ApiError, parseApiError } from "./errors";

/**
 * Every call goes to THIS origin, so there is no CORS and the login cookie (HttpOnly, SameSite=Lax, Secure over https)
 * belongs to the site the user is on. Server-side rendering has no origin to be relative to, so it names the site.
 * (An absolute URL either way: `Request` objects need one outside a real browser too.)
 */
const SERVER_SIDE_ORIGIN = (process.env.BETTER_AUTH_URL || "http://localhost:3000").replace(/\/+$/, "");
const API_BASE_URL = `${typeof window === "undefined" ? SERVER_SIDE_ORIGIN : window.location.origin}/api/v1`;

/** Raised on window when a request fails because its document is gone (expired, removed or never uploaded). */
export const DOCUMENT_GONE_EVENT = "cmai:document-gone";

type Method = "GET" | "POST" | "PUT" | "DELETE";
export interface CallOptions {
  /** Left out where undefined or null. */
  query?: Record<string, string | number | boolean | null | undefined>;
  /** Sent as JSON; a file is sent as it is. */
  body?: unknown;
  headers?: Record<string, string>;
  signal?: AbortSignal;
}

/** A path with its values encoded: at`/documents/${id}/pages`. */
export const at = (parts: TemplateStringsArray, ...values: (string | number)[]): string =>
  parts.reduce((path, part, i) => path + encodeURIComponent(String(values[i - 1])) + part);

/** The game's "day" (streaks, daily quests, caps) follows the player. */
export const timeZone = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ""; } catch { return ""; } })();

function requestFor(method: Method, path: string, { query, body, headers, signal }: CallOptions): Request {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(query ?? {})) if (value !== undefined && value !== null) search.set(key, String(value));
  const file = body instanceof Blob;
  return new Request(`${API_BASE_URL}${path}${search.size ? `?${search}` : ""}`, {
    method, signal, credentials: "include",
    keepalive: method === "DELETE",                                // sent as the page closes, too (lib/undo.ts)
    headers: { ...(timeZone && { "x-timezone": timeZone }), ...(body !== undefined && !file && { "content-type": "application/json" }), ...headers },
    body: body === undefined ? undefined : file ? body : JSON.stringify(body),
  });
}

// ── The plain client: the caller decides what a 401 or a refusal means ──────────────────────────────────────────────

export interface RawResult<T> { data?: T; error?: unknown; response: Response }

async function raw<T>(method: Method, path: string, options: CallOptions = {}): Promise<RawResult<T>> {
  const response = await fetch(requestFor(method, path, options));
  const body = await response.json().catch(() => undefined);
  return response.ok ? { data: body as T, response } : { error: body, response };
}

/**
 * Never throws on an HTTP error and has no side effects (the login form, "am I logged in?", optional data). Throws
 * only when there was no answer at all.
 */
export const rawApi = {
  GET: <T = any>(path: string, options?: CallOptions) => raw<T>("GET", path, options),
  POST: <T = any>(path: string, options?: CallOptions) => raw<T>("POST", path, options),
  PUT: <T = any>(path: string, options?: CallOptions) => raw<T>("PUT", path, options),
  DELETE: <T = any>(path: string, options?: CallOptions) => raw<T>("DELETE", path, options),
};

// ── The app's client: a failure is an ApiError, after what every failure means everywhere ───────────────────────────

/** Refusals the screens already explain: kept out of the console. */
const EXPECTED_CODES = new Set([
  "session_expired", "document_not_found", "battle_in_progress", "not_enough_focus", "invalid_move",
  "question_not_current", "battle_finished", "choice_pending", "node_unreachable",
]);

/** What a failed response means everywhere (401: back to /login; a vanished document: DOCUMENT_GONE_EVENT), then the ApiError. */
export async function throwForResponse(res: Response): Promise<never> {
  const body = await res.json().catch(() => null);
  const apiErr = parseApiError(res.status, body, undefined, res.headers.get("Retry-After"));

  // The server no longer has the document the request was about: let the Study workspace re-check it and
  // show its "upload it again" state instead of each screen failing on its own.
  if (typeof window !== "undefined" && (apiErr.code === "session_expired" || apiErr.code === "document_not_found")) {
    window.dispatchEvent(new CustomEvent(DOCUMENT_GONE_EVENT));
  }

  if (res.status === 401 && (apiErr.action === "relogin" || apiErr.code === "unknown")) {
    if (typeof window !== "undefined") window.location.href = ROUTES.loginFromHere();
    throw new ApiError(401, {
      code: apiErr.code, action: "relogin", details: apiErr.details,
      message: "Session expired. Please log in again.",
    });
  }
  // A warning, not an error: in development console.error would also pop Next's full-screen error overlay over a
  // failure the screen already shows.
  if (res.status >= 500 || !EXPECTED_CODES.has(apiErr.code)) console.warn(`API error ${res.status}:`, body);
  throw apiErr;
}

/** The response itself, for an answer that isn't JSON (a stream, a file). Throws an ApiError like `api`. */
export async function apiResponse(method: Method, path: string, options: CallOptions = {}): Promise<Response> {
  const res = await fetch(requestFor(method, path, options));
  if (!res.ok) await throwForResponse(res);
  return res;
}

const json = <T>(method: Method, path: string, options?: CallOptions): Promise<T> =>
  apiResponse(method, path, options).then((res) => res.json() as Promise<T>);

// The same GET asked for twice at once is one request, and every caller gets its own copy of the answer. (One that can
// be aborted is never shared: aborting it would fail the other caller.)
const inFlight = new Map<string, Promise<unknown>>();
async function sharedGet<T>(path: string, options: CallOptions = {}): Promise<T> {
  if (options.signal) return json<T>("GET", path, options);
  const key = `${path}\n${JSON.stringify(options.query ?? {})}`;
  let pending = inFlight.get(key);
  if (!pending) {
    pending = json("GET", path, options);
    inFlight.set(key, pending);
    const done = () => { inFlight.delete(key); };
    pending.then(done, done);
  }
  return structuredClone(await pending) as T;
}

/** Resolves with the answer's data; on any HTTP error throws an ApiError (see throwForResponse). */
export const api = {
  GET: <T = any>(path: string, options?: CallOptions) => sharedGet<T>(path, options),
  POST: <T = any>(path: string, options?: CallOptions) => json<T>("POST", path, options),
  PUT: <T = any>(path: string, options?: CallOptions) => json<T>("PUT", path, options),
  DELETE: <T = any>(path: string, options?: CallOptions) => json<T>("DELETE", path, options),
};
