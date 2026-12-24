"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { useFocusMode } from "@/hooks/useFocusMode";
import Dress from "./Dress";
import Lamp, { useLamp } from "./Lamp";
import RoomDock from "./RoomDock";
import { useStudio } from "./studio-store";
import { useRoom, useSky } from "./useRoom";
import "./room.css";

const Studio = dynamic(() => import("./Studio"), { ssr: false });

/**
 * What a room look puts around the signed-in app (AppShell): its clothes everywhere, and in a room the dock and, on the
 * working screens, the wall, the desk and the light behind the page. Today brings its own whole room (RoomToday). The
 * screen itself is not wrapped, so it never remounts when the look changes.
 */
export default function RoomFrame({ room, scene }: { room: boolean; scene: boolean }) {
  const studio = useStudio((s) => s.open);
  // the radio plays on from screen to screen; it goes quiet with the room, unless the focus clock (and its bar) is running
  useEffect(() => () => { const f = useFocusMode.getState(); if (!f.on && f.sound !== "off") f.setSound("off"); useStudio.getState().close(); }, []);
  return <><Dress />{room && scene && <Backdrop />}{room && <RoomDock />}{studio && <Studio />}</>;
}

/** The page is one paper here, so the lamp stays with it and goes where you work instead of following the mouse. */
function Backdrop() {
  const mark = useRef<HTMLDivElement>(null), shell = useRef<HTMLElement | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => { shell.current = mark.current?.closest<HTMLElement>(".app-shell") ?? null; setReady(true); }, []);
  const room = useRoom(), sky = useSky(room.time);
  const { on, pull, chain } = useLamp(shell, { follow: false, papers: ".ws-tools, .ws-page__body", repaint: `${ready}|${sky}|${room.wall}|${room.light}|${room.size}` });
  return (
    <>
      <div ref={mark} className="room-back" aria-hidden="true"><div className="room__wall" /><div className="room__desk" /><canvas data-light="pool" /></div>
      <div className="room-veil" aria-hidden="true"><canvas data-light="veil" /></div>
      <Lamp kind={room.lamp} on={on} pull={pull} chain={chain} className="room-lamp room-lamp--work" />
    </>
  );
}
