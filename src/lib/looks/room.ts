// What a room is made of (DESIGN.md, sections 2, 3 and 9): Lamplight is one fixed room, Custom is the student's own.
// Everything a room holds is picked from a closed list, except colours, which must look like #rrggbb: a room read from
// storage or from a friend's code goes through cleanRoom(), so it can never carry text, links or markup.
// The Custom room is kept in this browser (localStorage "cmai_room"). Only the room's own code (components/looks) and the
// studio load this file; the Current look doesn't.

import { applyLook, currentLook, LOOK_EVENT } from "../look";

export const LAYOUTS = ["desk", "tiles"] as const;
export const DESKS = ["walnut", "birch", "mat", "cork", "felt", "white"] as const;
export const WINDOWS = ["city", "hills", "sea", "castle", "none"] as const;
export const TIMES = ["night", "evening", "morning"] as const;
export const LAMPS = ["enamel", "banker", "globe", "lantern"] as const;
export const LIGHTS = ["#ffd98c", "#fff3df", "#ff9ec4", "#9fd0ff", "#b2f2a2"] as const;
export const PAPERS = ["plain", "ruled", "grid", "dot"] as const;
export const TINTS = ["#f8f4ea", "#ffffff", "#dfeafb", "#ffe3ea", "#ddf3e2", "#e6d0ac"] as const;
export const FONTS = ["literata", "onest", "schibsted", "typewriter", "handwritten"] as const;
export const BUTTONS = ["key", "tape", "pixel", "glass", "flat"] as const;
/** In share-code order: the code holds their sum (1, 2, 4, …). */
export const THINGS = ["plant", "radio", "timer", "champion", "mug", "cat", "shelf"] as const;
export const STICKERS = ["star", "bolt", "aplus", "planet", "leaf", "heart", "tape", "cell"] as const;

export type Thing = (typeof THINGS)[number];
export type StickerKind = (typeof STICKERS)[number];
/** A sticker's place: hundredths of the desk's width, and of the desk's first 50rem down, so it keeps its place beside what lies there. */
export interface Sticker { kind: StickerKind; x: number; y: number; turn: number; size: number }
/** One chalk line: its colour and its points (x, y in hundredths). */
export interface Chalk { color: string; points: number[] }

export interface RoomConfig {
  layout: (typeof LAYOUTS)[number];
  desk: (typeof DESKS)[number];
  window: (typeof WINDOWS)[number];
  /** "clock" is Lamplight's own: its sky follows the time of day. */
  time: (typeof TIMES)[number] | "clock";
  lamp: (typeof LAMPS)[number];
  light: (typeof LIGHTS)[number];
  paper: (typeof PAPERS)[number];
  tint: (typeof TINTS)[number];
  font: (typeof FONTS)[number];
  buttons: (typeof BUTTONS)[number];
  wall: string;
  accent: string;
  /** How far the light reaches, in per cent. */
  size: number;
  things: Thing[];
  /** Things the student moved: how far, in the same hundredths. */
  moved: Partial<Record<Thing, [number, number]>>;
  stickers: Sticker[];
  chalk: Chalk[];
}

export const LAMPLIGHT: RoomConfig = Object.freeze({
  layout: "desk", desk: "walnut", window: "city", time: "clock", lamp: "enamel", light: "#ffd98c", paper: "plain", tint: "#f8f4ea",
  font: "literata", buttons: "key", wall: "#26346b", accent: "#1a2340", size: 100, things: ["plant", "radio", "timer", "champion", "shelf"], moved: {}, stickers: [], chalk: [],
}) as RoomConfig;

