/** @vitest-environment node */
import { describe, expect, it, vi } from "vitest";
import { offenders, sources } from "@/test/source";
import { authLogger, error, redact, warn } from "./log";

describe("server logs are scrubbed", () => {
  it("an email, a key, a bearer token or a password in a message becomes a placeholder", () => {
    const line = redact("sign-in failed for jane@example.test with key sk-demo-1234567890abcdef, Authorization: Bearer abc.def-ghi, password=hunter22 and nvapi-AAAAAAAAAAAAAAAA");
    expect(line).toBe("sign-in failed for [email] with key [key], Authorization: [redacted] [token], password=[redacted] and [key]");
    expect(redact("battle 3f2a: phase 2 questions failed: 429 rate limited")).toBe("battle 3f2a: phase 2 questions failed: 429 rate limited");
  });

  it("warn() scrubs every part it is given, errors and objects too", () => {
    const spy = vi.spyOn(console, "warn").mockImplementation(() => {});
    warn("[x] failed", new Error("no user bob@example.test"), { to: "a@b.io" });
    expect(spy.mock.calls[0]).toEqual(["[x] failed", "Error: no user [email]", '{"to":"[email]"}']);
    spy.mockRestore();
  });

  // Audit run 16: a failed query's error quotes its parameters (a session token, a note's text), and Better Auth
  // logs its own errors; neither may reach the logs (or Workers Issues) as they are.
  it("a failed query's parameters are cut, whatever they hold", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const e = new Error('Failed query: select * from "session" where "token" = ?\nparams: k2N8qLz0VbXa9PtR4wYc7MeJ1sUdH6Gf');
    e.name = "DrizzleQueryError";
    error("[x] failed", e, 'Failed query: update notes set body = ?\nparams: my private note,7');
    expect(spy.mock.calls[0]).toEqual(["[x] failed", 'DrizzleQueryError: Failed query: select * from "session" where "token" = ? [params removed]',
      "Failed query: update notes set body = ? [params removed]"]);
    spy.mockRestore();
  });

  it("Better Auth's own log lines go through the same scrubber", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    authLogger.log?.("error", "INTERNAL_SERVER_ERROR", new Error("Failed query: select 1\nparams: k2N8qLz0VbXa9PtR4wYc7MeJ1sUdH6Gf, jane@example.test"));
    expect(JSON.stringify(spy.mock.calls)).not.toMatch(/k2N8qLz0|jane@example/);
    expect(spy.mock.calls[0][0]).toBe("[better-auth] INTERNAL_SERVER_ERROR");
    spy.mockRestore();
  });

  it("server code logs through it, never console.* directly", () => {
    expect(offenders(sources(/\.ts$/, "server"), /\bconsole\.(log|warn|error|info)\b/)).toEqual(["server/log.ts"]);
  });
});
