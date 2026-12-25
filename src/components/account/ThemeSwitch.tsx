"use client";

import { useSyncExternalStore } from "react";
import RadioRow from "@/components/common/RadioRow";
import { withViewTransition } from "@/components/fx/view-transition";
import { Monitor, Moon, Sun } from "@/components/ui/icons";
import { onWindow } from "@/lib/appearance";
import { readThemePref, setThemePref, THEME_EVENT, type ThemePref } from "@/lib/theme";

const subscribe = onWindow(THEME_EVENT);
const OPTIONS: { value: ThemePref; face: React.ReactNode }[] = [
  { value: "system", face: <><Monitor size={15} aria-hidden="true" />System</> },
  { value: "light", face: <><Sun size={15} aria-hidden="true" />Light</> },
  { value: "dark", face: <><Moon size={15} aria-hidden="true" />Dark</> },
];

/** Settings -> Appearance: System / Light / Dark. It also follows a change made from the Ctrl K menu. */
export default function ThemeSwitch() {
  const pref = useSyncExternalStore(subscribe, readThemePref, () => "system" as ThemePref);
  // light <-> dark cross-fades as one picture instead of every surface snapping on its own
  return <RadioRow label="Theme" value={pref} options={OPTIONS} onChoose={(v) => withViewTransition(() => { setThemePref(v); })} className="theme-switch" optionClass="theme-switch__opt" />;
}
