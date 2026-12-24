// Putting a card back takes away the stamp's own movement and nothing else. Cancelling the card's entrance too left it
// invisible: motion/react holds opacity 0 until its fade-in has run.
import { describe, expect, it, vi } from "vitest";
import { move, unstamp } from "./stamping";

describe("unstamp", () => {
  it("cancels what the stamp started and leaves the card's entrance running", () => {
    const root = document.createElement("div");
    root.innerHTML = `<section class="review-card"></section>`;
    const card = root.firstElementChild!, running: { id: string; cancel: () => void; finished: Promise<void> }[] = [];
    card.getAnimations = () => running as unknown as Animation[];
    card.animate = ((_: unknown, o: KeyframeAnimationOptions) => { const a = { id: o.id ?? "", cancel: vi.fn(), finished: Promise.resolve() }; running.push(a); return a; }) as unknown as Element["animate"];
    card.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300 });      // the entrance
    void move(card, [{ opacity: 1 }, { opacity: 0 }], { duration: 240 });
    unstamp(root);
    expect(running).toHaveLength(2);
    expect(running[0].cancel).not.toHaveBeenCalled();
    expect(running[1].cancel).toHaveBeenCalledOnce();
  });
});
