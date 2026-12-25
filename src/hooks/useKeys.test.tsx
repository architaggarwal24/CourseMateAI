import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { numberKeys, useKeys, type Keys } from "./useKeys";

afterEach(cleanup);
const Screen = ({ keys }: { keys: Keys }) => {
  useKeys(keys);
  return <><button>Next</button><button role="radio" aria-checked="true">Card</button><input aria-label="Note" /></>;
};

describe("useKeys", () => {
  it("Enter and Space are the main action, unless a focused button answers them itself", () => {
    const go = vi.fn();
    render(<Screen keys={{ Enter: go }} />);
    fireEvent.keyDown(document.body, { key: "Enter" });
    fireEvent.keyDown(document.body, { key: " " });
    fireEvent.keyDown(screen.getByRole("radio"), { key: "Enter" });              // a choice, not an action
    expect(go).toHaveBeenCalledTimes(3);
    fireEvent.keyDown(screen.getByRole("button", { name: "Next" }), { key: "Enter" });
    expect(go).toHaveBeenCalledTimes(3);
  });

  it("letters work with Caps Lock on, numbers pick in order, and typing or a browser shortcut is left alone", () => {
    const flag = vi.fn(), pick = vi.fn();
    render(<Screen keys={{ f: flag, ...numberKeys(["a", "b"], pick) }} />);
    fireEvent.keyDown(document.body, { key: "F" });
    fireEvent.keyDown(document.body, { key: "2" });
    fireEvent.keyDown(document.body, { key: "3" });
    fireEvent.keyDown(document.body, { key: "f", ctrlKey: true });
    fireEvent.keyDown(screen.getByRole("textbox"), { key: "f" });
    expect(flag).toHaveBeenCalledTimes(1);
    expect(pick.mock.calls).toEqual([["b"]]);
  });

  it("does what the screen says now, and swallows the key only when it uses it", () => {
    const first = vi.fn(), second = vi.fn();
    const { rerender } = render(<Screen keys={{ p: first }} />);
    rerender(<Screen keys={{ p: second, c: false }} />);
    expect(fireEvent.keyDown(document.body, { key: "p" })).toBe(false);          // default prevented
    expect(fireEvent.keyDown(document.body, { key: "c" })).toBe(true);
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });
});
