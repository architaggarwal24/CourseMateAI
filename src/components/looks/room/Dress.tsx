"use client";

import { useLayoutEffect } from "react";
import { lookFonts } from "@/fonts/looks";
import { useLook } from "@/hooks/useLook";
import { LAMPLIGHT, roomVars } from "@/lib/looks/room";
import { useRoom, useSky } from "./useRoom";
import "./tokens.css";
import "./skin.css";

/**
 * Puts the room's clothes on the page: data-dressed on <html> switches the app's tokens to ink on paper (tokens.css)
 * and the shared components to paper, ink and key buttons (skin.css). Lamplight is written down in the stylesheet; a
 * Custom room adds its own colours here. Taken off again when you leave for the Hero world or pick Current.
 */
export default function Dress() {
  const look = useLook(), room = useRoom(), sky = useSky(room.time);
  const { layout, desk, paper, font, buttons } = room;
  const vars = look === "custom" ? roomVars(room, sky) : null, key = vars && JSON.stringify(vars);

  useLayoutEffect(() => {
    const h = document.documentElement;
    const worn: Record<string, string> = { dressed: look, sky, desk, paper, writing: font, btn: buttons, layout };
    Object.assign(h.dataset, worn);
    h.classList.add(...lookFonts);
    const css = Object.entries(key ? (JSON.parse(key) as Record<string, string>) : {});
    for (const [k, v] of css) h.style.setProperty(k, v);
    // the phone browser's own bar takes the wall's colour
    const bars = [...document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')], was = bars.map((m) => m.content);
    const wall = getComputedStyle(h).getPropertyValue("--room-wall").trim();
    for (const m of bars) m.content = /^#[0-9a-f]{6}$/i.test(wall) ? wall : LAMPLIGHT.wall;
    return () => {
      bars.forEach((m, i) => { m.content = was[i]; }); for (const k in worn) delete h.dataset[k]; h.classList.remove(...lookFonts); for (const [k] of css) h.style.removeProperty(k);
    };
  }, [look, sky, desk, paper, font, buttons, layout, key]);

  return null;
}
