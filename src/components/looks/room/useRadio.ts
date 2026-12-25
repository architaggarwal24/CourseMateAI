import { useFocusMode } from "@/hooks/useFocusMode";
import { STATIONS } from "@/lib/sound/ambient";
import { deskSound } from "@/lib/sound/desk";

/** The room's radio: focus mode's background sound, one station a turn. */
export function useRadio() {
  const sound = useFocusMode((s) => s.sound), setSound = useFocusMode((s) => s.setSound);
  const station = Math.max(0, STATIONS.findIndex((s) => s.id === sound)), { label } = STATIONS[station];
  return {
    station, label, on: station > 0, name: `Radio, ${label.toLowerCase()}. Change station`,
    turn: () => { deskSound("tick"); setSound(STATIONS[(station + 1) % STATIONS.length].id); },
  };
}
