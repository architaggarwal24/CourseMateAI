import { afterEach, describe, expect, it } from "vitest";
import { LITE_SCRIPT, applyLite, liteFor, liteMode, readLitePref, setLitePref, weakDevice } from "./lite";

afterEach(() => { localStorage.clear(); document.documentElement.classList.remove("lite"); });

describe("lite mode: which devices are weak", () => {
  it.each([
    [{ connection: { saveData: true } }, true],
    [{ connection: { effectiveType: "3g" } }, true],
    [{ connection: { effectiveType: "slow-2g" } }, true],
    [{ deviceMemory: 2, hardwareConcurrency: 8 }, true],
    [{ deviceMemory: 4, hardwareConcurrency: 4 }, true],              // a low-end Chromebook
    [{ deviceMemory: 4, hardwareConcurrency: 8 }, false],             // a mid-range phone
    [{ deviceMemory: 8, hardwareConcurrency: 8, connection: { effectiveType: "4g" } }, false],
    [{}, false],                                                      // Safari and Firefox tell nothing: full app
  ])("%j -> %s, and the head script agrees", (nav, weak) => {
    expect(weakDevice(nav, false)).toBe(weak);
    new Function("navigator", LITE_SCRIPT)(nav);
    expect(document.documentElement.classList.contains("lite")).toBe(weak);
  });
  it("prefers-reduced-data counts too", () => expect(weakDevice({}, true)).toBe(true));
});

describe("lite mode: the choice", () => {
  it("Auto follows the device; On and Off decide", () => {
    expect(liteFor("auto", true)).toBe(true);
    expect(liteFor("auto", false)).toBe(false);
    expect(liteFor("on", false)).toBe(true);
    expect(liteFor("off", true)).toBe(false);
  });
  it("is saved with the other appearance settings and shows as class lite on <html>", () => {
    localStorage.setItem("cmai_appearance", JSON.stringify({ theme: "dark" }));
    expect(readLitePref()).toBe("auto");
    setLitePref("on");
    expect(liteMode()).toBe(true);
    expect(JSON.parse(localStorage.getItem("cmai_appearance")!)).toEqual({ theme: "dark", lite: "on" });
    setLitePref("off");
    expect(liteMode()).toBe(false);
    expect(applyLite()).toBe(false);
  });
  it("the head script applies a saved On before the first paint", () => {
    localStorage.setItem("cmai_appearance", JSON.stringify({ lite: "on" }));
    new Function(LITE_SCRIPT)();
    expect(document.documentElement.classList.contains("lite")).toBe(true);
    document.documentElement.classList.remove("lite");
    localStorage.setItem("cmai_appearance", JSON.stringify({ lite: "off" }));
    new Function(LITE_SCRIPT)();
    expect(document.documentElement.classList.contains("lite")).toBe(false);
  });
});
