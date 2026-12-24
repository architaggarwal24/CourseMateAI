// The rooms' drawings (DESIGN.md: "Nothing on the desk is only decoration"). Drawn for this app; their colours are part
// of the drawing, so they stay here instead of in tokens.css. All decorative: the control around each one has the name.
import { useId } from "react";
import type { RoomConfig, Sky, StickerKind } from "@/lib/looks/room";

const SKY: Record<Sky, { top: string; low: string; near: string; far: string; lit: string }> = {
  night: { top: "#121a44", low: "#35458c", near: "#0c1236", far: "#1b2560", lit: "#ffd77a" },
  evening: { top: "#5a3f86", low: "#f59b6c", near: "#3a2a5e", far: "#6b3f6d", lit: "#ffd77a" },
  day: { top: "#8ecbf0", low: "#eaf6fb", near: "#7fa7c4", far: "#a9c6d8", lit: "#dcebf4" },
};
const STARS = [[40, 34], [72, 60], [104, 30], [132, 66], [58, 88], [205, 84], [24, 70]];
const PANES = [[46, 132], [58, 132], [46, 146], [122, 126], [122, 140], [184, 146], [200, 146], [200, 158], [102, 88], [112, 100], [24, 152]];

type Colours = (typeof SKY)[Sky];
const VIEWS: Record<Exclude<RoomConfig["window"], "none">, (c: Colours) => React.ReactNode> = {
  city: (c) => <>
    <path d="M14 176V112h30V92h28v30h22V78h30v44h24v-20h32v-18h18v40h28v52z" fill={c.far} />
    <path d="M14 176v-34h24v-18h34v26h40v-34h26v30h34v-16h54v46z" fill={c.near} />
    {PANES.map(([x, y]) => <rect key={`${x}-${y}`} x={x} y={y} width="6" height="7" fill={c.lit} />)}
  </>,
  hills: (c) => <>
    <path d="M14 130q50-60 98-18t114-22v86H14z" fill={c.far} /><path d="M14 150q60-42 110-8t102-18v52H14z" fill={c.near} />
    <path d="M52 148l10-30 10 30zM70 152l9-26 9 26zM186 138l10-32 10 32z" fill={c.near} />
  </>,
  sea: (c) => <>
    <path d="M14 122h212v54H14z" fill={c.far} /><path d="M150 132h52M140 144h74M156 156h44" stroke="#fff" strokeOpacity=".55" strokeWidth="3" strokeLinecap="round" />
    <path d="M52 140h52l-9 13H61z" fill={c.near} /><path d="M76 138V98l26 34z" fill="#f4f0e4" /><path d="M72 138v-30l-16 26z" fill="#e2573c" />
  </>,
  castle: (c) => <>
    <path d="M62 176V108h8v-8h8v8h8v-8h8v8h12V76h8v-8h8v8h8v-8h8v8h8v32h12v-8h8v8h8v-8h8v8h8v68z" fill={c.near} /><path d="M124 68V48h20v12h-16z" fill="#e2573c" />
    <path d="M112 176v-24h8v-8h16v8h8v24z" fill={c.lit} /><path d="M122 92h12v14h-12zM78 124h8v12h-8zM170 124h8v12h-8z" fill={c.lit} />
  </>,
};

