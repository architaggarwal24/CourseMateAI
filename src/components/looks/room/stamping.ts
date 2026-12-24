// The rubber stamp's movement, shared by the card on Today's desk (ReviewDeck) and the Review screen (kit.tsx).
import { reducedMotion } from "@/components/fx/motion";
import { deskSound } from "@/lib/sound/desk";
import type { Rating } from "@/lib/study/review";

/** Each grade's ink, by rating. */
export const INK: Record<Rating, string> = { 1: "var(--lamp-red-ink)", 2: "var(--lamp-ochre)", 3: "var(--lamp-green)", 4: "var(--lamp-blue)" };

/** Marks the animations started here, so that unstamp() leaves the card's own entrance alone. */
const OURS = "room-stamp";

/** The browser's own animation, or nothing under reduced motion. Resolves when it ends. */
export function move(el: Element | null | undefined, frames: Keyframe[], opts: KeyframeAnimationOptions): Promise<unknown> {
  if (!el || typeof el.animate !== "function" || reducedMotion()) return Promise.resolve();
  return el.animate(frames, { easing: "cubic-bezier(.4,0,.3,1)", id: OURS, ...opts }).finished.catch(() => {});
}
const pause = (ms: number) => new Promise((r) => setTimeout(r, reducedMotion() ? 0 : ms));

/** The stamp flies to the card's corner and lands (`landed` shows the mark), you read it, and the card slides away. */
export async function stampCard(card: Element | null | undefined, handle: Element | null | undefined, r: Rating, landed: () => void): Promise<void> {
  let dx = 0, dy = 0;
  if (card && handle) {
    const a = handle.getBoundingClientRect(), b = card.getBoundingClientRect();
    dx = b.right - b.width * 0.2 - a.left - a.width / 2; dy = b.top + b.height * 0.24 - a.top;
    await move(handle, [
      { transform: "none", easing: "cubic-bezier(.3,0,.6,1)" },
      { transform: `translate(${dx * 0.62}px,${dy - 40}px) scale(1.25)`, offset: 0.7, easing: "cubic-bezier(.6,0,1,.6)" },
      { transform: `translate(${dx}px,${dy}px) scale(1.12)` },
    ], { duration: 250, fill: "forwards" });
  }
  deskSound("stamp");
  landed();
  void move(card, [{ transform: "none" }, { transform: "translateY(5px) scale(.992)" }, { transform: "none" }], { duration: 110 });
  void move(handle, [{ transform: `translate(${dx}px,${dy}px) scale(1.12)` }, { transform: `translate(${dx * 0.9}px,${dy - 46}px) scale(1.15)`, opacity: 0 }], { duration: 110, fill: "forwards" });
  await pause(310);
  deskSound("paper");
  const way = { 1: -1, 2: -0.6, 3: 0.6, 4: 1 }[r];
  await move(card, [{ transform: "none", opacity: 1 }, { transform: `translate(${way * 520}px,${r < 3 ? 150 : -170}px) rotate(${way * 16}deg)`, opacity: 0 }], { duration: 240, easing: "cubic-bezier(.7,0,.84,0)", fill: "forwards" });
}

/** The grade wasn't saved: the card and the stamps come back as they were. */
export function unstamp(root: ParentNode | null | undefined): void {
  root?.querySelectorAll(".room-card, .review-card, .room-stamps svg").forEach((el) => el.getAnimations?.().forEach((a) => { if (a.id === OURS) a.cancel(); }));
}
