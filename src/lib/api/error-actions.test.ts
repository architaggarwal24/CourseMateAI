import { describe, expect, it } from "vitest";
import { parseApiError } from "@/lib/api/errors";
import { DEFAULT_RETRY_AFTER, NETWORK_ERROR_MESSAGE, describeError } from "./error-actions";

const err = (status: number, code: string, message: string, action: string | null = null, details: object | null = null, retryAfterHeader?: string) =>
  parseApiError(status, { error: { code, message, action, details } }, undefined, retryAfterHeader);

describe("describeError: the button each error code calls for", () => {
  it("plan_limit and feature_locked (action plans) -> See plans", () => {
    const info = describeError(err(429, "plan_limit", "You've used today's 25 AI calls.", "plans", { limit: "ai_calls_day" }));
    expect(info.action).toMatchObject({ kind: "plans", label: "See plans", href: "/account/usage" });
    expect(describeError(err(403, "feature_locked", "Exam mode comes with the Sage plan.", "plans")).action?.kind).toBe("plans");
  });

  it("session_expired -> Re-upload", () => {
    expect(describeError(err(400, "session_expired", "Gone.", "reupload")).action).toMatchObject({ kind: "reupload", label: "Re-upload" });
  });

  it("unauthenticated -> Log in, and back to the page you were on", () => {
    window.history.replaceState(null, "", "/study?tab=quiz");
    expect(describeError(err(401, "unauthenticated", "Please log in.", "relogin")).action)
      .toMatchObject({ kind: "login", label: "Log in", href: "/login?next=%2Fstudy%3Ftab%3Dquiz" });
  });

  it("rate_limited -> Retry with the wait from details, else the Retry-After header, else a default", () => {
    const fromDetails = describeError(err(429, "rate_limited", "Slow down.", "retry", { retry_after_seconds: 30 }));
    expect([fromDetails.action?.kind, fromDetails.retryAfter]).toEqual(["retry", 30]);
    expect(describeError(err(429, "rate_limited", "Slow down.", "retry", null, "12")).retryAfter).toBe(12);
    expect(describeError(err(429, "rate_limited", "Slow down.", "retry")).retryAfter).toBe(DEFAULT_RETRY_AFTER);
  });

  it("a 429 with no error body is treated as rate_limited", () => {
    const info = describeError(parseApiError(429, null, undefined, "7"));
    expect([info.code, info.action?.kind, info.retryAfter]).toEqual(["rate_limited", "retry", 7]);
  });

  it("other codes follow the server's action field, and no action means no button", () => {
    expect(describeError(err(400, "document_not_ready", "Wait.", "retry")).action?.kind).toBe("retry");
    expect(describeError(err(400, "document_failed", "Bad file.", "reupload")).action?.kind).toBe("reupload");
    expect(describeError(err(422, "invalid_input", "Bad input.")).action).toBeNull();
  });

  it("an error that never got an answer is 'couldn't reach the server' + Retry, never the browser's raw text", () => {
    const info = describeError(new TypeError("Failed to fetch"));
    expect([info.code, info.message, info.action?.kind]).toEqual(["network_error", NETWORK_ERROR_MESSAGE, "retry"]);
    expect(describeError(new TypeError("x"), "Nothing was saved.").message).toBe("Nothing was saved.");
    expect(describeError(null).action?.kind).toBe("retry");
  });
});
