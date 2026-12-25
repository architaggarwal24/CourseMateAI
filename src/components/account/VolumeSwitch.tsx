"use client";

import { Button } from "@/components/ui";
import { VOLUMES, setAmbientVolume } from "@/lib/sound/ambient";
import { useAmbientVolume } from "@/hooks/useAmbientVolume";

/** Settings -> Appearance: how loud the radio and the focus sounds play. Applies at once, in this browser. */
export default function VolumeSwitch() {
  const level = useAmbientVolume();
  return (
    <div className="flex gap-2 mt-1" role="group" aria-label="Background sound volume">
      {VOLUMES.map((v) => (
        <Button key={v.id} pressed={level === v.id} className="flex-1" onClick={() => setAmbientVolume(v.id)}>{v.label}</Button>
      ))}
    </div>
  );
}
