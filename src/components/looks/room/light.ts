// The lamp's light (DESIGN.md, sections 3 and 6). Two small textures, each painted once and then only moved by the
// compositor: the pool (warm light and the dark around it) lies on the wall and desk under the papers, and a thin veil of
// the same dark lies over them, so papers stay readable everywhere. The lamp follows the mouse, the keyboard focus, or on
// touch the paper you tap or scroll to, and rests on the review card.
import { reducedMotion } from "@/components/fx/motion";
import { liteMode } from "@/lib/lite";
import { LOOK_AT } from "@/lib/look";

export interface RoomLight {
  /** Lamp on or off (`now`: without the fade). */
  set(level: 0 | 1, now?: boolean): void;
  /** Back to the paper it rests on. */
  rest(): void;
  destroy(): void;
}

const TEX = 320;
const rgb = (hex: string): string => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(",");
const clamp = (a: number, x: number, b: number) => Math.max(a, Math.min(b, x));

interface Options {
  initial?: 0 | 1;
  /** The papers it rests on. */
  papers?: string;
  /** Follow the mouse (Today). The working screens don't: there the lamp goes where you click, tap or type. */
  follow?: boolean;
}

export function createLight(room: HTMLElement, { initial = 1, papers: PAPERS = "[data-paper]", follow = true }: Options = {}): RoomLight {
  const scroller = room.querySelector<HTMLElement>("[data-room-scroll]");
  const pool = room.querySelector<HTMLCanvasElement>("canvas[data-light='pool']")!;
  const veil = room.querySelector<HTMLCanvasElement>("canvas[data-light='veil']")!;
  const lamp = room.querySelector<HTMLElement>("[data-lamp]");
  const head = room.querySelector<HTMLElement>("[data-lamp-head]");
  const css = getComputedStyle(room);
  const val = (n: string) => css.getPropertyValue(n).trim();
  // the tokens may be aliases: let the browser resolve them to rgb through a real property
  const probe = document.createElement("i");
  room.append(probe);
  const colour = (name: string) => {
    probe.style.color = `var(${name})`;
    const m = getComputedStyle(probe).color.match(/[\d.]+/g);
    return m && m.length >= 3 ? m.slice(0, 3).join(",") : rgb(val(name) || "#000000");
  };
  const light = colour("--room-light"), dark = colour("--room-dark");
  probe.remove();

  const still = () => reducedMotion() || liteMode();
  let w = 0, h = 0, side = 0;
  let x = 0, y = 0, tx = 0, ty = 0;
  let level: number = initial, goal: number = initial, painted = -1;
  let raf = 0, held = false, touch = false, dead = false;

  const papers = () => [...room.querySelectorAll<HTMLElement>(PAPERS)];

  /** Paint both textures for a lamp level. The lamp's reach is in room pixels; the texture covers `side` of them. */
  function paint(v: number) {
    painted = v;
    const dim = Number(val("--room-dim")) || 0.5, thin = Number(val("--room-veil")) || 0.16;
    const reach = (((w <= 600 ? 420 : follow ? 640 : 860) * (Number(val("--room-reach")) || 1)) / side) * TEX, c = TEX / 2;
    const grad = (g: CanvasRenderingContext2D, stops: [number, string][]) => {
      const r = g.createRadialGradient(c, c, 0, c, c, reach);
      for (const [at, col] of stops) r.addColorStop(at, col);
      g.fillStyle = r; g.fillRect(0, 0, TEX, TEX);
    };
    for (const [el, a, warm] of [[pool, dim, 0.4], [veil, thin, 0.05]] as const) {
      const g = el.getContext("2d");
      if (!g) return;
      g.clearRect(0, 0, TEX, TEX);
      const off = a * 1.15;                                         // lamp off: the whole room at once
      const mix = (lit: number) => off + (lit - off) * v;
      grad(g, [[0, `rgba(${dark},${mix(0)})`], [0.55, `rgba(${dark},${mix(a * 0.28)})`], [1, `rgba(${dark},${mix(a)})`]]);
      grad(g, [[0, `rgba(${light},${warm * v})`], [0.45, `rgba(${light},${warm * 0.36 * v})`], [0.9, `rgba(${light},0)`]]);
    }
    head?.toggleAttribute("data-lit", v > 0.4);
  }

  function place() {
    const at = `translate3d(${x - side / 2}px,${y - side / 2}px,0)`;
    pool.style.transform = at; veil.style.transform = at;
    const base = room.getBoundingClientRect();
    // read everything first, then write: no layout is forced twice
    const casts = papers().map((p) => [p.querySelector<HTMLElement>("[data-paper-shadow]"), p.getBoundingClientRect()] as const);
    const l = lamp?.getBoundingClientRect();
    const f = level * 0.05;
    for (const [s, r] of casts) {
      if (!s) continue;
      const sx = clamp(-20, (r.left - base.left + r.width / 2 - x) * f, 20), sy = clamp(5, 10 + (r.top - base.top + r.height / 2 - y) * f, 24);
      s.style.transform = `translate(${sx.toFixed(1)}px,${sy.toFixed(1)}px)`;
    }
    if (l && head) {
      const angle = -Math.atan2(x - (l.left - base.left + 48), Math.max(60, y - (l.top - base.top))) * 57.3;
      head.style.transform = `rotate(${clamp(-56, angle, 56).toFixed(1)}deg)`;
    }
  }

  function frame() {
    raf = 0;
    if (dead) return;
    const jump = still(), k = jump ? 1 : 0.17;
    x += (tx - x) * k; y += (ty - y) * k;
    level = jump || Math.abs(goal - level) < 0.02 ? goal : level + (goal - level) * 0.3;
    if (level !== painted) paint(level);
    place();
    if (level !== goal || Math.abs(tx - x) + Math.abs(ty - y) > 0.6) go();
  }
  const go = () => { if (!raf && !dead && !document.hidden) raf = requestAnimationFrame(frame); };

  /** Aim at a paper: its middle, but never so low that the light falls off the screen. */
  function aim(el: Element) {
    const r = el.getBoundingClientRect(), b = room.getBoundingClientRect();
    tx = r.left - b.left + r.width / 2;
    ty = clamp(h * 0.12, r.top - b.top + r.height * 0.42, h * 0.72);
    go();
  }
  /** The paper under the hand; on a page taller than the screen, the spot itself. */
  function aimFrom(t: Element | null) {
    const p = t?.closest?.(PAPERS);
    if (!p) return false;
    aim(p.getBoundingClientRect().height > h * 0.6 ? t! : p);
    return true;
  }
  function rest() {
    const all = papers(), main = room.querySelector("[data-lamp-rest]");
    const seen = (e: Element) => { const r = e.getBoundingClientRect(), b = room.getBoundingClientRect(); return r.bottom - b.top > h * 0.2 && r.top - b.top < h * 0.7; };
    const mid = (e: Element) => { const r = e.getBoundingClientRect(), b = room.getBoundingClientRect(); return Math.abs(r.top - b.top + r.height / 2 - h * 0.45); };
    const el = main && seen(main) ? main : all.filter(seen).sort((p, q) => mid(p) - mid(q))[0] ?? main ?? all[0];
    if (el) aim(el);
  }

  function measure() {
    w = room.clientWidth; h = room.clientHeight;
    side = Math.ceil(Math.max(w, h) * 2.1);
    for (const c of [pool, veil]) { c.style.width = c.style.height = `${side}px`; }
    painted = -1;
    if (!held && !touch) rest(); else go();
  }

  const onMove = (e: PointerEvent) => {
    if (!follow || e.pointerType !== "mouse" || still()) return;
    const b = room.getBoundingClientRect();
    held = true; touch = false; tx = e.clientX - b.left; ty = e.clientY - b.top; go();
  };
  const onLeave = () => { held = false; rest(); };
  const onDown = (e: PointerEvent) => {
    if ((follow && e.pointerType === "mouse") || still()) return;
    touch = true;
    aimFrom(e.target as Element | null);
  };
  const onFocus = (e: FocusEvent) => {
    const t = e.target as Element | null;
    if (still() || !t?.matches?.(":focus-visible")) return;
    held = false;
    if (!aimFrom(t)) rest();
  };
  const onLookAt = (e: Event) => { const el = (e as CustomEvent<Element | null>).detail; if (still()) return; if (el?.isConnected) aim(el); else rest(); };
  const onScroll = () => { if (still() || touch || !held) rest(); else go(); };
  const onShow = () => { if (!document.hidden) go(); };

  room.addEventListener("pointermove", onMove); room.addEventListener("pointerleave", onLeave);
  room.addEventListener("pointerdown", onDown); room.addEventListener("focusin", onFocus);
  scroller?.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener(LOOK_AT, onLookAt);
  document.addEventListener("visibilitychange", onShow);
  const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
  ro?.observe(room);
  const scene = scroller?.firstElementChild;
  if (scene) ro?.observe(scene);
  for (const c of [pool, veil]) c.width = c.height = TEX;
  measure();
  x = tx; y = ty;
  frame();

  return {
    set(v, now = false) { goal = v; if (now) level = v; go(); },
    rest,
    destroy() {
      dead = true; cancelAnimationFrame(raf); ro?.disconnect();
      room.removeEventListener("pointermove", onMove); room.removeEventListener("pointerleave", onLeave);
      room.removeEventListener("pointerdown", onDown); room.removeEventListener("focusin", onFocus);
      scroller?.removeEventListener("scroll", onScroll); window.removeEventListener(LOOK_AT, onLookAt); document.removeEventListener("visibilitychange", onShow);
    },
  };
}
