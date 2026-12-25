"use client";

import { useSyncExternalStore } from "react";
import { AMBIENT_VOLUME_EVENT, ambientVolume, type AmbientVolume } from "@/lib/sound/ambient";
import { onWindow } from "@/lib/appearance";

const subscribe = onWindow(AMBIENT_VOLUME_EVENT);

/** The background sound's volume (1 low, 2 medium, 3 high), the same in every place that shows it. */
export const useAmbientVolume = () => useSyncExternalStore(subscribe, ambientVolume, () => 3 as AmbientVolume);
