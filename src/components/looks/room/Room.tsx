"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties, type HTMLAttributes, type ReactNode } from "react";
import { reducedMotion } from "@/components/fx/motion";
import { literata } from "@/fonts/looks";
import { liteMode } from "@/lib/lite";
import { deskSound } from "@/lib/sound/desk";
import { cn } from "@/lib/utils";
import { LampHead, skyAt, type Sky } from "./art";
import { createLight, type RoomLight } from "./light";
import "./tokens.css";
import "./room.css";

export const roomClass = `room-look ${literata.variable}`;

/** The window's sky, kept with the clock while the page stays open. */
export function useSky(): Sky {
  const [sky, setSky] = useState<Sky>(() => skyAt(new Date()));
  useEffect(() => { const t = setInterval(() => setSky(skyAt(new Date())), 60_000); return () => clearInterval(t); }, []);
  return sky;
}

/** A sheet on the desk. Its soft shadow points away from the lamp (light.ts moves it). */
export function Paper({ className, sheet, tilt = 0, children, ...rest }: HTMLAttributes<HTMLElement> & { sheet?: string; tilt?: number; children: ReactNode }) {
  return (
    <section {...rest} data-paper="" className={cn("room-paper", className)} style={{ "--tilt": `${tilt}deg` } as CSSProperties}>
      <span className="room-paper__shadow" data-paper-shadow="" aria-hidden="true" />
      <div className={cn("room-paper__sheet", sheet)}>{children}</div>
    </section>
  );
}

const LAMP_DAY = "cmai_lamp_day";
const today = () => { const d = new Date(); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };
/** The lamp moment plays once a day, on the first visit, and never with reduced motion or in Lite mode. */
function firstLight(): boolean {
  if (reducedMotion() || liteMode()) return false;
  try {
    if (localStorage.getItem(LAMP_DAY) === today()) return false;
    localStorage.setItem(LAMP_DAY, today());
    return true;
  } catch { return false; }
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Lamplight's room: the wall, the desk, the light and the lamp with its pull chain. What lies in it is the screen's
 * (`children`); `behind` is what stands on the wall. `tall` is Today's wall; the working screens get a strip.
 */
export default function Room({ sky, tall = false, behind, children }: { sky: Sky; tall?: boolean; behind?: ReactNode; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const chain = useRef<HTMLButtonElement>(null);
  const light = useRef<RoomLight | null>(null);
  const [on, setOn] = useState(true);
  const [waking, setWaking] = useState(false);

  useEffect(() => {
    const room = ref.current;
    if (!room) return;
    const wake = tall && firstLight();
    const l = createLight(room, wake ? 0 : 1);
    light.current = l;
    let gone = false;
    if (wake) {
      setWaking(true);
      void (async () => {
        await wait(620);
        if (gone) return;
        chain.current?.animate([{ transform: "none" }, { transform: "translateY(18px)" }, { transform: "none" }], { duration: 260, easing: "ease-out" });
        deskSound("lamp");
        l.set(1, true); await wait(70);                              // it catches, drops out, and stays
        if (gone) return;
        l.set(0, true); await wait(110);
        if (gone) return;
        l.set(1);
        setWaking(false);
      })();
    }
    return () => { gone = true; l.destroy(); light.current = null; };
  }, [tall, sky]);

  // toasts sit at the body's root: the room's typeface has to be known there too
  useEffect(() => { const h = document.documentElement; h.classList.add(literata.variable); return () => h.classList.remove(literata.variable); }, []);

  const pull = useCallback(() => {
    setOn((was) => { light.current?.set(was ? 0 : 1); return !was; });
    deskSound("lamp");
  }, []);

  return (
    <div ref={ref} className={cn("room", roomClass)} data-sky={sky} data-tall={tall || undefined} data-waking={waking || undefined}>
      <div className="room__scroll" data-room-scroll="">
        <div className="room__scene">
          <div className="room__pin room__pin--pool" aria-hidden="true"><canvas data-light="pool" /></div>
          <div className="room__pin room__pin--veil" aria-hidden="true"><canvas data-light="veil" /></div>
          <div className="room__wall" aria-hidden="true" /><div className="room__desk" aria-hidden="true" />
          {behind}
          {children}
          <div className="room-lamp" data-lamp="">
            <button type="button" className="room-lamp__head" data-lamp-head="" onClick={pull} aria-pressed={on} aria-label="Desk lamp"><LampHead /></button>
            {/* the same switch for a hand that reaches for the chain; the lamp above is the one with the name */}
            <button type="button" ref={chain} className="room-lamp__chain" onClick={pull} tabIndex={-1} aria-hidden="true" />
          </div>
        </div>
      </div>
    </div>
  );
}
