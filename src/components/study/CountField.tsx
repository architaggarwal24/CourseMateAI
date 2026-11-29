"use client";

import { Minus, Plus } from "@/components/ui/icons";
import { Button } from "@/components/ui";

/**
 * How many (questions, cards): [-] a slider [value] [+] (Stage 6: one control for every tool that asks for a count,
 * instead of a copy in each). The slider's filled part follows the value through --fill.
 */
export default function CountField({ id, label, value, min, max, onChange, fewerLabel, moreLabel }: {
  id: string; label: string; value: number; min: number; max: number; onChange: (n: number) => void;
  /** The buttons' names for screen readers, e.g. "Fewer questions" / "More questions". */
  fewerLabel: string; moreLabel: string;
}) {
  // A value that is not a number keeps the current one, so the count can never become NaN.
  const clamp = (n: number) => (Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : value);
  const fill = max > min ? ((value - min) / (max - min)) * 100 : 100;
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium text-fg-2 mb-2">{label}</label>
      <div className="study-count">
        <Button size="sm" icon aria-label={fewerLabel} onClick={() => onChange(clamp(value - 1))} disabled={value <= min}><Minus size={14} /></Button>
        <input id={id} type="range" min={min} max={max} value={value} onChange={(e) => onChange(clamp(parseInt(e.target.value)))}
               className="study-count__range" style={{ ["--fill" as string]: `${fill}%` }} />
        <span className="study-count__value" aria-hidden="true">{value}</span>
        <Button size="sm" icon aria-label={moreLabel} onClick={() => onChange(clamp(value + 1))} disabled={value >= max}><Plus size={14} /></Button>
      </div>
    </div>
  );
}
