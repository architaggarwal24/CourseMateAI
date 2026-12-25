"use client";

import { useEffect } from "react";
import { toast } from "@/lib/toast";
import { useHUDStore } from "@/hooks/useHUD";
import { useHeroPrefs, type HeroPrefs } from "@/hooks/useHeroPrefs";
import { setRelaxedClock } from "@/lib/arena/api";
import { useSound } from "@/lib/sound/chip";

const PREFS: { key: keyof HeroPrefs; label: string; hint: string }[] = [
  { key: "cursor", label: "Pixel cursor", hint: "A pixel-art pointer in the Hero world" },
  { key: "menuSounds", label: "Menu sounds", hint: "A blip as you move through the menu" },
  { key: "lobbyMusic", label: "Lobby music", hint: "Soft chiptune outside of fights" },
  { key: "scanlines", label: "CRT scanlines", hint: "Like an old arcade screen" },
  { key: "nudge", label: "Study reminder", hint: "After a long while here, the Scribe suggests your reviews" },
];

/** The Hero world's switches (the pause menu's Options, and your profile): kept in this browser, except the clock. */
export default function HeroSettings() {
  const sound = useSound();
  const prefs = useHeroPrefs();
  useEffect(() => { sound.load(); prefs.load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <>
      <RelaxedClock />
      <Row label="Sound" hint="Every sound in the Hero world" on={sound.on} set={sound.setOn} />
      <Row label="Arena music" hint="Chiptune during fights" on={sound.on && sound.music} set={sound.setMusic} />
      {PREFS.map((p) => <Row key={p.key} label={p.label} hint={p.hint} on={prefs[p.key]} set={(on) => prefs.set({ [p.key]: on })} />)}
    </>
  );
}

/** Accessibility. Kept with the account, because the server times every answer; a fight keeps the clock it started with. */
function RelaxedClock() {
  const on = useHUDStore((s) => s.relaxedClock);
  const guest = useHUDStore((s) => s.guestMode);
  if (guest) return null;
  const set = (next: boolean) => {
    const { patch } = useHUDStore.getState();
    patch({ relaxedClock: next });
    setRelaxedClock(next).catch(() => {
      patch({ relaxedClock: !next });
      toast.error("That didn't save. Check your connection and try again.");
    });
  };
  return <Row label="Relaxed clock" hint="Half again as long to answer, from your next fight, and a wrong answer waits until you move on. Speed bonuses stay the same." on={on} set={set} />;
}

/** One switch (a button with aria-pressed, like the sound switch) with its name and what it does. */
function Row({ label, hint, on, set }: { label: string; hint: string; on: boolean; set: (on: boolean) => void }) {
  return (
    <div className="pause__row">
      <span><span className="block text-fg">{label}</span><span className="pause__row-hint">{hint}</span></span>
      <button type="button" className="pause__switch" aria-pressed={on} aria-label={label} onClick={() => set(!on)} data-on={on || undefined}>
        <span aria-hidden="true">{on ? "ON" : "OFF"}</span>
      </button>
    </div>
  );
}
