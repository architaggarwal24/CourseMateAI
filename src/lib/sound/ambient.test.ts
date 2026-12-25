import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// A stand-in for the browser's audio graph: it records where the output gain is sent.
const gains: { target: number[]; ramp: number[] }[] = [];
class FakeParam { value = 0; constructor(private log?: { target: number[]; ramp: number[] }) {}
  setValueAtTime() {} exponentialRampToValueAtTime() {} cancelScheduledValues() {}
  linearRampToValueAtTime(v: number) { this.log?.ramp.push(v); }
  setTargetAtTime(v: number) { this.log?.target.push(v); } }
class FakeNode { connect() { return this; } disconnect() {} start() {} stop() {} type = ""; loop = false; buffer: unknown = null; frequency = new FakeParam(); }
class FakeGain extends FakeNode { log = { target: [] as number[], ramp: [] as number[] }; gain = new FakeParam(this.log); constructor() { super(); gains.push(this.log); } }
class FakeContext { state = "running"; currentTime = 0; sampleRate = 100; destination = {};
  createGain() { return new FakeGain(); } createOscillator() { return new FakeNode(); } createBiquadFilter() { return new FakeNode(); }
  createBufferSource() { return new FakeNode(); } createBuffer(_c: number, len: number) { return { getChannelData: () => new Float32Array(len) }; } resume() { return Promise.resolve(); } }

beforeEach(() => { vi.useFakeTimers(); vi.resetModules(); gains.length = 0; localStorage.clear(); vi.stubGlobal("AudioContext", FakeContext); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("the background sound's volume (the radio, the focus sounds)", () => {
  it("is high until you turn it down, and is remembered next to the other choices kept in this browser", async () => {
    const { ambientVolume, setAmbientVolume, AMBIENT_VOLUME_EVENT } = await import("./ambient");
    localStorage.setItem("cmai_appearance", JSON.stringify({ look: "lamplight" }));
    expect(ambientVolume()).toBe(3);
    const heard = vi.fn();
    window.addEventListener(AMBIENT_VOLUME_EVENT, heard);
    setAmbientVolume(1);
    expect(ambientVolume()).toBe(1);
    expect(JSON.parse(localStorage.getItem("cmai_appearance")!)).toEqual({ look: "lamplight", ambientVolume: 1 });
    expect(heard).toHaveBeenCalledTimes(1);
    window.removeEventListener(AMBIENT_VOLUME_EVENT, heard);
    localStorage.setItem("cmai_appearance", JSON.stringify({ ambientVolume: 9 }));
    expect(ambientVolume()).toBe(3);                                               // nonsense in storage is ignored
  });

  it("a sound fades in to the level it was left at, and turning the knob changes what is playing", async () => {
    const { ambient, setAmbientVolume } = await import("./ambient");
    setAmbientVolume(2);
    ambient.play("rain");
    const out = gains[0];                                                          // the first gain made is the output
    expect(out.ramp).toEqual([0.6]);
    setAmbientVolume(1);
    expect(out.target.at(-1)).toBe(0.3);
    setAmbientVolume(3);
    expect(out.target.at(-1)).toBe(1);
    ambient.stop();
    setAmbientVolume(1);                                                           // nothing playing: only remembered
    expect(out.target.at(-1)).toBe(1);
  });
});
