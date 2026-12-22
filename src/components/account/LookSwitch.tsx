"use client";

import { useRef, type KeyboardEvent } from "react";
import { useLook } from "@/hooks/useLook";
import { setLook, type Look } from "@/lib/look";
import { withViewTransition } from "@/components/fx/view-transition";
import "./look-switch.css";

/** Each look drawn small: its colours are named in look-switch.css. */
const PREVIEW: Record<Look, React.ReactNode> = {
  current: (
    <svg viewBox="0 0 120 76" aria-hidden="true">
      <path className="lk-page" d="M0 0h120v76H0z" /><path className="lk-rail" d="M0 0h12v76H0z" />
      <rect className="lk-accent" x="18" y="16" width="46" height="24" rx="3" />
      <path className="lk-card" d="M68 16h46v24H68zM18 44h30v24H18zM52 44h30v24H52zM86 44h28v24H86z" /><path className="lk-text" d="M18 9h34" />
    </svg>
  ),
  lamplight: (
    <svg viewBox="0 0 120 76" aria-hidden="true">
      <path className="lk-wall" d="M0 0h120v34H0z" /><path className="lk-desk" d="M0 34h120v42H0z" />
      <path className="lk-window" d="M76 6h28v20H76z" /><path className="lk-cord" d="M56 0v8" /><path className="lk-lamp" d="M50 8h12l7 12H43z" />
      <path className="lk-paper" d="M14 30l46-2 2 34-46 2z" /><path className="lk-ink" d="M22 40h24M22 47h18" /><path className="lk-note" d="M76 42h22v26H76z" />
    </svg>
  ),
};
const OPTIONS: { value: Look; label: string; text: string }[] = [
  { value: "current", label: "Current", text: "The app as it is" },
  { value: "lamplight", label: "Lamplight", text: "A desk at night" },
];

/**
 * Settings -> Appearance: which look the app wears (lib/look.ts). A radio group: one tab stop, arrow keys move the
 * choice, and the pick applies at once.
 */
export default function LookSwitch() {
  const look = useLook();
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const choose = (value: Look) => { if (value !== look) withViewTransition(() => setLook(value)); };
  const onKey = (e: KeyboardEvent, i: number) => {
    const step = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const next = (i + step + OPTIONS.length) % OPTIONS.length;
    choose(OPTIONS[next].value);
    refs.current[next]?.focus();
  };
  return (
    <div role="radiogroup" aria-label="Look" className="look-switch">
      {OPTIONS.map(({ value, label, text }, i) => (
        <button key={value} ref={(el) => { refs.current[i] = el; }} type="button" role="radio" aria-checked={look === value}
          tabIndex={look === value ? 0 : -1} onClick={() => choose(value)} onKeyDown={(e) => onKey(e, i)} className="look-switch__opt">
          {PREVIEW[value]}
          <span className="look-switch__name">{label}</span>
          <span className="look-switch__text">{text}</span>
        </button>
      ))}
    </div>
  );
}
