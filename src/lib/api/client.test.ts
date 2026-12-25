
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, api, apiErrorMessage, at, parseApiError, rawApi } from "@/lib/api";
import { fetchDocument, fetchDocuments } from "@/lib/study/documents";

// Shape of every error body (server/errors.ts)
const body = (code: string, message: string, action: string | null = null, details: object | null = null) => ({
  error: { code, message, action, details },
});

/** Stub global fetch with a real Response; every call gets a fresh one. Returns the spy so tests can inspect requests. */
function mockFetch(status: number, json?: unknown) {
  const spy = vi.fn(async (_req: Request) =>
    json === undefined
      ? new Response("<html>Bad gateway</html>", { status, headers: { "Content-Type": "text/html" } })
      : new Response(JSON.stringify(json), { status, headers: { "Content-Type": "application/json" } }),
  );
  vi.stubGlobal("fetch", spy);
  return spy;
}

let fakeWindow: { location: { href: string; pathname: string; search: string }; dispatchEvent: ReturnType<typeof vi.fn> };

beforeEach(() => {
  fakeWindow = { location: { href: "/", pathname: "/study", search: "?tab=quiz" }, dispatchEvent: vi.fn() };
  vi.stubGlobal("window", fakeWindow);
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("parseApiError / apiErrorMessage", () => {
  it("reads code, message, action and details from the error contract", () => {
    const e = parseApiError(422, body("validation_error", "Some fields are invalid.", null, { fields: [{ field: "question" }] }));
    expect(e).toBeInstanceOf(ApiError);
    expect([e.status, e.code, e.message, e.action]).toEqual([422, "validation_error", "Some fields are invalid.", null]);
    expect(e.details).toEqual({ fields: [{ field: "question" }] });
  });

  it("drops unknown actions", () => {
    expect(parseApiError(400, body("x", "m", "explode")).action).toBeNull();
  });

  it("falls back when the body is missing or is not in the contract shape", () => {
    expect(parseApiError(502, null).message).toBe("Request failed with status 502");
    expect(parseApiError(502, { detail: "old shape" }).code).toBe("unknown");
    expect(apiErrorMessage(body("x", "Use this."), "fallback")).toBe("Use this.");
    expect(apiErrorMessage({ ok: false, reason: "r" }, "fallback")).toBe("fallback");
    expect(apiErrorMessage(null, "fallback")).toBe("fallback");
  });
});

const ask = () => api.POST("/chat", { body: { question: "q" } });

describe("a failed call", () => {
  it("401 with action=relogin redirects to /login, and back afterwards", async () => {
    mockFetch(401, body("unauthenticated", "Please log in to continue.", "relogin"));
    await expect(ask()).rejects.toMatchObject({
      message: "Session expired. Please log in again.", action: "relogin", status: 401,
    });
    expect(fakeWindow.location.href).toBe("/login?next=%2Fstudy%3Ftab%3Dquiz");
  });

  it("a 401 that is not a login problem does not redirect", async () => {
    mockFetch(401, body("wrong_password", "Your current password is incorrect."));
    await expect(ask()).rejects.toMatchObject({ code: "wrong_password" });
    expect(fakeWindow.location.href).toBe("/");
  });

  it("rate_limited carries its wait: details.retry_after_seconds, else the Retry-After header", async () => {
    mockFetch(429, body("rate_limited", "Too many requests.", "retry", { retry_after_seconds: 60 }));
    await expect(ask()).rejects.toMatchObject({ code: "rate_limited", action: "retry", retryAfter: 60 });
    expect(fakeWindow.dispatchEvent).not.toHaveBeenCalled();

    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(body("rate_limited", "Slow down.", "retry")),
      { status: 429, headers: { "Content-Type": "application/json", "Retry-After": "12" } })));
    await expect(ask()).rejects.toMatchObject({ code: "rate_limited", retryAfter: 12 });
  });

  it("a body-less 429 is an ApiError with no wait given", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 429 })));
    await expect(ask()).rejects.toMatchObject({ status: 429, code: "unknown", retryAfter: null });
  });

  it("other errors carry the server's message, code and action", async () => {
    mockFetch(400, body("session_expired", "Your document session has expired. Please upload your PDF again.", "reupload"));
    await expect(ask()).rejects.toMatchObject({
      message: "Your document session has expired. Please upload your PDF again.",
      code: "session_expired", action: "reupload", status: 400,
    });
    // the Study workspace is told that the document is gone (and re-checks it); nothing else is raised
    expect(fakeWindow.dispatchEvent).toHaveBeenCalledTimes(1);
    expect((fakeWindow.dispatchEvent.mock.calls[0][0] as CustomEvent).type).toBe("cmai:document-gone");
    expect(fakeWindow.location.href).toBe("/");
  });

  it("an error that is not about the document does not raise the document-gone event", async () => {
    mockFetch(400, body("validation_error", "Bad input.", null));
    await expect(ask()).rejects.toMatchObject({ code: "validation_error" });
    expect(fakeWindow.dispatchEvent).not.toHaveBeenCalled();
  });

  it("non-JSON failures (proxy errors) get a generic status message", async () => {
    mockFetch(502, undefined);
    await expect(ask()).rejects.toThrow("Request failed with status 502");
  });
});

