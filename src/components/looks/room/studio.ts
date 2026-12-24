"use client";

import { create } from "zustand";
import { currentLook, setLook } from "@/lib/look";
import { cleanRoom, readRoom, saveRoom, type RoomConfig } from "@/lib/looks/room";

export const STUDIO_TABS = ["start", "room", "light", "paper", "buttons", "things"] as const;
export type StudioTab = (typeof STUDIO_TABS)[number];

interface Studio {
  open: boolean;
  tab: StudioTab;
  /** The chalk in hand, or null. */
  chalk: string | null;
  /** The sticker being changed: its place in the list. */
  picked: number | null;
  undo: RoomConfig[];
  show(): void;
  close(): void;
  setTab(tab: StudioTab): void;
  setChalk(color: string | null): void;
  pick(i: number | null): void;
  /** Change the room, at once and saved. `run`: changes with the same name in quick succession undo as one. */
  edit(patch: Partial<RoomConfig>, run?: string): void;
  back(): void;
}

let last = { run: "", at: 0 };

/** The studio's state (Studio.tsx). The room itself lives in this browser's storage (lib/looks/room.ts): editing writes there, and every screen follows. */
export const useStudio = create<Studio>()((set, get) => ({
  open: false, tab: "start", chalk: null, picked: null, undo: [],
  show() { if (currentLook() !== "custom") setLook("custom"); set({ open: true }); },
  close() { set({ open: false, chalk: null, picked: null }); },
  setTab(tab) { set({ tab, chalk: null }); },
  setChalk(chalk) { set({ chalk, picked: null }); },
  pick(picked) { set({ picked }); },
  edit(patch, run = "") {
    const now = readRoom(), merge = !!run && run === last.run && Date.now() - last.at < 1200;
    last = { run, at: Date.now() };
    if (!merge) set({ undo: [...get().undo, now].slice(-40) });
    saveRoom(cleanRoom({ ...now, ...patch }));
  },
  back() {
    const undo = [...get().undo], was = undo.pop();
    if (!was) return;
    last = { run: "", at: 0 };
    set({ undo, picked: null });
    saveRoom(was);
  },
}));
