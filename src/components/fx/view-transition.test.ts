import { afterEach, describe, expect, it, vi } from "vitest";
import { withViewTransition } from "./view-transition";

const doc = document as unknown as { startViewTransition?: unknown };
afterEach(() => { delete doc.startViewTransition; document.documentElement.classList.remove("reduce-animations"); vi.restoreAllMocks(); });

describe("withViewTransition", () => {
  it("wraps the update in a view transition when the browser has one", () => {
    const start = vi.fn((cb: () => void) => { cb(); return { finished: Promise.resolve() }; });
    doc.startViewTransition = start;
    const update = vi.fn();
    withViewTransition(update);
    expect(start).toHaveBeenCalledTimes(1);
    expect(update).toHaveBeenCalledTimes(1);
  });
  it("just updates without View Transitions", () => {
    const update = vi.fn();
    withViewTransition(update);
    expect(update).toHaveBeenCalledTimes(1);
  });
  it("just updates with reduced motion (the in-app switch)", () => {
    const start = vi.fn();
    doc.startViewTransition = start;
    document.documentElement.classList.add("reduce-animations");
    const update = vi.fn();
    withViewTransition(update);
    expect(start).not.toHaveBeenCalled();
    expect(update).toHaveBeenCalledTimes(1);
  });
});
