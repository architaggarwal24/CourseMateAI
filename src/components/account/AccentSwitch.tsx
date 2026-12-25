"use client";

import { useSyncExternalStore } from "react";
import RadioRow from "@/components/common/RadioRow";
import { onWindow } from "@/lib/appearance";
import { ACCENT_EVENT, ACCENTS, readAccent, setAccent, type Accent } from "@/lib/theme";

const subscribe = onWindow(ACCENT_EVENT);
const LABEL: Record<Accent, string> = { ink: "Ink", teal: "Teal", plum: "Plum", forest: "Forest", ember: "Ember" };
const OPTIONS = ACCENTS.map((a) => ({ value: a, face: <><span className="accent-switch__dot" aria-hidden="true" />{LABEL[a]}</> }));

/** Settings -> Appearance: Study's accent colour, readable in light and dark. The Hero world keeps its own colours. */
export default function AccentSwitch() {
  const accent = useSyncExternalStore(subscribe, readAccent, () => "ink" as Accent);
  return <RadioRow label="Accent colour" value={accent} options={OPTIONS} onChoose={setAccent} className="theme-switch accent-switch" optionClass="theme-switch__opt" />;
}
