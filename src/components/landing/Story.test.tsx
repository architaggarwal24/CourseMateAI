import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

// The fighters are a lazy island; here a stub shows whether (and with what) it was mounted.
vi.mock("next/dynamic", () => ({
  default: () => (props: { hero: string; boss: string; still: boolean }) =>
    <span data-testid="fight" data-hero={props.hero} data-boss={props.boss} data-still={String(props.still)} />,
}));

import Story, { STORY_STEPS } from "./Story";

type Callback = (entries: { isIntersecting: boolean; target: Element }[]) => void;
let observed: Element[] = [];
let fire: Callback = () => {};
let options: IntersectionObserverInit | undefined;

function stubObserver() {
  observed = [];
  vi.stubGlobal("IntersectionObserver", class {
    constructor(cb: Callback, opts?: IntersectionObserverInit) { fire = cb; options = opts; }
    observe(el: Element) { observed.push(el); }
    disconnect() {}
  });
}

const reach = (n: number) => act(() => fire([{ isIntersecting: true, target: observed[n - 1] }]));

afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.useRealTimers(); document.documentElement.classList.remove("lite"); });

describe("the landing story", () => {
  it("is five steps of real text, starting at the first, watched along a reading line", () => {
    stubObserver();
    const { container } = render(<Story />);
    expect(screen.getAllByRole("listitem").filter((li) => li.hasAttribute("data-story-step"))).toHaveLength(STORY_STEPS.length);
    expect(screen.getByRole("heading", { name: "Drop in a chapter" })).toBeTruthy();
    expect(container.querySelector(".story")!.getAttribute("data-step")).toBe("1");
    expect(observed).toHaveLength(5);
    expect(options?.rootMargin).toMatch(/%/);
    // the picture beside the words is decorative
    expect(container.querySelector(".story-stage")!.getAttribute("aria-hidden")).toBe("true");
  });

  it("follows the step being read, marks it current, and fetches the fighters only near the end", () => {
    stubObserver();
    const { container } = render(<Story />);
    reach(3);
    expect(container.querySelector(".story")!.getAttribute("data-step")).toBe("3");
    expect(observed[2].getAttribute("aria-current")).toBe("step");
    expect(observed[0].getAttribute("aria-current")).toBeNull();
    expect(screen.queryByTestId("fight")).toBeNull();
    reach(4);
    expect(screen.getByTestId("fight").dataset.hero).toBe("idle");
  });

  it("in the fight the champion strikes now and then", () => {
    vi.useFakeTimers();
    stubObserver();
    render(<Story />);
    reach(5);
    act(() => { vi.advanceTimersByTime(900); });
    expect(screen.getByTestId("fight").dataset.hero).toBe("attack");
    expect(screen.getByTestId("fight").dataset.boss).toBe("hit");
  });

  it("Lite mode: the fighters are drawn still and never strike", () => {
    vi.useFakeTimers();
    document.documentElement.classList.add("lite");
    stubObserver();
    render(<Story />);
    reach(5);
    act(() => { vi.advanceTimersByTime(3000); });
    expect(screen.getByTestId("fight").dataset.still).toBe("true");
    expect(screen.getByTestId("fight").dataset.hero).toBe("idle");
  });
});
