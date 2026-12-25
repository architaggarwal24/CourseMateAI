import { beforeEach, describe, expect, it } from "vitest";
import {
  BUTTONS, cleanRoom, contrast, DESK_COLOR, DESKS, DIM, FONTS, LAMPLIGHT, LAMPS, LIGHTS, MAX_CHALK, MAX_STICKERS, mix, onColor, PAPERS, PRESETS, readRoom, roomCode, roomFromCode, roomVars,
  saveRoom, skyAt, skyOf, THINGS, tilePage, TIMES, TINTS, wallText, WINDOWS, type Sky,
} from "./room";
import { ROOM_KEY } from "../look";

const ARCHIT = "CM-0-4-3-1-2-4-1-1-1-0-e9e4d6-c7452f-100-87";
beforeEach(() => localStorage.clear());

describe("share codes", () => {
  it("read back as the same room, for every room we ship", () => {
    for (const p of PRESETS) expect(roomFromCode(roomCode(p.room)), p.id).toEqual(cleanRoom(p.room));
  });
  it("the owner's own room is the code he sent", () => {
    const his = roomFromCode(ARCHIT)!;
    expect(his).toMatchObject({ layout: "desk", desk: "felt", window: "castle", time: "evening", lamp: "globe", light: "#b2f2a2", paper: "ruled", tint: "#ffffff", font: "onest", buttons: "key", wall: "#e9e4d6", accent: "#c7452f", things: ["plant", "radio", "timer", "mug", "shelf"] });
    expect(roomCode(PRESETS.find((p) => p.id === "archit")!.room)).toBe(ARCHIT);
  });
  it("anything else is refused, and your own stickers and drawings stay yours", () => {
    for (const bad of ["", "CM", "hello", ARCHIT.replace("CM", "XX"), ARCHIT.replace("-4-3", "-9-3"), ARCHIT.replace("c7452f", "zzzzzz"), `${ARCHIT}-1`, ARCHIT.replace("100", "1e2"), "CM-0-0-0-0-0-0-0-0-0-0-<script>-000000-100-0"]) expect(roomFromCode(bad), bad).toBeNull();
    const mine = cleanRoom({ stickers: [{ kind: "star", x: 10, y: 20, turn: 5, size: 1 }] });
    expect(roomFromCode(ARCHIT, mine)!.stickers).toHaveLength(1);
    expect(roomCode(mine)).not.toContain("star");
  });
});

describe("a room from storage", () => {
  it("any value at all comes out as a valid room", () => {
    for (const raw of [null, undefined, 4, "x", [], { desk: "lava", wall: "red", accent: "#12345", size: "big", things: "all", stickers: "x", chalk: [{ color: "url(x)", points: [1, 2, 3, 4] }] }]) {
      expect(cleanRoom(raw)).toEqual({ ...LAMPLIGHT, time: "night" });
    }
  });
  it("keeps within its limits", () => {
    const r = cleanRoom({ size: 9999, stickers: Array.from({ length: 99 }, () => ({ kind: "star", x: -50, y: 500, turn: 999, size: 40 })), chalk: Array.from({ length: 200 }, () => ({ color: "#FFFFFF", points: [1, 2, 3, 4] })), moved: { plant: [500, 1], nope: [1, 1], radio: ["a", 1] } });
    expect(r.size).toBe(160);
    expect(r.stickers).toHaveLength(MAX_STICKERS);
    expect(r.stickers[0]).toEqual({ kind: "star", x: 0, y: 100, turn: 180, size: 2.5 });
    expect(r.chalk).toHaveLength(MAX_CHALK);
    expect(r.moved).toEqual({ plant: [100, 1] });
  });
  it("is saved with the two colours the first paint needs, and read back the same", () => {
    const r = cleanRoom({ wall: "#102030", desk: "cork", things: ["cat"] });
    saveRoom(r);
    expect(JSON.parse(localStorage.getItem(ROOM_KEY)!).paint).toEqual(["#102030", DESK_COLOR.cork]);
    expect(readRoom()).toEqual(r);
    localStorage.setItem(ROOM_KEY, "broken");
    expect(readRoom()).toEqual(cleanRoom(null));
  });
});

describe("words stay readable, whatever is picked", () => {
  const night = "#0a0e2e";
  const samples = ["#000000", "#ffffff", "#808080", "#ff0000", "#00ff00", "#0000ff", "#ffff00", "#777777", "#26346b", "#cfd9ea", "#f1c9b5", "#7c3f2c", "#5f8f8f", "#b36b00", ...Array.from({ length: 60 }, (_, i) => `#${((i * 7919 * 2654435) % 0xffffff).toString(16).padStart(6, "0")}`)];
  it("on any wall, under any light, at any hour, in the light and out of it: 4.5:1", () => {
    for (const wall of samples) for (const light of LIGHTS) for (const sky of Object.keys(DIM) as Sky[]) {
      const { text, dim } = wallText(wall, sky, light);
      for (const spot of [mix(night, dim, wall), mix(light, 0.16, mix(night, dim * 0.28, wall))]) expect(contrast(text, spot), `${wall} ${light} ${sky}`).toBeGreaterThanOrEqual(dim ? 4.5 : 3);
    }
  });
  it("on any button, and for any accent used as a link", () => {
    for (const accent of samples) for (const tint of TINTS) {
      expect(contrast(onColor(accent), accent)).toBeGreaterThanOrEqual(4.5);
      const v = roomVars(cleanRoom({ accent, tint }), "night");
      expect(contrast(v["--room-link"], tint)).toBeGreaterThanOrEqual(4.5);
    }
  });
  it("ink on every paper, and on every Tiles page", () => {
    for (const tint of TINTS) for (const ink of ["#1a2340", "#333b58", "#982b20", "#165a39", "#6f4600", "#24479c"]) expect(contrast(ink, tint), `${ink} on ${tint}`).toBeGreaterThanOrEqual(4.5);
    for (const wall of samples) expect(contrast("#333b58", tilePage(wall))).toBeGreaterThanOrEqual(4.5);
  });
});

it("Lamplight's window follows the clock; a Custom room keeps its hour", () => {
  const at = (h: number) => new Date(2026, 10, 3, h);
  expect([4, 5, 16, 17, 18, 19, 23].map((h) => skyAt(at(h)))).toEqual(["night", "day", "day", "evening", "evening", "night", "night"]);
  expect([skyOf("clock", at(12)), skyOf("night", at(12)), skyOf("morning", at(23))]).toEqual(["day", "night", "day"]);
});

it("the option lists only ever grow at the end: a friend's old code must keep its meaning", () => {
  const lists: Record<string, readonly unknown[]> = { DESKS, WINDOWS, TIMES, LAMPS, LIGHTS, PAPERS, TINTS, FONTS, BUTTONS, THINGS };
  expect(Object.fromEntries(Object.entries(lists).map(([k, v]) => [k, v.join(" ")]))).toMatchInlineSnapshot(`
    {
      "BUTTONS": "key tape pixel glass flat",
      "DESKS": "walnut birch mat cork felt white",
      "FONTS": "literata onest schibsted typewriter handwritten",
      "LAMPS": "enamel banker globe lantern",
      "LIGHTS": "#ffd98c #fff3df #ff9ec4 #9fd0ff #b2f2a2",
      "PAPERS": "plain ruled grid dot",
      "THINGS": "plant radio timer champion mug cat shelf",
      "TIMES": "night evening morning",
      "TINTS": "#f8f4ea #ffffff #dfeafb #ffe3ea #ddf3e2 #e6d0ac",
      "WINDOWS": "city hills sea castle none",
    }
  `);
});
