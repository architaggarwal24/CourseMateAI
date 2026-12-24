"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { X } from "@/components/ui/icons";
import {
  BUTTONS, DESKS, FONTS, LAMPS, LIGHTS, MAX_STICKERS, onColor, PAPERS, PRESETS, roomCode, roomFromCode, skyOf, STICKERS, THINGS, TIMES, TINTS, WINDOWS, type RoomConfig, type Thing,
} from "@/lib/looks/room";
import { ROUTES } from "@/lib/routes";
import { deskSound } from "@/lib/sound/desk";
import { LampHead, Sticker, Window } from "./art";
import { STUDIO_TABS, useStudio, type StudioTab } from "./studio-store";
import { useRoom } from "./useRoom";
import "./studio.css";

const WALLS = ["#26346b", "#5b2d4e", "#1f4a43", "#7c3f2c", "#3a3a42", "#cfd9ea", "#f1c9b5", "#e9e4d6"];
const ACCENTS = ["#1a2340", "#2038a8", "#c7452f", "#1c6b45", "#7a3ff0", "#ffcf4d", "#ff8fb8", "#5ec8e0"];
const CHALKS = [["#ffffff", "White"], ["#ffd93b", "Yellow"], ["#ff86b3", "Pink"], ["#7fd8f0", "Blue"], ["#8fe39c", "Green"]] as const;
const NAMES: Record<string, string> = {
  start: "Start", room: "Room", light: "Light", paper: "Paper", buttons: "Buttons", things: "Things",
  walnut: "Walnut", birch: "Birch", mat: "Cutting mat", cork: "Cork", felt: "Blue felt", white: "White", city: "City", hills: "Hills", sea: "Sea", castle: "Pixel castle", none: "No window",
  night: "Night", evening: "Evening", morning: "Morning", enamel: "Enamel", banker: "Banker", globe: "Paper globe", lantern: "Lantern",
  "#ffd98c": "Warm", "#fff3df": "White", "#ff9ec4": "Pink", "#9fd0ff": "Blue", "#b2f2a2": "Green", plain: "Plain", ruled: "Ruled", grid: "Grid", dot: "Dotted",
  "#f8f4ea": "Ivory", "#ffffff": "White", "#dfeafb": "Sky", "#ffe3ea": "Rose", "#ddf3e2": "Mint", "#e6d0ac": "Kraft",
  literata: "Literata", onest: "Onest", schibsted: "Schibsted", typewriter: "Typewriter", handwritten: "Handwritten", key: "Key", tape: "Tape", pixel: "Pixel", glass: "Glass", flat: "Flat",
  plant: "Plant", radio: "Radio", timer: "Focus timer", champion: "Champion", mug: "Mug", cat: "Cat", shelf: "Bookshelf",
  star: "Star", bolt: "Bolt", aplus: "A plus", planet: "Planet", leaf: "Leaf", heart: "Heart", tapeSticker: "Tape", cell: "Cell",
};
const any = <T,>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)];

/** One group of pictures to choose from. */
function Picks<K extends keyof RoomConfig>({ title, of, value, set, small }: { title: string; of: readonly RoomConfig[K][]; value: RoomConfig[K]; set(v: RoomConfig[K]): void; small(v: RoomConfig[K]): ReactNode }) {
  return (
    <fieldset className="studio__set"><legend>{title}</legend>
      <div className="studio__grid">{of.map((v) => <button key={String(v)} type="button" className="studio__pick" aria-pressed={v === value} onClick={() => set(v)}><span className="studio__pic" aria-hidden="true">{small(v)}</span>{NAMES[String(v)]}</button>)}</div>
    </fieldset>
  );
}
/** Colours as dots; `custom` adds the browser's own colour picker. */
function Dots({ title, of, value, set, custom }: { title: string; of: readonly (string | readonly [string, string])[]; value: string | null; set(v: string): void; custom?: boolean }) {
  return (
    <fieldset className="studio__set"><legend>{title}</legend>
      <div className="studio__dots">
        {of.map((c, i) => { const [v, name] = typeof c === "string" ? [c, NAMES[c] ?? `Colour ${i + 1}`] : c; return <button key={v} type="button" className="studio__dot" style={{ "--c": v } as CSSProperties} aria-pressed={v === value} aria-label={name} onClick={() => set(v)} />; })}
        {custom && value && <label className="studio__any"><span className="sr-only">{title}: any colour</span><input type="color" value={value} onChange={(e) => set(e.target.value)} /></label>}
      </div>
    </fieldset>
  );
}

