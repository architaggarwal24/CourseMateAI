import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";

const toasts = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), info: vi.fn(), apiError: vi.fn(), dismiss: vi.fn() }));
vi.mock("@/lib/toast", () => ({ toast: toasts }));
import { useArenaBattle } from "./useArenaBattle";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

describe("useArenaBattle", () => {
  it("Retry on a Hunt that failed to start hunts the same creature", async () => {
    const asked: { species?: string }[] = [];
    vi.stubGlobal("fetch", vi.fn(async (req: Request) => {
      if (req.method === "POST" && req.url.endsWith("/arena/battles")) {
        asked.push(await req.json());
        return json(502, { error: { code: "generation_failed", message: "Try again.", action: "retry", details: null } });
      }
      return json(200, { battle: null, run: null, gauntlet: null });
    }));
    const { result } = renderHook(() => useArenaBattle({ documentId: "d1" }));
    await waitFor(() => expect(result.current.phase).toBe("summon"));
    await act(() => result.current.summon("cells", "medium", "quick", "kraken"));
    act(() => toasts.apiError.mock.calls[0][1].onRetry());
    await waitFor(() => expect(asked).toHaveLength(2));
    expect(asked.map((b) => b.species)).toEqual(["kraken", "kraken"]);
  });
});
