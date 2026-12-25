import { useRef } from "react";
import { useMotionValue, useTransform, type PanInfo } from "motion/react";

const FLING_PX = 120;

/**
 * A card that can be flung right (`onRight`) or left (`onLeft`) to grade it, following the pointer and leaning as it
 * goes (`tilt` degrees). `props` go on the motion element; `right` and `left` fade in the stamp for each side; `wasDrag`
 * is true for the click that ends a drag, which must not count as a tap.
 */
export function useSwipe({ enabled, tilt, onRight, onLeft }: { enabled: boolean; tilt: number; onRight: () => void; onLeft: () => void }) {
  const x = useMotionValue(0);
  const rotate = useTransform(x, [-2 * FLING_PX, 2 * FLING_PX], [-tilt, tilt]);
  const right = useTransform(x, [20, FLING_PX], [0, 1]);
  const left = useTransform(x, [-FLING_PX, -20], [1, 0]);
  const dragged = useRef(false);
  return {
    right, left,
    wasDrag: () => dragged.current,
    style: { x, rotate },
    props: {
      drag: enabled ? ("x" as const) : false, dragSnapToOrigin: true, dragElastic: 0.6,
      onDragStart: () => { dragged.current = true; },
      onDragEnd: (_: unknown, info: PanInfo) => {
        setTimeout(() => { dragged.current = false; }, 0);
        if (info.offset.x > FLING_PX) onRight(); else if (info.offset.x < -FLING_PX) onLeft();
      },
    },
  };
}