/**
 * The studio (Settings, Look, Custom): build your own room and watch it change. Not a dialog: the room beside it stays
 * usable, every change shows at once, is kept, and can be undone.
 */
export default function Studio() {
  const room = useRoom(), { tab, setTab, close, edit, back, undo, chalk, setChalk, picked, pick } = useStudio();
  const router = useRouter(), pathname = usePathname();
  const box = useRef<HTMLElement>(null);
  const [code, setCode] = useState(""), [note, setNote] = useState("");
  const desk = room.layout === "desk", sky = skyOf(room.time, new Date());

  useEffect(() => {
    const h = document.documentElement;
    h.dataset.studio = "";
    box.current?.focus({ preventScroll: true });
    return () => { delete h.dataset.studio; };
  }, []);
  // stickers, things and the window are Today's: show it while they are being changed
  const showToday = () => { if (pathname !== ROUTES.today) router.push(ROUTES.today); };
  useEffect(() => { if (!note) return; const t = setTimeout(() => setNote(""), 4000); return () => clearTimeout(t); }, [note]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === "z" && !(e.target as Element | null)?.closest?.("input:not([type=range]), textarea, [contenteditable]")) { e.preventDefault(); back(); } };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [back]);

  const change = (patch: Partial<RoomConfig>, run?: string) => { edit(patch, run); if (!run) deskSound("tick"); };
  const use = (r: RoomConfig) => { edit({ ...r, moved: {}, stickers: room.stickers, chalk: room.chalk }); pick(null); deskSound("done"); };
  const surprise = () => {
    const five = [...THINGS].sort(() => Math.random() - 0.5).slice(0, 4);
    use({ ...room, layout: "desk", desk: any(DESKS), window: any(WINDOWS.slice(0, 4)), time: any(TIMES), lamp: any(LAMPS), light: any(LIGHTS), paper: any(PAPERS), tint: any(TINTS), font: any(FONTS), buttons: any(BUTTONS), wall: any(WALLS), accent: any(ACCENTS), size: 100, things: THINGS.filter((t) => t === "shelf" || five.includes(t)) });
  };
  const copy = async () => { try { await navigator.clipboard.writeText(roomCode(room)); setNote("Code copied"); } catch { setNote("Select the code and copy it"); } };
  const paste = (e: React.FormEvent) => { e.preventDefault(); const r = roomFromCode(code, room); if (r) { use(r); setCode(""); setNote("That's your friend's room now. Undo brings yours back."); } else setNote("That code doesn't work. Check that all of it was pasted."); };
  const thing = (t: Thing) => change({ things: room.things.includes(t) ? room.things.filter((x) => x !== t) : THINGS.filter((x) => x === t || room.things.includes(x)) });
  const stick = (kind: (typeof STICKERS)[number]) => {
    if (room.stickers.length >= MAX_STICKERS) { setNote(`${MAX_STICKERS} stickers is the most a desk holds`); return; }
    showToday(); setChalk(null);
    edit({ stickers: [...room.stickers, { kind, x: 42 + Math.random() * 14, y: 52 + Math.random() * 14, turn: Math.round(Math.random() * 24 - 12), size: 1.15 }] });
    pick(room.stickers.length); deskSound("stamp");
  };
  const sticker = picked === null ? null : room.stickers[picked];
  const setSticker = (patch: Partial<NonNullable<typeof sticker>>) => change({ stickers: room.stickers.map((s, i) => (i === picked ? { ...s, ...patch } : s)) });

  const mini = (r: RoomConfig) => <span className="studio__mini" data-desk={r.desk} style={{ "--wall": r.wall, "--tint": r.tint, "--acc": r.accent } as CSSProperties} data-tiles={r.layout === "tiles" || undefined}><i /><b /></span>;
  const onlyDesk = <p className="studio__hint">These belong to the desk layout. Choose Desk under Start.</p>;

  const panels: Record<StudioTab, ReactNode> = {
    start: <>
      <div className="studio__row">
        <button type="button" className="studio__btn" onClick={() => { back(); deskSound("tick"); }} disabled={!undo.length}>Undo</button>
        <button type="button" className="studio__btn" onClick={surprise}>Surprise me</button>
        <button type="button" className="studio__btn" onClick={() => { edit({ ...PRESETS[0].room, moved: {}, stickers: [], chalk: [] }); pick(null); deskSound("paper"); }}>Start over</button>
      </div>
      <fieldset className="studio__set"><legend>Start from a room</legend>
        <div className="studio__grid">{PRESETS.map((p) => <button key={p.id} type="button" className="studio__pick" aria-pressed={roomCode(p.room) === roomCode(room)} onClick={() => use(p.room)}><span className="studio__pic" aria-hidden="true">{mini(p.room)}</span>{p.name}</button>)}</div>
      </fieldset>
      <fieldset className="studio__set"><legend>Layout</legend>
        <div className="studio__grid">
          <button type="button" className="studio__pick" aria-pressed={desk} onClick={() => change({ layout: "desk" })}><span className="studio__pic" aria-hidden="true">{mini({ ...room, layout: "desk" })}</span>Desk</button>
          <button type="button" className="studio__pick" aria-pressed={!desk} onClick={() => change({ layout: "tiles" })}><span className="studio__pic" aria-hidden="true">{mini({ ...room, layout: "tiles" })}</span>Tiles</button>
        </div>
      </fieldset>
      <fieldset className="studio__set"><legend>Share this room</legend>
        <p className="studio__hint">Send the code to a friend, or paste theirs. Stickers and drawings stay with you.</p>
        <p className="studio__code">{roomCode(room)}</p>
        <button type="button" className="studio__btn" onClick={() => void copy()}>Copy code</button>
        <form className="studio__form" onSubmit={paste}>
          <label htmlFor="studio-code">A friend&apos;s code</label>
          <div className="studio__row"><input id="studio-code" value={code} onChange={(e) => setCode(e.target.value)} maxLength={80} autoComplete="off" spellCheck={false} /><button className="studio__btn" disabled={!code.trim()}>Use it</button></div>
        </form>
      </fieldset>
    </>,
    room: <>
      <Dots title={desk ? "Wall" : "Page"} of={WALLS} value={room.wall} set={(wall) => change({ wall }, "wall")} custom />
      {desk ? <>
        <Picks<"desk"> title="Desk" of={DESKS} value={room.desk} set={(v) => change({ desk: v })} small={(v) => <span className="studio__mini studio__mini--desk" data-desk={v} />} />
        <Picks<"window"> title="Window" of={WINDOWS} value={room.window} set={(v) => { showToday(); change({ window: v }); }} small={(v) => <span className="studio__wall" style={{ background: room.wall }}>{v !== "none" && <Window view={v} sky={sky} />}</span>} />
        <Picks<"time"> title="Time of day" of={TIMES} value={room.time} set={(v) => { showToday(); change({ time: v }); }} small={(v) => <span className="studio__sky" data-time={v} />} />
      </> : onlyDesk}
    </>,
    light: desk ? <>
      <Picks<"lamp"> title="Lamp" of={LAMPS} value={room.lamp} set={(v) => change({ lamp: v })} small={(v) => <span className="studio__wall" style={{ background: room.wall }}><LampHead kind={v} /></span>} />
      <Dots title="Colour of the light" of={LIGHTS} value={room.light} set={(v) => change({ light: v as RoomConfig["light"] })} />
      <label className="studio__set studio__range">Size of the light<input type="range" min={60} max={160} value={room.size} onChange={(e) => change({ size: Number(e.target.value) }, "size")} /></label>
    </> : onlyDesk,
    paper: <>
      <Picks<"paper"> title="Pattern" of={PAPERS} value={room.paper} set={(v) => change({ paper: v })} small={(v) => <span className="studio__sheet" data-pattern={v} style={{ "--tint": room.tint } as CSSProperties} />} />
      <Dots title="Colour" of={TINTS} value={room.tint} set={(v) => change({ tint: v as RoomConfig["tint"] })} />
      <Picks<"font"> title="Writing" of={FONTS} value={room.font} set={(v) => change({ font: v })} small={(v) => <span className="studio__font" data-font={v}>Ag</span>} />
    </>,
    buttons: <>
      <Picks<"buttons"> title="Style" of={BUTTONS} value={room.buttons} set={(v) => change({ buttons: v })} small={(v) => <span className="studio__face" data-style={v} style={{ "--acc": room.accent, "--on": onColor(room.accent) } as CSSProperties}>Aa</span>} />
      <Dots title="Colour" of={ACCENTS} value={room.accent} set={(accent) => change({ accent }, "accent")} custom />
      <p className="studio__hint">The words on a button turn black or white by themselves, so they stay readable.</p>
    </>,
    things: desk ? <>
      <fieldset className="studio__set"><legend>On the desk</legend>
        <div className="studio__row">{THINGS.map((t) => <button key={t} type="button" className="studio__btn" aria-pressed={room.things.includes(t)} onClick={() => { showToday(); thing(t); }}>{NAMES[t]}</button>)}</div>
        <p className="studio__hint">Drag any of them to another spot, or press Alt and an arrow key while it has the focus.</p>
        {Object.keys(room.moved).length > 0 && <button type="button" className="studio__btn" onClick={() => change({ moved: {} })}>Put them back</button>}
      </fieldset>
      <fieldset className="studio__set"><legend>Stickers</legend>
        <div className="studio__stickers">{STICKERS.map((k) => <button key={k} type="button" className="studio__sticker" onClick={() => stick(k)} aria-label={`Add a ${(NAMES[k] ?? k).toLowerCase()} sticker`}><Sticker kind={k} /></button>)}</div>
        {sticker ? (
          <div className="studio__row">
            <button type="button" className="studio__btn" onClick={() => setSticker({ size: Math.min(2.5, sticker.size + 0.25) })}>Bigger</button>
            <button type="button" className="studio__btn" onClick={() => setSticker({ size: Math.max(0.5, sticker.size - 0.25) })}>Smaller</button>
            <button type="button" className="studio__btn" onClick={() => setSticker({ turn: ((sticker.turn + 200) % 360) - 180 })}>Turn</button>
            <button type="button" className="studio__btn" onClick={() => { change({ stickers: room.stickers.filter((_, i) => i !== picked) }); pick(null); }}>Remove</button>
          </div>
        ) : room.stickers.length > 0 && <p className="studio__hint">Press a sticker on the desk to change it.</p>}
      </fieldset>
      <fieldset className="studio__set"><legend>Chalk</legend>
        <div className="studio__row">
          <button type="button" className="studio__btn" aria-pressed={!!chalk} onClick={() => { showToday(); setChalk(chalk ? null : CHALKS[0][0]); }}>{chalk ? "Put the chalk down" : "Draw on the desk"}</button>
          <button type="button" className="studio__btn" onClick={() => change({ chalk: room.chalk.slice(0, -1) })} disabled={!room.chalk.length}>Rub out the last line</button>
        </div>
        {chalk && <Dots title="Colour of the chalk" of={CHALKS} value={chalk} set={setChalk} />}
      </fieldset>
    </> : onlyDesk,
  };

  return (
    <aside ref={box} tabIndex={-1} className="studio" aria-label="Room studio" onKeyDown={(e) => { if (e.key === "Escape") close(); }}>
      <header className="studio__head"><h2>Your room</h2><button type="button" className="studio__close" onClick={close} aria-label="Close the studio"><X size={20} aria-hidden="true" /></button></header>
      <div className="studio__tabs" role="group" aria-label="What to change">{STUDIO_TABS.map((t) => <button key={t} type="button" aria-pressed={t === tab} onClick={() => setTab(t)}>{NAMES[t]}</button>)}</div>
      <div className="studio__body" key={tab}>{panels[tab]}</div>
      <p className="studio__note" role="status">{note}</p>
    </aside>
  );
}
