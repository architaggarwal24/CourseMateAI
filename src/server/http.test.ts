/** @vitest-environment node */
import { afterEach, describe, expect, it, vi } from "vitest";
import { assertSameOrigin, HttpError, missingTableHint, toResponse } from "./http";

afterEach(() => vi.restoreAllMocks());

describe("an empty database", () => {
  // A fresh clone has an empty local D1: every query fails with "no such table". Say what to run, once, in plain words.
  it("is recognised anywhere in the error's causes, and the log says which command fixes it", () => {
    const d1 = new Error("Failed query: select ... from \"session\"", { cause: new Error("D1_ERROR: no such table: session: SQLITE_ERROR") });
    expect(missingTableHint(d1, "development")).toMatch(/npm run db:migrate:local/);
    expect(missingTableHint(d1, "production")).toMatch(/npm run db:migrate:remote/);
    expect(missingTableHint(new Error("something else"), "development")).toBeNull();
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(toResponse(d1).status).toBe(500);
    expect(logged.mock.calls.flat().join(" ")).toMatch(/db:migrate/);
  });
});

describe("a change must come from this site", () => {
  const send = (headers: Record<string, string>, method = "DELETE") =>
    () => assertSameOrigin(new Request("https://app.example/api/v1/documents/d1", { method, headers }));

  it("accepts this site's own origin, and reads (GET) are never checked", () => {
    expect(send({ origin: "https://app.example", "sec-fetch-site": "same-origin" })).not.toThrow();
    expect(send({ "sec-fetch-site": "cross-site" }, "GET")).not.toThrow();
  });

  it("refuses another origin", () => {
    expect(send({ origin: "https://evil.example" })).toThrow(HttpError);
    expect(send({ origin: "null" })).toThrow(HttpError);
  });

  // Run 11 hardening: a browser marks a request from another site with Sec-Fetch-Site, even where it leaves Origin
  // out, so the one-click delete and restore do not lean on SameSite cookie defaults.
  it("refuses a request the browser marks as cross-site, even without an Origin header", () => {
    expect(send({ "sec-fetch-site": "cross-site" })).toThrow(HttpError);
    expect(send({ "sec-fetch-site": "cross-site", origin: "https://app.example" })).toThrow(HttpError);
  });

  it("still accepts a server-to-server call that sends neither header", () => {
    expect(send({})).not.toThrow();
  });
});
