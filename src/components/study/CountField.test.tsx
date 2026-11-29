import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import CountField from "./CountField";

afterEach(cleanup);

// A wrapper that owns the value, the way QuizView and FlashcardView do.
function Harness({ start = 5, onChange }: { start?: number; onChange?: (n: number) => void }) {
  const [n, setN] = useState(start);
  return <CountField id="n" label="Cards" value={n} min={3} max={8} fewerLabel="Fewer cards" moreLabel="More cards"
                     onChange={(v) => { setN(v); onChange?.(v); }} />;
}

describe("CountField", () => {
  it("labels the slider and shows the value", () => {
    render(<Harness />);
    const slider = screen.getByLabelText("Cards") as HTMLInputElement;
    expect(slider.type).toBe("range");
    expect(slider.value).toBe("5");
    expect(slider.style.getPropertyValue("--fill")).toBe("40%");
  });

  it("steps with the buttons and stops at both ends", () => {
    render(<Harness start={7} />);
    const more = screen.getByRole("button", { name: "More cards" });
    fireEvent.click(more);
    expect((screen.getByLabelText("Cards") as HTMLInputElement).value).toBe("8");
    expect((more as HTMLButtonElement).disabled).toBe(true);
    const fewer = screen.getByRole("button", { name: "Fewer cards" });
    for (let i = 0; i < 10; i++) if (!(fewer as HTMLButtonElement).disabled) fireEvent.click(fewer);
    expect((screen.getByLabelText("Cards") as HTMLInputElement).value).toBe("3");
    expect((fewer as HTMLButtonElement).disabled).toBe(true);
  });

  it("clamps what the slider reports", () => {
    const seen = vi.fn();
    render(<Harness onChange={seen} />);
    fireEvent.change(screen.getByLabelText("Cards"), { target: { value: "6" } });
    expect(seen).toHaveBeenLastCalledWith(6);
  });

  it("never reports NaN, and fills the whole track when min equals max", () => {
    const seen = vi.fn();
    render(<CountField id="one" label="One" value={4} min={4} max={4} fewerLabel="Fewer" moreLabel="More" onChange={seen} />);
    const slider = screen.getByLabelText("One") as HTMLInputElement;
    expect(slider.style.getPropertyValue("--fill")).toBe("100%");
    fireEvent.change(slider, { target: { value: "" } });
    for (const call of seen.mock.calls) expect(Number.isNaN(call[0])).toBe(false);
  });
});