const room = (r: Partial<RoomConfig>): RoomConfig => ({ ...LAMPLIGHT, time: "night", ...r });
/** Rooms to start from, in the studio's order. */
export const PRESETS: readonly { id: string; name: string; room: RoomConfig }[] = [
  { id: "lamplight", name: "Lamplight", room: room({}) },
  { id: "cafe", name: "Rainy café", room: room({ wall: "#7c3f2c", desk: "birch", time: "evening", lamp: "globe", tint: "#e6d0ac", font: "handwritten", buttons: "tape", accent: "#1c6b45", things: ["plant", "radio", "mug", "cat", "shelf"] }) },
  { id: "bench", name: "Maker bench", room: room({ wall: "#3a3a42", desk: "mat", window: "hills", light: "#fff3df", tint: "#ffffff", paper: "grid", font: "typewriter", accent: "#c7452f", things: ["radio", "timer", "champion", "mug", "shelf"] }) },
  { id: "pixel", name: "Pixel quest", room: room({ wall: "#5b2d4e", desk: "felt", window: "castle", lamp: "lantern", light: "#ff9ec4", tint: "#dfeafb", paper: "dot", font: "schibsted", buttons: "pixel", accent: "#ffcf4d", things: ["plant", "radio", "timer", "champion", "shelf"] }) },
  { id: "seaside", name: "Seaside morning", room: room({ wall: "#cfd9ea", desk: "white", window: "sea", time: "morning", lamp: "globe", light: "#fff3df", tint: "#ffffff", paper: "ruled", font: "onest", buttons: "glass", accent: "#2038a8", things: ["plant", "timer", "mug", "cat", "shelf"] }) },
  { id: "archit", name: "Archit's room", room: room({ wall: "#e9e4d6", desk: "felt", window: "castle", time: "evening", lamp: "globe", light: "#b2f2a2", tint: "#ffffff", paper: "ruled", font: "onest", accent: "#c7452f", things: ["plant", "radio", "timer", "mug", "shelf"] }) },
  { id: "tiles", name: "Tiles", room: room({ layout: "tiles", wall: "#fafafa", tint: "#ffffff", font: "onest", buttons: "flat", accent: "#2038a8" }) },
];

export const MAX_STICKERS = 30, MAX_CHALK = 80, MAX_POINTS = 240;
const HEX = /^#[0-9a-f]{6}$/i;
const clamp = (a: number, x: number, b: number) => Math.max(a, Math.min(b, x));
const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const oneOf = <T extends readonly unknown[]>(list: T, v: unknown, or: T[number]): T[number] => (list.includes(v) ? (v as T[number]) : or);

/** Any value at all in, a valid room out: whatever isn't on its list falls back to Lamplight's. */
export function cleanRoom(raw: unknown): RoomConfig {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const L = room({});
  const things = Array.isArray(o.things) ? THINGS.filter((t) => (o.things as unknown[]).includes(t)) : L.things;
  const at = (o.moved && typeof o.moved === "object" ? o.moved : {}) as Record<string, unknown>;
  const moved: RoomConfig["moved"] = {};
  for (const t of THINGS) { const v = at[t]; if (Array.isArray(v) && v.length === 2 && v.every(num)) moved[t] = [clamp(-100, v[0], 100), clamp(-100, v[1], 100)]; }
  const stickers = (Array.isArray(o.stickers) ? o.stickers : []).slice(0, MAX_STICKERS).flatMap((s): Sticker[] =>
    s && STICKERS.includes(s.kind) && [s.x, s.y, s.turn, s.size].every(num)
      ? [{ kind: s.kind, x: clamp(0, s.x, 100), y: clamp(0, s.y, 100), turn: clamp(-180, s.turn, 180), size: clamp(0.5, s.size, 2.5) }] : []);
  const chalk = (Array.isArray(o.chalk) ? o.chalk : []).slice(0, MAX_CHALK).flatMap((c): Chalk[] =>
    c && HEX.test(String(c.color)) && Array.isArray(c.points) && c.points.length >= 4 && c.points.length <= MAX_POINTS && c.points.length % 2 === 0 && c.points.every(num)
      ? [{ color: String(c.color).toLowerCase(), points: c.points.map((p: number) => Math.round(clamp(0, p, 100) * 100) / 100) }] : []);
  return {
    layout: oneOf(LAYOUTS, o.layout, L.layout), desk: oneOf(DESKS, o.desk, L.desk), window: oneOf(WINDOWS, o.window, L.window),
    time: oneOf(TIMES, o.time, "night"), lamp: oneOf(LAMPS, o.lamp, L.lamp), light: oneOf(LIGHTS, o.light, L.light),
    paper: oneOf(PAPERS, o.paper, L.paper), tint: oneOf(TINTS, o.tint, L.tint), font: oneOf(FONTS, o.font, L.font), buttons: oneOf(BUTTONS, o.buttons, L.buttons),
    wall: HEX.test(String(o.wall)) ? String(o.wall).toLowerCase() : L.wall, accent: HEX.test(String(o.accent)) ? String(o.accent).toLowerCase() : L.accent,
    size: num(o.size) ? Math.round(clamp(60, o.size, 160)) : 100, things, moved, stickers, chalk,
  };
}

