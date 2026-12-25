import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { applyLook, currentLook, DEFAULT_LOOK, hasRoom, LOOK_EVENT, readLook, setLook, USED_BEFORE } from "./look";
import { readAccent, readThemePref, setAccent, setThemePref, THEME_SCRIPT } from "./theme";

beforeEach(() => localStorage.clear());
afterEach(() => { for (const k of ["look", "frame"]) delete document.documentElement.dataset[k]; document.documentElement.removeAttribute("style"); });

describe("the look", () => {
  it("anything unknown in storage reads as Current, never as an error", () => {
    expect(readLook()).toBe("current");
    for (const bad of ["neon", 3, null, { a: 1 }]) { localStorage.setItem("cmai_appearance", JSON.stringify({ look: bad })); expect(readLook()).toBe("current"); }
    localStorage.setItem("cmai_appearance", "not json");
    expect(readLook()).toBe("current");
  });
  it("is saved beside the theme and accent, shows on <html>, and says that it changed", () => {
    setThemePref("dark"); setAccent("teal");
    const heard = vi.fn();
    window.addEventListener(LOOK_EVENT, heard);
    setLook("lamplight");
    expect(heard).toHaveBeenCalledOnce();
    expect(document.documentElement.dataset.look).toBe("lamplight");
    expect([readLook(), currentLook(), readThemePref(), readAccent()]).toEqual(["lamplight", "lamplight", "dark", "teal"]);
    setLook("current");
    expect(document.documentElement.dataset.look).toBeUndefined();
    window.removeEventListener(LOOK_EVENT, heard);
  });
  describe("before the first paint (THEME_SCRIPT)", () => {
    const run = () => { const h = document.documentElement; delete h.dataset.look; delete h.dataset.frame; h.removeAttribute("style"); new Function(THEME_SCRIPT)(); return h.dataset.look; };
    it("somebody new gets Lamplight, once and for good; a browser that knows the app keeps Current", () => {
      expect(DEFAULT_LOOK).toBe("lamplight");
      expect(run()).toBe("lamplight");
      expect(readLook()).toBe("lamplight");                          // written down: using the app doesn't change it later
      localStorage.setItem("cmai_metadata", "[]");
      expect(run()).toBe("lamplight");
      for (const key of USED_BEFORE) {
        localStorage.clear();
        localStorage.setItem(key, "{}");
        expect(run(), key).toBeUndefined();
        expect(readLook()).toBe("current");
        expect(run()).toBeUndefined();
      }
    });
    it("switching away from Custom and back brings its wall and desk back", () => {
      localStorage.setItem("cmai_room", JSON.stringify({ paint: ["#102030", "#405060"] }));
      const wall = () => document.documentElement.style.getPropertyValue("--look-wall");
      applyLook("custom");
      expect(wall()).toBe("#102030");
      applyLook("lamplight");
      expect(wall()).toBe("");
      applyLook("custom");
      expect(wall()).toBe("#102030");
      applyLook("current");
    });
    it("only a look that exists gets there, and a room stands in its frame", () => {
      localStorage.setItem("cmai_appearance", JSON.stringify({ look: "x\" onload=", theme: "dark" }));
      expect(run()).toBeUndefined();
      expect(readThemePref()).toBe("dark");
      localStorage.setItem("cmai_appearance", JSON.stringify({ look: "lamplight" }));
      run();
      expect(document.documentElement.dataset.frame).toBe("room");
    });
    it("a Custom room paints its own wall and desk, but only from two plain colours; Tiles keeps the usual frame", () => {
      localStorage.setItem("cmai_appearance", JSON.stringify({ look: "custom" }));
      localStorage.setItem("cmai_room", JSON.stringify({ paint: ["#102030", "#405060"] }));
      expect(run()).toBe("custom");
      expect(document.documentElement.style.getPropertyValue("--look-wall")).toBe("#102030");
      for (const paint of [["red;} body{", "#405060"], ["#102030"], "x", null]) {
        localStorage.setItem("cmai_room", JSON.stringify({ paint }));
        run();
        expect(document.documentElement.style.getPropertyValue("--look-wall")).toBe("");
      }
      localStorage.setItem("cmai_room", JSON.stringify({ layout: "tiles" }));
      run();
      expect(document.documentElement.dataset.frame).toBeUndefined();
      localStorage.setItem("cmai_room", "broken");
      expect(run()).toBe("custom");
      applyLook("current");
      expect(currentLook()).toBe("current");
    });
  });
  it("dresses Today, Study and Account, never the Hero world or a public page", () => {
    expect(["/today", "/study", "/account/settings"].map(hasRoom)).toEqual([true, true, true]);
    expect(["/quests", "/arena", "/", "/login", null].map(hasRoom)).toEqual([false, false, false, false, false]);
  });
});