describe("a call: address, body and sharing", () => {
  it("sends JSON to the page's own origin under /api/v1, with the login cookie and the player's time zone", async () => {
    const spy = mockFetch(200, { content: "hi" });
    expect(await api.POST("/chat", { body: { question: "What is mitosis?", top_k: 7 } })).toEqual({ content: "hi" });
    const req = spy.mock.calls[0][0];
    expect([req.method, req.url, req.credentials]).toEqual(["POST", "http://localhost:3000/api/v1/chat", "include"]);
    expect(req.headers.get("content-type")).toBe("application/json");
    expect(req.headers.get("x-timezone")).toBe(Intl.DateTimeFormat().resolvedOptions().timeZone);
    expect(await req.json()).toEqual({ question: "What is mitosis?", top_k: 7 });
  });

  it("encodes values in the path and leaves out empty query values", async () => {
    const spy = mockFetch(200, {});
    await api.GET(at`/history/session/${"a/b c"}`, { query: { mode: "chat", limit: 25, before: undefined, after: null } });
    expect(spy.mock.calls[0][0].url).toBe("http://localhost:3000/api/v1/history/session/a%2Fb%20c?mode=chat&limit=25");
  });

  it("sends a file as it is", async () => {
    const spy = mockFetch(200, {});
    await api.PUT("/documents/d/file", { headers: { "content-type": "application/pdf" }, body: new File(["%PDF-1.4"], "a.pdf") });
    expect(spy.mock.calls[0][0].headers.get("content-type")).toBe("application/pdf");
    expect(await spy.mock.calls[0][0].text()).toBe("%PDF-1.4");
  });

  it("identical GETs that are in flight share one network request; POSTs never do", async () => {
    const spy = mockFetch(200, { level: 1, items: [1] });
    const [a, b] = await Promise.all([api.GET("/shop"), api.GET("/shop")]);
    expect(spy).toHaveBeenCalledTimes(1);
    a.items.push(2);
    expect(b.items).toEqual([1]);                                   // each caller has its own copy
    await api.GET("/shop");                                         // finished -> a new request is allowed
    expect(spy).toHaveBeenCalledTimes(2);

    const post = mockFetch(200, {});
    await Promise.all([ask(), ask()]);
    expect(post).toHaveBeenCalledTimes(2);
  });

  it("aborting one caller's GET doesn't fail another's", async () => {
    vi.stubGlobal("fetch", vi.fn((req: Request) => new Promise((resolve, reject) => {
      req.signal.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
      setTimeout(() => resolve(new Response("{}")), 5);
    })));
    const gone = new AbortController();
    const first = api.GET("/arena/leaderboard", { signal: gone.signal }), second = api.GET("/arena/leaderboard");
    gone.abort();
    await expect(first).rejects.toMatchObject({ name: "AbortError" });
    await expect(second).resolves.toEqual({});
  });

  it("rawApi reports errors instead of throwing, with no redirect or global event (login form / auth probe)", async () => {
    mockFetch(401, body("unauthenticated", "Please log in to continue.", "relogin"));
    const { data, error, response } = await rawApi.GET("/auth/me");
    expect(data).toBeUndefined();
    expect(response.status).toBe(401);
    expect(apiErrorMessage(error, "fallback")).toBe("Please log in to continue.");
    expect(fakeWindow.location.href).toBe("/");
    expect(fakeWindow.dispatchEvent).not.toHaveBeenCalled();
  });
});

describe("documents", () => {
  const document = { id: "sid", filename: "notes.pdf", file_hash: "h", status: "ready", error: null, chunks: 4,
    embedding_model: "m", created_at: "t", last_used_at: "t" };

  it("lists my documents", async () => {
    const spy = mockFetch(200, { documents: [document] });
    expect(await fetchDocuments()).toEqual([document]);
    expect(new URL(spy.mock.calls[0][0].url).pathname).toBe("/api/v1/documents");
  });

  it("reads one document's status by id", async () => {
    const spy = mockFetch(200, document);
    expect((await fetchDocument("sid"))?.status).toBe("ready");
    expect(new URL(spy.mock.calls[0][0].url).pathname).toBe("/api/v1/documents/sid");
  });

  it("answers null when the server no longer has the document, and throws for anything else", async () => {
    mockFetch(404, body("document_not_found", "That document couldn't be found."));
    expect(await fetchDocument("gone")).toBeNull();
    mockFetch(500, body("internal", "Something went wrong on our side. Please try again.", "retry"));
    await expect(fetchDocument("sid")).rejects.toMatchObject({ code: "internal" });
  });
});