// ── share codes: CM-layout-desk-window-time-lamp-light-paper-tint-font-buttons-wall-accent-size-things ────────────────
const PARTS = [["layout", LAYOUTS], ["desk", DESKS], ["window", WINDOWS], ["time", TIMES], ["lamp", LAMPS], ["light", LIGHTS], ["paper", PAPERS], ["tint", TINTS], ["font", FONTS], ["buttons", BUTTONS]] as const;

/** A room as a short code to send to a friend. Stickers and drawings stay on the device. */
export function roomCode(r: RoomConfig): string {
  const at = PARTS.map(([key, list]) => Math.max(0, (list as readonly string[]).indexOf(r[key])));
  return ["CM", ...at, r.wall.slice(1), r.accent.slice(1), r.size, THINGS.reduce((sum, t, i) => sum + (r.things.includes(t) ? 1 << i : 0), 0)].join("-");
}

/** The room a code stands for, or null when it isn't one. Your own stickers and drawings are kept. */
export function roomFromCode(code: string, mine?: RoomConfig): RoomConfig | null {
  const a = code.trim().split("-");
  if (a.length !== 15 || a[0].toUpperCase() !== "CM" || !a.slice(1, 11).concat(a[13], a[14]).every((n) => /^\d{1,3}$/.test(n))) return null;
  const o: Record<string, unknown> = { wall: `#${a[11]}`, accent: `#${a[12]}`, size: Number(a[13]), stickers: mine?.stickers, chalk: mine?.chalk };
  if (!HEX.test(o.wall as string) || !HEX.test(o.accent as string)) return null;
  for (const [i, [key, list]] of PARTS.entries()) {
    const v = list[Number(a[i + 1])];
    if (v === undefined) return null;
    o[key] = v;
  }
  o.things = THINGS.filter((_, i) => Number(a[14]) & (1 << i));
  return cleanRoom(o);
}

