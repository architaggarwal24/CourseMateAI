"use client";

import { VOLUMES, setAmbientVolume } from "@/lib/sound/ambient";
import { useAmbientVolume } from "@/hooks/useAmbientVolume";
import "./volume-knob.css";

/**
 * The background sound's volume, as one button that steps low, medium, high, where there is no room for three: the
 * radio's knob in a room and the focus bar's in the Current look. Three bars show where it is.
 */
export default function VolumeKnob() {
  const level = useAmbientVolume();
  return (
    <button type="button" className="volume-knob" data-level={level}
      aria-label={`Volume: ${VOLUMES[level - 1].label.toLowerCase()}. Change volume`}
      onClick={() => setAmbientVolume(VOLUMES[level % VOLUMES.length].id)}>
      <span className="volume-knob__bars" aria-hidden="true"><i /><i /><i /></span>
    </button>
  );
}
