"use client";
// The room's drawings (DESIGN.md: "Nothing on the desk is only decoration"). Drawn for this app; their colours are part
// of the drawing, so they stay here instead of in tokens.css. All decorative: the control around each one has the name.
import { useId } from "react";

export type Sky = "night" | "evening" | "day";
/** The window follows the clock. */
export const skyAt = (now: Date): Sky => { const h = now.getHours(); return h >= 5 && h < 17 ? "day" : h >= 17 && h < 19 ? "evening" : "night"; };

const SKY: Record<Sky, { top: string; low: string; near: string; far: string; lit: string }> = {
  night: { top: "#121a44", low: "#35458c", near: "#0c1236", far: "#1b2560", lit: "#ffd77a" },
  evening: { top: "#5a3f86", low: "#f59b6c", near: "#3a2a5e", far: "#6b3f6d", lit: "#ffd77a" },
  day: { top: "#8ecbf0", low: "#eaf6fb", near: "#7fa7c4", far: "#a9c6d8", lit: "#dcebf4" },
};
const STARS = [[40, 34], [72, 60], [104, 30], [132, 66], [58, 88], [205, 84], [24, 70]];
const PANES = [[46, 132], [58, 132], [46, 146], [122, 126], [122, 140], [184, 146], [200, 146], [200, 158], [102, 88], [112, 100], [24, 152]];

export function Window({ sky, rain }: { sky: Sky; rain: boolean }) {
  const id = useId(), c = SKY[sky];
  return (
    <svg viewBox="-4 0 248 190" aria-hidden="true">
      <defs>
        <linearGradient id={`${id}s`} x2="0" y2="1"><stop stopColor={c.top} /><stop offset="1" stopColor={c.low} /></linearGradient>
        <clipPath id={`${id}c`}><path d="M14 12h212v164H14z" /></clipPath>
      </defs>
      <path d="M4 2h232v184H4z" fill="#e9dcc2" />
      <g clipPath={`url(#${id}c)`}>
        <path d="M14 12h212v164H14z" fill={`url(#${id}s)`} />
        {sky === "night" && <>
          <circle cx="176" cy="46" r="17" fill="#fdf2cf" /><circle cx="169" cy="41" r="14" fill="#1b265c" />
          {STARS.map(([x, y]) => <circle key={x} cx={x} cy={y} r="1.7" fill="#fff" />)}
        </>}
        {sky === "evening" && <circle cx="160" cy="112" r="26" fill="#ffe0a3" />}
        {sky === "day" && <circle cx="176" cy="48" r="19" fill="#fff6c9" />}
        <path d="M14 176V112h30V92h28v30h22V78h30v44h24v-20h32v-18h18v40h28v52z" fill={c.far} />
        <path d="M14 176v-34h24v-18h34v26h40v-34h26v30h34v-16h54v46z" fill={c.near} />
        {PANES.map(([x, y]) => <rect key={`${x}-${y}`} x={x} y={y} width="6" height="7" fill={c.lit} />)}
        {rain && (
          <g className="room-rain" stroke="#dbe9ff" strokeOpacity=".75" strokeWidth="1.6">
            {Array.from({ length: 60 }, (_, i) => <path key={i} d={`M${(i * 37) % 260} ${((i * 53) % 250) - 60}l-3 15`} />)}
          </g>
        )}
      </g>
      <path d="M120 12v164M14 90h212" stroke="#e9dcc2" strokeWidth="7" />
      <path d="M4 2h232v5H4z" fill="#fff" fillOpacity=".5" /><path d="M-4 178h248v12H-4z" fill="#d3c09c" />
    </svg>
  );
}

export const LampHead = () => (
  <svg width="96" height="104" viewBox="0 0 96 104" aria-hidden="true">
    <path d="M48 0V36" stroke="#0b1226" strokeWidth="4" />
    <path d="M34 34h28l4 14H30z" fill="#c7452f" /><path d="M30 48h36l24 38H6z" fill="#e2573c" /><path d="M52 48h14l24 38H64z" fill="#b93e28" />
    <path d="M34 34h9l-22 52H6l24-38z" fill="#f07c5e" /><ellipse cx="48" cy="86" rx="42" ry="8" fill="#7d2717" />
    <ellipse className="room-lamp__bulb" cx="48" cy="87" rx="31" ry="5.5" />
  </svg>
);

