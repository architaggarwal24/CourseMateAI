"use client";

import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { reducedMotion } from "@/components/fx/motion";
import type { RoomConfig } from "@/lib/looks/room";
import { liteMode } from "@/lib/lite";
import { deskSound } from "@/lib/sound/desk";
import { LampHead } from "./art";
import { createLight, type RoomLight } from "./light";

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
 * The room's light and its switch. `root` holds the two canvases and the papers. `wakes`: the day's first light, when the
 * lamp comes on by itself (Today). `repaint`: anything the light's colour or reach depends on.
 */
export function useLamp(root: RefObject<HTMLElement | null>, { wakes = false, follow = true, papers, repaint = "" }: { wakes?: boolean; follow?: boolean; papers?: string; repaint?: string }) {
  const chain = useRef<HTMLButtonElement>(null), light = useRef<RoomLight | null>(null), lit = useRef(true);
  const [on, setOn] = useState(true);
  const [waking, setWaking] = useState(false);

  useEffect(() => {
    const room = root.current;
    if (!room) return;
    const wake = wakes && firstLight();
    const l = createLight(room, { initial: wake || !lit.current ? 0 : 1, follow, papers });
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
    return () => { gone = true; setWaking(false); l.destroy(); light.current = null; };
  }, [root, wakes, follow, papers, repaint]);

  const pull = useCallback(() => {
    lit.current = !lit.current;
    light.current?.set(lit.current ? 1 : 0);
    setOn(lit.current);
    deskSound("lamp");
  }, []);
  return { on, waking, pull, chain };
}

export default function Lamp({ kind, on, pull, chain, className }: { kind: RoomConfig["lamp"]; on: boolean; pull(): void; chain: RefObject<HTMLButtonElement | null>; className?: string }) {
  return (
    <div className={className ?? "room-lamp"} data-lamp="">
      <button type="button" className="room-lamp__head" data-lamp-head="" onClick={pull} aria-pressed={on} aria-label="Desk lamp"><LampHead kind={kind} /></button>
      {/* the same switch for a hand that reaches for the chain; the lamp above is the one with the name */}
      <button type="button" ref={chain} className="room-lamp__chain" onClick={pull} tabIndex={-1} aria-hidden="true" />
    </div>
  );
}