// ── colours that stay readable, whatever is picked ────────────────────────────────────────────────────────────────────
type Rgb = [number, number, number];
const rgb = (h: string): Rgb => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as Rgb;
const hex = (c: number[]) => `#${c.map((v) => Math.round(clamp(0, v, 255)).toString(16).padStart(2, "0")).join("")}`;
export const mix = (top: string, a: number, under: string): string => { const t = rgb(top); return hex(rgb(under).map((v, i) => t[i] * a + v * (1 - a))); };
const lum = (h: string) => { const [r, g, b] = rgb(h).map((v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export const contrast = (a: string, b: string): number => { const [x, y] = [lum(a), lum(b)]; return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };

const DARK = "#0a0e2e";                                                       // the room's darkness (tokens.css, --lamp-night)
/** What the window shows, and how dark the room gets with it (tokens.css, --room-dim). */
export type Sky = "night" | "evening" | "day";
export const DIM: Record<Sky, number> = { night: 0.52, evening: 0.4, day: 0.26 };
/** Lamplight's window follows the clock; a Custom room keeps the hour the student picked. */
export const skyAt = (now: Date): Sky => { const h = now.getHours(); return h >= 5 && h < 17 ? "day" : h >= 17 && h < 19 ? "evening" : "night"; };
export const skyOf = (time: RoomConfig["time"], now: Date): Sky => (time === "clock" ? skyAt(now) : time === "morning" ? "day" : time);
export const DESK_COLOR: Record<RoomConfig["desk"], string> = { walnut: "#7b4a2a", birch: "#dcb988", mat: "#1d6a57", cork: "#c8975f", felt: "#2c3d78", white: "#ecebe7" };

/** White or black, whichever reads better on a colour (always at least 4.5:1). */
export const onColor = (bg: string): string => (contrast("#ffffff", bg) >= contrast("#000000", bg) ? "#ffffff" : "#000000");

/**
 * Words lie straight on the wall, in the lamplight and out of it. Picks white or black for them, and makes the room a
 * little less dark when a pale wall needs it, until they read at 4.5:1 everywhere.
 */
export function wallText(wall: string, sky: Sky, light: string): { text: string; dim: number } {
  for (let dim = DIM[sky]; dim > 0.02; dim -= 0.02) {
    const spots = [mix(DARK, dim, wall), mix(light, 0.16, mix(DARK, dim * 0.28, wall)), mix(light, 0.4, wall)];
    for (const text of ["#ffffff", "#000000"]) if (spots.every((s) => contrast(text, s) >= 4.5)) return { text, dim: Math.round(dim * 100) / 100 };
  }
  return { text: onColor(wall), dim: 0 };
}

/** The Tiles layout writes dark ink straight on the page: a dark page colour is lightened until it reads. */
export function tilePage(wall: string): string {
  for (let a = 1; a > 0; a -= 0.05) { const c = mix(wall, a, "#ffffff"); if (contrast("#333b58", c) >= 7) return c; }
  return "#ffffff";
}

/** The CSS variables of a room (set on <html> by Dress.tsx). Named choices (desk, paper, font…) go on as data-* instead. */
export function roomVars(r: RoomConfig, sky: Sky): Record<string, string> {
  const { text, dim } = wallText(r.wall, sky, r.light);
  return {
    "--room-wall": r.wall, "--room-on-wall": text, "--room-dim": String(dim), "--room-light": r.light, "--room-paper": r.tint,
    "--room-accent": r.accent, "--room-on-accent": onColor(r.accent), "--room-link": contrast(r.accent, r.tint) >= 5.5 ? r.accent : "#1a2340",
    "--room-focus": contrast("#ffd98f", r.wall) >= 3 && contrast("#ffd98f", DESK_COLOR[r.desk]) >= 3 ? "#ffd98f" : text === "#ffffff" ? "#ffffff" : "#1a2340",
    "--room-reach": String(r.size / 100), "--room-page": tilePage(r.wall),
  };
}

// ── the student's own room ────────────────────────────────────────────────────────────────────────────────────────────
export const ROOM_KEY = "cmai_room";

/** The saved Custom room; the first time, Lamplight to start from. */
export function readRoom(): RoomConfig {
  try { return cleanRoom(JSON.parse(localStorage.getItem(ROOM_KEY) || "null")); } catch { return cleanRoom(null); }
}
/** The two flat colours THEME_SCRIPT paints before the room's code has loaded: the wall, and the desk under it. */
export const firstPaint = (r: RoomConfig): [string, string] => (r.layout === "tiles" ? [tilePage(r.wall), tilePage(r.wall)] : [r.wall, DESK_COLOR[r.desk]]);
export function saveRoom(r: RoomConfig): void {
  const clean = cleanRoom(r);
  try { localStorage.setItem(ROOM_KEY, JSON.stringify({ ...clean, paint: firstPaint(clean) })); } catch { /* private mode: it lasts as long as the page */ }
  applyFirstPaint(clean);
  applyLook(currentLook());
  window.dispatchEvent(new CustomEvent(LOOK_EVENT, { detail: currentLook() }));
}
export function applyFirstPaint(r: RoomConfig): void {
  const [wall, desk] = firstPaint(r), s = document.documentElement.style;
  s.setProperty("--look-wall", wall); s.setProperty("--look-desk", desk);
}
