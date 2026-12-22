import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { applyLook, currentLook, DEFAULT_LOOK, hasRoom, LOOK_EVENT, readLook, setLook } from "./look";
import { readAccent, readThemePref, setAccent, setThemePref, THEME_SCRIPT } from "./theme";

beforeEach(() => localStorage.clear());
afterEach(() => { delete document.documentElement.dataset.look; });

describe("the look", () => {
  it("is Current for somebody who never chose, and anything unknown in storage reads as that", () => {
    expect(DEFAULT_LOOK).toBe("current");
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
  it("is on <html> before the first paint, and only a look that exists gets there", () => {
    const run = () => { delete document.documentElement.dataset.look; new Function(THEME_SCRIPT)(); return document.documentElement.dataset.look; };
    localStorage.setItem("cmai_appearance", JSON.stringify({ look: "lamplight" }));
    expect(run()).toBe("lamplight");
    localStorage.setItem("cmai_appearance", JSON.stringify({ look: "x\" onload=" }));
    expect(run()).toBeUndefined();
    applyLook();
    expect(currentLook()).toBe("current");
  });
  it("knows which screens have a room so far", () => {
    expect([hasRoom("/today"), hasRoom("/study"), hasRoom("/quests"), hasRoom(null)]).toEqual([true, false, false, false]);
  });
});
