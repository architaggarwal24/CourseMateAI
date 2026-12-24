"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import Link from "next/link";
import { portalClick, usePortalHref } from "@/components/shell/PortalLink";
import { useFocusClock } from "@/hooks/useFocusClock";
import { useFocusMode } from "@/hooks/useFocusMode";
import { clock, FOCUS_MS } from "@/lib/game/focus";
import { STATIONS } from "@/lib/sound/ambient";
import { deskSound } from "@/lib/sound/desk";
import { cn } from "@/lib/utils";
import { readRoom, type Thing as ThingId } from "@/lib/looks/room";
import { Cat, Dial, Mug, Plant, Radio } from "./art";
import { useStudio } from "./studio-store";
import { useRoom } from "./useRoom";

const ChampionFigure = dynamic(() => import("./ChampionFigure"), { ssr: false });

/**
 * A thing standing along the desk's back edge, with its label under it. While the studio is open it is dragged to
 * another spot (it still works when it is only pressed); the arrow keys with Alt move it too.
 */
function Thing({ id, label, className, children }: { id: ThingId; label: ReactNode; className?: string; children: ReactNode }) {
  const at = useRoom().moved[id], open = useStudio((s) => s.open);
  const drag = useRef<{ x: number; y: number; w: number; h: number; far: boolean } | null>(null);
  const [by, setBy] = useState<[number, number] | null>(null);
  const [mx, my] = [(at?.[0] ?? 0) + (by?.[0] ?? 0), (at?.[1] ?? 0) + (by?.[1] ?? 0)];
  const save = (x: number, y: number) => { const { edit } = useStudio.getState(); edit({ moved: { ...readRoom().moved, [id]: [x, y] } }, `thing-${id}`); };
  const down = (e: PointerEvent<HTMLDivElement>) => {
    const room = e.currentTarget.closest(".room")?.getBoundingClientRect();
    if (room && e.button === 0) drag.current = { x: e.clientX, y: e.clientY, w: room.width, h: 50 * parseFloat(getComputedStyle(document.documentElement).fontSize), far: false };
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    if (!d.far && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 6) return;
    if (!d.far) { d.far = true; e.currentTarget.setPointerCapture?.(e.pointerId); }
    setBy([((e.clientX - d.x) / d.w) * 100, ((e.clientY - d.y) / d.h) * 100]);
  };
  const up = () => { if (drag.current?.far) save(mx, my); drag.current = null; setBy(null); };
  const onKey = (e: KeyboardEvent) => {
    const step = { ArrowLeft: [-2, 0], ArrowRight: [2, 0], ArrowUp: [0, -2], ArrowDown: [0, 2] }[e.key];
    if (e.altKey && step) { e.preventDefault(); e.stopPropagation(); save(mx + step[0], my + step[1]); }
  };
  const edit = open ? { onPointerDownCapture: down, onPointerMove: move, onPointerUp: up, onPointerCancel: up, onKeyDownCapture: onKey, onClickCapture: (e: React.MouseEvent) => { if (by) { e.preventDefault(); e.stopPropagation(); } }, "data-arrange": "" } : {};
  return <div className={cn("room-thing", className)} style={{ "--mx": mx, "--my": my } as CSSProperties} {...edit}>{children}<span className="room-tag">{label}</span></div>;
}

/** A label with a shorter form for a phone, where four things stand side by side. */
const Two = ({ wide, short }: { wide: string; short: string }) => <><span className="room-tag__wide">{wide}</span><span className="room-tag__short">{short}</span></>;

/** Your streak, alive: water it, and it blooms on the day every quest is done. */
export function PlantThing({ streak, freezes, bloom }: { streak: number; freezes: number; bloom: boolean }) {
  const ref = useRef<HTMLButtonElement>(null);
  const [said, setSaid] = useState<string | null>(null);
  useEffect(() => { if (!said) return; const t = setTimeout(() => setSaid(null), 3600); return () => clearTimeout(t); }, [said]);
  const water = () => {
    deskSound("drop");
    const el = ref.current;
    el?.removeAttribute("data-wet"); void el?.offsetWidth; el?.setAttribute("data-wet", "");
    setSaid(bloom ? "In bloom today" : freezes > 0 ? `${freezes} streak ${freezes === 1 ? "freeze" : "freezes"} saved` : "Finish the quests and it blooms");
  };
  return (
    <Thing id="plant" label={<span aria-live="polite">{said ?? <Two wide={`${streak}-day streak`} short={`${streak} ${streak === 1 ? "day" : "days"}`} />}</span>}>
      <button ref={ref} type="button" onClick={water} aria-label={`Your streak plant, ${streak} ${streak === 1 ? "day" : "days"}${bloom ? ", in bloom" : ""}. Water it`}><Plant bloom={bloom} /></button>
    </Thing>
  );
}

/** Rain, fire or waves to study to. Only ever started by hand. */
export function RadioThing() {
  const sound = useFocusMode((s) => s.sound), setSound = useFocusMode((s) => s.setSound);
  const i = Math.max(0, STATIONS.findIndex((s) => s.id === sound));
  const turn = () => { deskSound("tick"); setSound(STATIONS[(i + 1) % STATIONS.length].id); };
  return (
    <Thing id="radio" label={i ? STATIONS[i].label : "Radio off"}>
      <button type="button" onClick={turn} aria-label={`Radio, ${STATIONS[i].label.toLowerCase()}. Change station`}><Radio station={i} /></button>
    </Thing>
  );
}

const MAX = 60, STEP = 5;

/**
 * The focus timer: a kitchen timer you turn. The same focus mode as everywhere (useFocusMode), with any length from 5 to
 * 60 minutes: turn it and let go to start, press it to pause, turn it to zero to stop.
 */
