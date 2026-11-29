import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useReducedMotion } from "./useReducedMotion";

afterEach(() => { document.documentElement.classList.remove("reduce-animations"); vi.unstubAllGlobals(); });

function stubMatchMedia(matches: boolean) {
  const listeners = new Set<() => void>();
  const mql = { matches, addEventListener: (_: string, f: () => void) => listeners.add(f), removeEventListener: (_: string, f: () => void) => listeners.delete(f) };
  vi.stubGlobal("matchMedia", () => mql);
  return { set(v: boolean) { mql.matches = v; listeners.forEach((f) => f()); } };
}

describe("useReducedMotion", () => {
  it("follows the OS setting, live", () => {
    const os = stubMatchMedia(false);
    const { result } = renderHook(() => useReducedMotion());
    expect(result.current).toBe(false);
    act(() => os.set(true));
    expect(result.current).toBe(true);
  });

  it("follows the in-app Reduce animations switch, live", async () => {
    stubMatchMedia(false);
    const { result } = renderHook(() => useReducedMotion());
    await act(async () => { document.documentElement.classList.add("reduce-animations"); await Promise.resolve(); });
    expect(result.current).toBe(true);
  });
});
