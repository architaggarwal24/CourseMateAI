// The desk's sounds (DESIGN.md, Sound): a lamp chain, paper, a rubber stamp, a brass bell. All made here from noise and
// sine waves, so there is nothing to download and nothing anyone else recorded. On by default; off under reduced motion
// and with the "Study sounds" switch in Settings. A browser plays nothing before the first tap or key press.
import { reducedMotion } from "@/components/fx/motion";

export type DeskSound = "lamp" | "paper" | "pen" | "tick" | "stamp" | "bell" | "done" | "drop" | "purr";
const KEY = "cmai_appearance";
export const DESK_SOUND_EVENT = "cmai:desk-sounds";

function prefs(): Record<string, unknown> {
  try { const v = JSON.parse(localStorage.getItem(KEY) || "{}"); return v && typeof v === "object" ? v : {}; } catch { return {}; }
}
export const deskSoundsOn = (): boolean => typeof window !== "undefined" && prefs().deskSounds !== false;
export function setDeskSounds(on: boolean) {
  try { localStorage.setItem(KEY, JSON.stringify({ ...prefs(), deskSounds: on })); } catch { /* private mode */ }
  window.dispatchEvent(new CustomEvent(DESK_SOUND_EVENT, { detail: on }));
}

let audio: AudioContext | null = null;
function ctx(): AudioContext | null {
  // before the first gesture a context would start suspended and the sound would come out late, or not at all
  if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return null;
  if (!audio) {
    const C = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!C) return null;
    audio = new C();
  }
  if (audio.state === "suspended") void audio.resume().catch(() => {});
  return audio;
}

/** A burst of filtered noise that dies away: clicks, paper, the thud of a stamp. */
function rustle(a: AudioContext, at: number, len: number, f: number, q: number, v: number, to?: number) {
  const n = a.createBufferSource(), b = a.createBuffer(1, Math.ceil(a.sampleRate * len), a.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
  const band = a.createBiquadFilter(), g = a.createGain();
  band.type = "bandpass"; band.Q.value = q; band.frequency.setValueAtTime(f, at);
  if (to) band.frequency.linearRampToValueAtTime(to, at + len);
  g.gain.value = v; n.buffer = b;
  n.connect(band); band.connect(g); g.connect(a.destination); n.start(at);
}
function tone(a: AudioContext, at: number, f: number, len: number, v: number) {
  const o = a.createOscillator(), g = a.createGain();
  o.frequency.value = f;
  g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(v, at + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, at + len);
  o.connect(g); g.connect(a.destination); o.start(at); o.stop(at + len);
}

const PLAY: Record<DeskSound, (a: AudioContext, t: number) => void> = {
  lamp: (a, t) => { rustle(a, t, 0.018, 2600, 1.5, 0.5); rustle(a, t + 0.055, 0.03, 1300, 1.5, 0.4); },
  paper: (a, t) => rustle(a, t, 0.2, 900, 0.8, 0.16, 2400),
  pen: (a, t) => rustle(a, t, 0.4, 3200, 2.2, 0.14, 4600),
  tick: (a, t) => rustle(a, t, 0.022, 2100, 1, 0.22),
  stamp: (a, t) => { rustle(a, t, 0.07, 220, 0.8, 0.95); rustle(a, t, 0.02, 1500, 1, 0.25); },
  bell: (a, t) => { tone(a, t, 1568, 1.3, 0.09); tone(a, t, 3140, 0.7, 0.035); tone(a, t, 4186, 0.4, 0.02); },
  done: (a, t) => { tone(a, t, 523, 0.3, 0.07); tone(a, t + 0.09, 784, 0.42, 0.07); },
  purr: (a, t) => { for (let i = 0; i < 14; i++) rustle(a, t + i * 0.055, 0.04, 95, 1.2, 0.7); },
  drop: (a, t) => { tone(a, t, 880, 0.12, 0.06); tone(a, t + 0.07, 1250, 0.12, 0.05); },
};

export function deskSound(name: DeskSound): void {
  if (typeof window === "undefined" || !deskSoundsOn() || reducedMotion()) return;
  try { const a = ctx(); if (a) PLAY[name](a, a.currentTime); } catch { /* no sound is never an error */ }
}