export function DialThing() {
  const { on, phase, pausedLeft, start, exit, togglePause } = useFocusMode();
  const left = useFocusClock({ keepSound: true, onPhase: useCallback(() => deskSound("bell"), []) });
  const [drag, setDrag] = useState<number | null>(null);                 // minutes under the hand, while turning
  const turn = useRef<{ angle: number; min: number; moved: number; x: number; y: number; step: number } | null>(null);
  const minutes = drag ?? left / 60_000;
  const paused = on && pausedLeft !== null;

  const set = (m: number) => {
    const to = Math.max(0, Math.min(MAX, m));
    if (to === 0) { if (on) exit({ keepSound: true }); } else start(to * 60_000);
  };
  const press = () => { deskSound("tick"); if (on) togglePause(); else start(FOCUS_MS); };
  const angleAt = (e: PointerEvent) => {
    const r = e.currentTarget.getBoundingClientRect();
    return (Math.atan2(e.clientX - r.left - r.width / 2, r.top + r.height / 2 - e.clientY) * 180) / Math.PI;
  };
  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    turn.current = { angle: angleAt(e), min: left / 60_000, moved: 0, x: e.clientX, y: e.clientY, step: Math.round(left / 60_000 / STEP) };
  };
  const moveTo = (e: PointerEvent<HTMLDivElement>) => {
    const t = turn.current;
    if (!t) return;
    t.moved = Math.max(t.moved, Math.hypot(e.clientX - t.x, e.clientY - t.y));
    const a = angleAt(e);
    let d = a - t.angle;
    if (d > 180) d -= 360; if (d < -180) d += 360;                       // over the top
    t.angle = a;
    if (t.moved < 5) return;                                             // still a press
    t.min = Math.max(0, Math.min(MAX, t.min + d / 6));
    const step = Math.round(t.min / STEP);
    if (step !== t.step) { t.step = step; deskSound("tick"); }
    setDrag(t.min);
  };
  const up = () => {
    const t = turn.current;
    turn.current = null;
    setDrag(null);
    if (!t) return;
    if (t.moved < 5) press(); else set(Math.round(t.min / STEP) * STEP);
  };
  const cancel = () => { turn.current = null; setDrag(null); };
  const onKey = (e: KeyboardEvent) => {
    const now = Math.ceil(left / 60_000), by = { ArrowUp: STEP, ArrowRight: STEP, ArrowDown: -STEP, ArrowLeft: -STEP }[e.key];
    if (by !== undefined) { e.preventDefault(); deskSound("tick"); set(Math.round(now / STEP) * STEP + by); }
    else if (e.key === "Home") { e.preventDefault(); set(0); }
    else if (e.key === "End") { e.preventDefault(); set(MAX); }
    else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); press(); }
  };
  const shown = Math.round(minutes / STEP) * STEP;
  const label = drag !== null ? (shown ? `${shown} min` : "Stop") : !on ? <Two wide="Focus timer" short="Focus" /> : `${phase === "break" ? "Rest " : ""}${clock(left)}${paused ? ", paused" : ""}`;
  return (
    <Thing id="timer" label={<span className="num">{label}</span>} className="room-thing--dial">
      <div role="slider" tabIndex={0} className="room-dial" data-turning={drag !== null || undefined}
        aria-label="Focus timer" aria-valuemin={0} aria-valuemax={MAX} aria-valuenow={Math.ceil(minutes)}
        aria-valuetext={on ? `${Math.ceil(minutes)} minutes of ${phase === "break" ? "rest" : "focus"} left${paused ? ", paused" : ""}` : "Off. Enter starts 25 minutes"}
        onPointerDown={down} onPointerMove={moveTo} onPointerUp={up} onPointerCancel={cancel} onKeyDown={onKey}>
        <Dial minutes={minutes} />
      </div>
    </Thing>
  );
}

/** Your champion, waiting. It is the way into the Hero world, through the portal. */
export function ChampionThing({ level }: { level: number }) {
  const href = usePortalHref("hero");
  return (
    <Thing id="champion" label={`Level ${level}`}>
      <Link href={href} onClick={portalClick("hero", href)} className="room-champion" aria-label={`Your champion, level ${level}. Enter the Hero world`}><ChampionFigure /></Link>
    </Thing>
  );
}

/** A mug of something warm. Take a sip. */
export function MugThing() {
  const ref = useRef<HTMLButtonElement>(null);
  const [sips, setSips] = useState(0);
  const sip = () => { deskSound("drop"); const el = ref.current; el?.removeAttribute("data-wet"); void el?.offsetWidth; el?.setAttribute("data-wet", ""); setSips((n) => n + 1); };
  return <Thing id="mug" label={<span aria-live="polite">{sips ? `${sips} ${sips === 1 ? "sip" : "sips"}` : "Still warm"}</span>}><button ref={ref} type="button" onClick={sip} aria-label="Your mug. Take a sip"><Mug /></button></Thing>;
}

/** The cat. Asleep, on the sill when there is a window; stroke it and it opens its eyes for a moment. */
export function CatThing({ sill }: { sill?: boolean }) {
  const [awake, setAwake] = useState(false);
  useEffect(() => { if (!awake) return; const t = setTimeout(() => setAwake(false), 1600); return () => clearTimeout(t); }, [awake]);
  const cat = <button type="button" onClick={() => { deskSound("purr"); setAwake(true); }} aria-label="The cat. Stroke it" className={sill ? "room-sill" : undefined}><Cat awake={awake} /></button>;
  return sill ? cat : <Thing id="cat" label={awake ? "Awake" : "Asleep"}>{cat}</Thing>;
}
