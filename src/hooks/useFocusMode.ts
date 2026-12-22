"use client";

import { create } from "zustand";
import { ambient, type Ambient } from "@/lib/sound/ambient";
import { BREAK_MS, FOCUS_MS } from "@/lib/game/focus";

/**
 * Study's focus mode (the two worlds, Stage 6): a distraction-free view with a Pomodoro clock and ambient sound.
 * The clock is a deadline (`endsAt`), or the time it had left while paused.
 */
export type FocusPhase = "focus" | "break";
interface FocusState {
  on: boolean;
  phase: FocusPhase;
  endsAt: number | null;
  pausedLeft: number | null;
  sessions: number;
  sound: Ambient;
  /** How long a focus phase is: 25 minutes, or what Lamplight's dial was set to. */
  focusMs: number;
  start: (ms?: number) => void;
  /** Ends it, and the ambient sound with it (unless `keepSound`: Lamplight's radio has its own switch). */
  exit: (opts?: { keepSound?: boolean }) => void;
  togglePause: () => void;
  /** The phase ran out: focus -> break (a session done), break -> focus. */
  advance: () => FocusPhase;
  setSound: (s: Ambient) => void;
}

export const useFocusMode = create<FocusState>()((set, get) => ({
  on: false, phase: "focus", endsAt: null, pausedLeft: null, sessions: 0, sound: "off", focusMs: FOCUS_MS,
  start: (ms = FOCUS_MS) => set({ on: true, phase: "focus", focusMs: ms, endsAt: Date.now() + ms, pausedLeft: null }),
  exit: ({ keepSound = false } = {}) => {
    if (!keepSound) ambient.stop();
    set((s) => ({ on: false, endsAt: null, pausedLeft: null, sound: keepSound ? s.sound : "off" }));
  },
  togglePause: () => {
    const { endsAt, pausedLeft } = get();
    if (pausedLeft !== null) set({ endsAt: Date.now() + pausedLeft, pausedLeft: null });
    else if (endsAt !== null) set({ pausedLeft: Math.max(0, endsAt - Date.now()), endsAt: null });
  },
  advance: () => {
    const next: FocusPhase = get().phase === "focus" ? "break" : "focus";
    set((s) => ({ phase: next, endsAt: Date.now() + (next === "focus" ? s.focusMs : BREAK_MS), pausedLeft: null, sessions: s.sessions + (next === "break" ? 1 : 0) }));
    return next;
  },
  setSound: (s) => { ambient.play(s); set({ sound: s }); },
}));