const LEAVES: [string, string][] = [
  ["M48 82C30 82 16 72 14 56c18-2 32 8 34 26z", "#3f9d5c"], ["M49 72c16-1 30-12 32-28-18-1-31 10-32 28z", "#54b873"],
  ["M48 58C34 56 24 46 24 32c15 1 24 12 24 26z", "#54b873"], ["M49 46c12-3 20-13 20-26-13 2-21 12-20 26z", "#3f9d5c"],
];
export const Plant = ({ bloom }: { bloom: boolean }) => (
  <svg width="96" height="124" viewBox="0 0 96 124" aria-hidden="true">
    <path d={`M48 92C47 66 50 44 48 ${bloom ? 18 : 30}`} fill="none" stroke="#2c7a46" strokeWidth="5" strokeLinecap="round" />
    {LEAVES.map(([d, c]) => <path key={d} d={d} fill={c} />)}
    {bloom && (
      <g className="room-bloom">
        {[[48, 9], [39, 16], [57, 16], [43, 25], [53, 25]].map(([x, y]) => <circle key={x} cx={x} cy={y} r="7" fill="#ff8fb8" />)}
        <circle cx="48" cy="17" r="5.5" fill="#ffe27a" />
      </g>
    )}
    <path d="M22 88h52l-7 34H29z" fill="#d9704a" /><path d="M56 88h18l-7 34H56z" fill="#b2532f" /><path d="M18 82h60v11H18z" fill="#ec8a62" />
  </svg>
);

/** The knob points at the station (0 off to 3). */
export const Radio = ({ station }: { station: number }) => (
  <svg width="126" height="90" viewBox="0 0 126 90" aria-hidden="true">
    <path d="M88 20L112 0" stroke="#d9dbe3" strokeWidth="3" /><rect y="18" width="126" height="66" rx="12" fill="#e8b04a" />
    <path d="M0 62h126v10a12 12 0 0 1-12 12H12A12 12 0 0 1 0 72z" fill="#c48a2a" /><rect x="10" y="28" width="60" height="42" rx="6" fill="#4a2f1d" />
    {station > 0
      ? <g className="room-eq" fill="#ffe0a3"><rect x="20" y="36" width="9" height="28" /><rect x="35" y="36" width="9" height="28" /><rect x="50" y="36" width="9" height="28" /></g>
      : <path d="M18 38h44M18 46h44M18 54h44M18 62h44" stroke="#8a6242" strokeWidth="3" />}
    <circle cx="98" cy="48" r="17" fill="#fbf3df" />
    <g className="room-knob" style={{ rotate: `${station * 68 - 100}deg` }}><path d="M98 48V34" stroke="#c7452f" strokeWidth="4" strokeLinecap="round" /></g>
    <path d="M14 84h14v6H14zM98 84h14v6H98z" fill="#4a2f1d" />
  </svg>
);

/** A kitchen timer: 60 minutes round, the hand at what is left. */
export const Dial = ({ minutes }: { minutes: number }) => (
  <svg width="104" height="104" viewBox="0 0 104 104" aria-hidden="true">
    <circle cx="52" cy="54" r="48" fill="#8f2f1e" /><circle cx="52" cy="50" r="48" fill="#e2573c" /><circle cx="52" cy="50" r="38" fill="#fdf6e6" />
    {Array.from({ length: 12 }, (_, i) => <path key={i} d={`M52 16v${i % 3 ? 5 : 9}`} stroke="#1a2340" strokeWidth={i % 3 ? 2 : 3.4} transform={`rotate(${i * 30} 52 50)`} />)}
    <g transform={`rotate(${minutes * 6} 52 50)`}>
      <circle cx="52" cy="50" r="17" fill="#c7452f" /><path d="M52 50V21" stroke="#c7452f" strokeWidth="7" strokeLinecap="round" />
      <path d="M52 44V26" stroke="#ffb7a5" strokeWidth="2.4" strokeLinecap="round" />
    </g>
  </svg>
);

export const Stamp = ({ color }: { color: string }) => (
  <svg viewBox="0 0 54 58" aria-hidden="true">
    <circle cx="27" cy="12" r="11" fill="#b67a45" /><path d="M29 1.2A11 11 0 0 1 29 22.8c5-5 5-16 0-21.6z" fill="#8a5a34" /><path d="M22 20h10l3 18H19z" fill="#9a6639" />
    <path d="M8 37h38a4 4 0 0 1 4 4v7H4v-7a4 4 0 0 1 4-4z" fill="#b67a45" /><path d="M4 48h46v7H4z" style={{ fill: color }} />
  </svg>
);

export const Clip = () => (
  <svg className="room-clip" viewBox="0 0 18 44" aria-hidden="true"><path d="M4 12v22a5 5 0 0 0 10 0V8a4 4 0 0 0-8 0v22" fill="none" stroke="#c9ced9" strokeWidth="2.6" /></svg>
);

export const Tick = ({ done }: { done: boolean }) => (
  <svg viewBox="0 0 20 20" aria-hidden="true">
    <rect x="2" y="2" width="16" height="16" rx="2" fill="none" stroke="currentColor" strokeWidth="1.6" />
    {done && <path className="room-tick" d="M4 10.5l4 4.5L18 1.5" fill="none" strokeWidth="2.8" strokeLinecap="round" />}
  </svg>
);

const CLOTHS = ["#1f7a50", "#b0452c", "#2f56a8", "#7a4a8c", "#8a5a00"];
/** A book keeps its colour: it comes from the document's id. */
export const cloth = (id: string) => { let h = 0; for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0; return CLOTHS[h % CLOTHS.length]; };
