import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import VolumeKnob from "./VolumeKnob";
import VolumeSwitch from "@/components/account/VolumeSwitch";
import { ambientVolume } from "@/lib/sound/ambient";

beforeEach(() => localStorage.clear());
afterEach(cleanup);

describe("the volume knob", () => {
  it("steps low, medium, high and round again, says where it is, and two knobs agree", () => {
    render(<><VolumeKnob /><VolumeKnob /></>);
    const [knob, twin] = screen.getAllByRole("button");
    expect(knob.getAttribute("aria-label")).toBe("Volume: high. Change volume");
    fireEvent.click(knob);
    expect(knob.getAttribute("aria-label")).toBe("Volume: low. Change volume");
    expect(twin.getAttribute("aria-label")).toBe("Volume: low. Change volume");
    expect(ambientVolume()).toBe(1);
    fireEvent.click(twin);
    expect(knob.getAttribute("aria-label")).toBe("Volume: medium. Change volume");
    fireEvent.click(knob);
    expect(knob.getAttribute("aria-label")).toBe("Volume: high. Change volume");
  });

  it("Settings offers the three levels by name, and a knob elsewhere follows the one picked", () => {
    render(<><VolumeSwitch /><VolumeKnob /></>);
    const levels = screen.getByRole("group", { name: "Background sound volume" });
    const pressed = () => Array.from(levels.querySelectorAll("button")).map((b) => `${b.textContent}:${b.getAttribute("aria-pressed")}`);
    expect(pressed()).toEqual(["Low:false", "Medium:false", "High:true"]);
    fireEvent.click(screen.getByRole("button", { name: "Medium" }));
    expect(pressed()).toEqual(["Low:false", "Medium:true", "High:false"]);
    expect(ambientVolume()).toBe(2);
    expect(screen.getByRole("button", { name: "Volume: medium. Change volume" })).toBeTruthy();
  });
});