export function Window({ view = "city", sky, rain = false }: { view?: Exclude<RoomConfig["window"], "none">; sky: Sky; rain?: boolean }) {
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
        {VIEWS[view](c)}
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

const LAMPS: Record<RoomConfig["lamp"], React.ReactNode> = {
  enamel: <><path d="M34 34h28l4 14H30z" fill="#c7452f" /><path d="M30 48h36l24 38H6z" fill="#e2573c" /><path d="M52 48h14l24 38H64z" fill="#b93e28" /><path d="M34 34h9l-22 52H6l24-38z" fill="#f07c5e" /><ellipse cx="48" cy="86" rx="42" ry="8" fill="#7d2717" /></>,
  banker: <><path d="M40 32h16v10H40z" fill="#d6ab51" /><path d="M4 84c0-26 18-42 44-42s44 16 44 42z" fill="#1f8a5b" /><path d="M60 43c20 5 32 20 32 41H68c0-18-2-32-8-41z" fill="#14613f" /><path d="M14 78c1-16 10-26 24-31-10 8-15 18-16 31z" fill="#6fd3a2" /><ellipse cx="48" cy="85" rx="44" ry="7" fill="#d6ab51" /></>,
  globe: <><circle cx="48" cy="60" r="30" fill="#fbeed2" /><path d="M64 34a30 30 0 0 1 0 52c8-16 8-36 0-52z" fill="#e3cb9c" /><path d="M22 46q26 7 52 0M18 60q30 8 60 0M22 74q26 7 52 0" fill="none" stroke="#c9ac74" strokeWidth="1.7" /><ellipse cx="48" cy="87" rx="12" ry="4" fill="#a98a52" /></>,
  lantern: <><path d="M30 38h36l-6-10H36z" fill="#3a3f57" /><path d="M28 38h40v44H28z" fill="#ffe9ae" /><path d="M28 38h40v44H28zM48 38v44M28 60h40" fill="none" stroke="#3a3f57" strokeWidth="5" /><path d="M24 82h48v7H24z" fill="#3a3f57" /></>,
};
/** Where each lamp glows. */
const BULB: Record<RoomConfig["lamp"], { cy: number; rx: number; ry: number }> = { enamel: { cy: 87, rx: 31, ry: 5.5 }, banker: { cy: 87, rx: 31, ry: 5.5 }, globe: { cy: 60, rx: 13, ry: 13 }, lantern: { cy: 60, rx: 9, ry: 12 } };
export const LampHead = ({ kind = "enamel" }: { kind?: RoomConfig["lamp"] }) => (
  <svg width="96" height="104" viewBox="0 0 96 104" aria-hidden="true">
    <path d="M48 0V36" stroke="#0b1226" strokeWidth="4" />{LAMPS[kind]}<ellipse className="room-lamp__bulb" cx="48" {...BULB[kind]} />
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

export const Mug = () => (
  <svg width="82" height="92" viewBox="0 0 82 92" aria-hidden="true"><g className="room-steam" fill="none" stroke="#fff" strokeOpacity=".8" strokeWidth="4" strokeLinecap="round"><path d="M26 24c-6-8 6-10 0-20M42 24c-6-8 6-10 0-20"/></g><path d="M58 44h8a12 12 0 0 1 0 26h-8" fill="none" stroke="#3d62c9" strokeWidth="7"/><path d="M8 34h52v40a14 14 0 0 1-14 14H22A14 14 0 0 1 8 74z" fill="#4c78e6"/><path d="M46 34h14v40a14 14 0 0 1-14 14z" fill="#3558ba"/><ellipse cx="34" cy="34" rx="26" ry="6" fill="#5b3420"/></svg>
);

export const Cat = ({ awake }: { awake: boolean }) => (
  <svg width="142" height="84" viewBox="0 0 142 84" aria-hidden="true"><path d="M20 80C2 78 4 50 28 58" fill="none" stroke="#e08a3e" strokeWidth="13" strokeLinecap="round"/><path d="M18 84c-6-34 20-50 52-50s54 16 56 50z" fill="#f0a052"/><path d="M52 36l5 15M68 34l2 16M84 36l-2 15" stroke="#c8702a" strokeWidth="6" strokeLinecap="round"/><path d="M84 30l2-24 16 13zM132 30l-2-24-16 13z" fill="#e08a3e"/><circle cx="108" cy="40" r="26" fill="#f6b066"/>{awake ? <><circle cx="99" cy="38" r="4" fill="#1d2233"/><circle cx="118" cy="38" r="4" fill="#1d2233"/></> : <path d="M94 38q5 5 10 0M113 38q5 5 10 0" fill="none" stroke="#1d2233" strokeWidth="2.6" strokeLinecap="round"/>}<path d="M106 47h5l-2.500 3.500z" fill="#c2504c"/><path d="M82 46l-12-3M83 51l-12 2M134 46l8-3" stroke="#fff" strokeWidth="1.6"/></svg>
);

/** The brass bell on the desk: ring it to ask. */
export const Bell = () => (
  <svg viewBox="0 0 56 42" aria-hidden="true"><g className="room-bell__cup"><rect x="25" y="1" width="6" height="10" rx="3" fill="#8a6420"/><path d="M6 34a22 23 0 0 1 44 0z" fill="#e0b14a"/><path d="M34 12.500C44 16 50 24 50 34H40c0-9-2-16-6-21.500z" fill="#b98a2c"/><path d="M12 30c1-8 5-13 11-15-4 5-6 9-6 15z" fill="#fbe5a6"/></g><rect x="2" y="34" width="52" height="7" rx="3" fill="#5b3a1c"/></svg>
);

export const Pen = ({ color }: { color: string }) => (
  <svg viewBox="0 0 92 22" aria-hidden="true">
    <g style={{ fill: color }}><path d="M0 8l12-4v14L0 14z" /><rect x="22" y="1" width="66" height="20" rx="4" /></g>
    <path d="M12 3h10v16H12z" fill="#2a3252" /><path d="M22 13h66v4a4 4 0 0 1-4 4H22z" fill="#0002" /><path d="M30 5h44" stroke="#fff" strokeOpacity=".65" strokeWidth="3" strokeLinecap="round" />
  </svg>
);

const STICKERS: Record<StickerKind, React.ReactNode> = {
  star: <><path d="M35 5l9 19 21 3-15 15 4 21-19-10-19 10 4-21L5 27l21-3z" fill="#ffcf4d" stroke="#fff" strokeWidth="4" strokeLinejoin="round"/></>,
  bolt: <><path d="M40 4L14 40h16l-6 26 32-38H38z" fill="#ff7a4d" stroke="#fff" strokeWidth="4" strokeLinejoin="round"/></>,
  aplus: <><circle cx="35" cy="35" r="31" fill="#fff"/><circle cx="35" cy="35" r="27" fill="#c7452f"/><path d="M16 48l9-27 9 27M19.500 39h11M41 35h15M48.500 27.500v15" fill="none" stroke="#fff" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round"/></>,
  planet: <><circle cx="35" cy="35" r="20" fill="#7a5cf0" stroke="#fff" strokeWidth="4"/><path d="M6 46c8 8 58-16 58-26" fill="none" stroke="#fff" strokeWidth="10"/><path d="M6 46c8 8 58-16 58-26" fill="none" stroke="#ffcf4d" strokeWidth="5"/></>,
  leaf: <><path d="M12 60C4 30 24 8 60 8c0 38-20 56-48 52z" fill="#3f9d5c" stroke="#fff" strokeWidth="4"/><path d="M14 58L44 24" stroke="#d6f5df" strokeWidth="3"/></>,
  heart: <><path d="M35 62C12 46 5 34 7 22 10 8 28 6 35 19 42 6 60 8 63 22c2 12-5 24-28 40z" fill="#ff6f9f" stroke="#fff" strokeWidth="4"/></>,
  tape: <><g transform="rotate(-14 35 35)"><path d="M-4 24h78v22H-4z" fill="#5ec8e0"/><path d="M6 24L-4 46M24 24L14 46M42 24L32 46M60 24L50 46M74 32l-6 14" stroke="#fff" strokeOpacity=".7" strokeWidth="5"/></g></>,
  cell: <><ellipse cx="35" cy="35" rx="31" ry="21" fill="#ff9d6b" stroke="#fff" strokeWidth="4"/><path d="M12 36c6-14 9 12 15-2s9 14 15 0 9 12 16-2" fill="none" stroke="#a8401c" strokeWidth="4" strokeLinecap="round"/></>,
};
export const Sticker = ({ kind }: { kind: StickerKind }) => <svg width="70" height="70" viewBox="0 0 70 70" aria-hidden="true">{STICKERS[kind]}</svg>;
