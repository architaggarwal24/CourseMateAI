"use client";

import { useRef, type CSSProperties, type HTMLAttributes, type ReactNode } from "react";
import type { RoomConfig, Sky } from "@/lib/looks/room";
import { cn } from "@/lib/utils";
import Lamp, { useLamp } from "./Lamp";
import "./room.css";

/** A sheet on the desk. Its soft shadow points away from the lamp (light.ts moves it). */
export function Paper({ className, sheet, tilt = 0, children, ...rest }: HTMLAttributes<HTMLElement> & { sheet?: string; tilt?: number; children: ReactNode }) {
  return (
    <section {...rest} data-paper="" className={cn("room-paper", className)} style={{ "--tilt": `${tilt}deg` } as CSSProperties}>
      <span className="room-paper__shadow" data-paper-shadow="" aria-hidden="true" />
      <div className={cn("room-paper__sheet", sheet)}>{children}</div>
    </section>
  );
}

/** Today's room: the wall, the desk, the light and the lamp with its pull chain. What lies in it is the screen's (`children`); `behind` is what stands on the wall. */
export default function Room({ config, sky, behind, children }: { config: RoomConfig; sky: Sky; behind?: ReactNode; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const { on, waking, pull, chain } = useLamp(ref, { wakes: true, repaint: `${sky}|${config.wall}|${config.light}|${config.size}` });
  return (
    <div ref={ref} className="room" data-waking={waking || undefined}>
      <div className="room__scroll" data-room-scroll="">
        <div className="room__scene">
          <div className="room__pin room__pin--pool" aria-hidden="true"><canvas data-light="pool" /></div>
          <div className="room__pin room__pin--veil" aria-hidden="true"><canvas data-light="veil" /></div>
          <div className="room__wall" aria-hidden="true" /><div className="room__desk" aria-hidden="true" />
          {behind}
          {children}
          <Lamp kind={config.lamp} on={on} pull={pull} chain={chain} />
        </div>
      </div>
    </div>
  );
}
