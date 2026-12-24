"use client";

import { useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from "react";
import { MAX_CHALK, MAX_POINTS, type Chalk, type RoomConfig } from "@/lib/looks/room";
import { deskSound } from "@/lib/sound/desk";
import { cn } from "@/lib/utils";
import { Sticker } from "./art";
import { useStudio } from "./studio-store";

const line = (p: number[]) => { let d = ""; for (let i = 0; i < p.length; i += 2) d += `${i ? "L" : "M"}${p[i]} ${p[i + 1]}`; return d; };
const round = (n: number) => Math.round(n * 100) / 100;

/**
 * The student's own marks on Today's desk: stickers and chalk (a Custom room; they never leave the browser). While the
 * studio is open, a sticker is dragged, or moved with the arrow keys, and the chalk draws.
 */
export default function Decor({ stickers, chalk }: Pick<RoomConfig, "stickers" | "chalk">) {
  const { open, chalk: color, picked, pick, edit } = useStudio();
  const [drawing, setDrawing] = useState<Chalk | null>(null);
  const drag = useRef<{ i: number; x: number; y: number } | null>(null);
  const [at, setAt] = useState<{ i: number; x: number; y: number } | null>(null);

  /** A place on the desk, in hundredths (lib/looks/room.ts, Sticker). */
  const place = (e: PointerEvent<Element>) => {
    const r = e.currentTarget.closest(".room-decor")!.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * 100, y: ((e.clientY - r.top) / r.height) * 100 };
  };
  const move = (i: number, x: number, y: number) => edit({ stickers: stickers.map((s, j) => (j === i ? { ...s, x, y } : s)) }, `move-${i}`);

  const down = (e: PointerEvent) => {
    if (!color || e.button !== 0) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    const p = place(e);
    setDrawing({ color, points: [round(p.x), round(p.y)] });
  };
  const draw = (e: PointerEvent) => {
    if (!drawing) return;
    const p = place(e), q = drawing.points, n = q.length;
    if (n >= MAX_POINTS || Math.hypot(p.x - q[n - 2], p.y - q[n - 1]) < 0.5) return;
    setDrawing({ ...drawing, points: [...q, round(p.x), round(p.y)] });
  };
  const up = () => {
    if (drawing && drawing.points.length >= 4) { edit({ chalk: [...chalk, drawing].slice(-MAX_CHALK) }); deskSound("pen"); }
    setDrawing(null);
  };

  const onKey = (e: KeyboardEvent, i: number) => {
    const s = stickers[i], step = e.shiftKey ? 5 : 1, by = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
    if (by) { e.preventDefault(); move(i, s.x + by[0], s.y + by[1]); }
    if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); edit({ stickers: stickers.filter((_, j) => j !== i) }); pick(null); }
  };

  return (
    <div className={cn("room-decor", open && "room-decor--open")} data-chalk={color ? "" : undefined} aria-hidden={open ? undefined : true}
      onPointerDown={down} onPointerMove={draw} onPointerUp={up} onPointerCancel={() => setDrawing(null)}>
      <svg className="room-decor__chalk" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        {[...chalk, ...(drawing ? [drawing] : [])].map((c, i) => <path key={i} d={line(c.points)} stroke={c.color} />)}
      </svg>
      {stickers.map((s, i) => {
        const here = at?.i === i ? at : s;
        const style = { "--x": here.x, "--y": here.y, "--turn": `${s.turn}deg`, "--size": s.size } as CSSProperties;
        if (!open) return <span key={i} className="room-sticker" style={style}><Sticker kind={s.kind} /></span>;
        return (
          <button key={i} type="button" className="room-sticker" style={style} aria-pressed={picked === i} aria-label={`${s.kind} sticker, ${i + 1} of ${stickers.length}. Arrow keys move it`}
            onClick={() => pick(i)} onKeyDown={(e) => onKey(e, i)}
            onPointerDown={(e) => { if (color) return; e.stopPropagation(); e.currentTarget.setPointerCapture?.(e.pointerId); const p = place(e); drag.current = { i, x: p.x - s.x, y: p.y - s.y }; pick(i); }}
            onPointerMove={(e) => { const d = drag.current; if (!d || d.i !== i) return; const p = place(e); setAt({ i, x: p.x - d.x, y: p.y - d.y }); }}
            onPointerUp={() => { if (at && drag.current) move(at.i, at.x, at.y); drag.current = null; setAt(null); }}
            onPointerCancel={() => { drag.current = null; setAt(null); }}>
            <Sticker kind={s.kind} />
          </button>
        );
      })}
    </div>
  );
}
