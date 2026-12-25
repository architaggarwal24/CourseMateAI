"use client";

import { useRouter } from "next/navigation";
import RadioRow from "@/components/common/RadioRow";
import { Button } from "@/components/ui";
import { toast } from "@/lib/toast";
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
const option = (value: Look, name: string, text: string) => ({ value, face: <>{PREVIEW[value]}<span className="look-switch__name">{name}</span><span className="look-switch__text">{text}</span></> });
const OPTIONS = [option("current", "Current", "The app as it is"), option("lamplight", "Lamplight", "A desk at night"), option("custom", "Custom", "Build your own")];

/** Settings -> Appearance: which look the app wears (lib/look.ts). */
export default function LookSwitch() {
  const look = useLook();
  const router = useRouter();
  // The studio's code comes with the press (it belongs to the rooms, which Current never downloads), and it opens on
  // Today, where the whole room is on show.
  const openStudio = () => {
    void import("@/components/looks/room/studio-store").then((m) => { m.useStudio.getState().show(); router.push(ROUTES.today); })
      .catch(() => toast.error("The studio didn't load. Check your connection, then try again."));
  };
  const choose = (value: Look) => { if (value !== look) withViewTransition(() => setLook(value)); };
  return (
    <div className="look-switch__box">
      <RadioRow label="Look" value={look} options={OPTIONS} onChoose={choose} className="look-switch" optionClass="look-switch__opt" />
      <Button size="sm" onClick={openStudio}>{look === "custom" ? "Change your room" : "Build a room"}</Button>
    </div>
  );
}
