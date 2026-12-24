"use client";

import { useRouter } from "next/navigation";
import { useRef, type KeyboardEvent } from "react";
import { Button, toast } from "@/components/ui";
import { useLook } from "@/hooks/useLook";
import { setLook, type Look } from "@/lib/look";
import { ROUTES } from "@/lib/routes";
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
  custom: (
    <svg viewBox="0 0 120 76" aria-hidden="true">
      <path className="lk-wall2" d="M0 0h120v34H0z" /><path className="lk-desk2" d="M0 34h120v42H0z" />
      <path className="lk-window2" d="M16 6h28v20H16z" /><path className="lk-cord" d="M66 0v8" /><circle className="lk-globe" cx="66" cy="16" r="9" />
      <path className="lk-paper2" d="M20 32h46v34H20z" /><path className="lk-ink" d="M28 42h24M28 49h18" /><path className="lk-key2" d="M78 52h26v11H78z" />
    </svg>
  ),
};
const OPTIONS: { value: Look; label: string; text: string }[] = [
  { value: "current", label: "Current", text: "The app as it is" },
  { value: "lamplight", label: "Lamplight", text: "A desk at night" },
  { value: "custom", label: "Custom", text: "Build your own" },
];

/**
 * Settings -> Appearance: which look the app wears (lib/look.ts). A radio group: one tab stop, arrow keys move the
 * choice, and the pick applies at once.
 */
export default function LookSwitch() {
  const look = useLook();
  const router = useRouter();
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  // The studio's code comes with the press (it belongs to the rooms, which Current never downloads), and it opens on
  // Today, where the whole room is on show.
  const openStudio = () => {
    void import("@/components/looks/room/studio-store").then((m) => { m.useStudio.getState().show(); router.push(ROUTES.today); })
      .catch(() => toast.error("The studio didn't load. Check your connection, then try again."));
  };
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
    <div className="look-switch__box">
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
    <Button size="sm" onClick={openStudio}>{look === "custom" ? "Change your room" : "Build a room"}</Button>
    </div>
  );
}
