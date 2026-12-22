"use client";

import { useSyncExternalStore } from "react";
import { Volume2 } from "@/components/ui/icons";
import { Checkbox } from "@/components/ui";
import { DESK_SOUND_EVENT, deskSoundsOn, setDeskSounds } from "@/lib/sound/desk";

const subscribe = (on: () => void) => { window.addEventListener(DESK_SOUND_EVENT, on); return () => window.removeEventListener(DESK_SOUND_EVENT, on); };

/** Settings -> Appearance: Lamplight's stamps, bell and lamp (saved right away, in this browser). */
export default function DeskSounds() {
  const on = useSyncExternalStore(subscribe, deskSoundsOn, () => true);
  return (
    <Checkbox appearance="switch" checked={on} onChange={(e) => setDeskSounds(e.target.checked)}
      label={<span className="flex items-center gap-2"><Volume2 size={14} aria-hidden="true" />Study sounds: {on ? "on" : "off"}</span>}
      description="Lamplight's stamp, bell, lamp and paper. Always quiet when animations are reduced." />
  );
}
