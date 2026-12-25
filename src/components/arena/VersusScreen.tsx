"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui";
import { DIFFICULTY_LABEL, type Battle } from "@/lib/arena/types";
import PixelSprite from "../pixel/PixelSprite";
import LoreTip from "@/components/fx/LoreTip";
import { useFighterLook } from "@/components/champion/useChampionLook";
import { useKeys } from "@/hooks/useKeys";
import { useSecondsSince } from "@/hooks/useClock";
import { ROMAN } from "@/lib/game/format";

/** How long the VS screen holds once the questions are ready (Enter skips it). */
export const VS_HOLD_MS = 2400;

/**
 * The VS screen: your champion on the left, the boss on the right, VS between them, while the last of the
 * fight's questions are written. When they are ready it holds a moment (Enter skips) and the fight opens: no round
 * call, no boss card (the boss's card lives in the Bestiary).
 */
export default function VersusScreen({ battle, ready, failed, onBegin, onRetry }: {
  battle: Battle; ready: boolean; failed: boolean; onBegin: () => void; onRetry: () => void;
}) {
  const { hero: fighter, pet } = useFighterLook(battle);
  const [held, setHeld] = useState(false);
  const secs = useSecondsSince();
  useEffect(() => {
    const hold = setTimeout(() => setHeld(true), VS_HOLD_MS);
    return () => clearTimeout(hold);
  }, []);
  const began = useRef(false);
  const begin = () => { if (began.current || !ready) return; began.current = true; onBegin(); };
  useEffect(() => { if (ready && held) begin(); }, [ready, held]); // eslint-disable-line react-hooks/exhaustive-deps
  useKeys({ Enter: begin });

  const tag = battle.mode === "nemesis" ? "Nemesis" : `Tier ${ROMAN[battle.tier ?? 1] ?? battle.tier}, ${DIFFICULTY_LABEL[battle.difficulty as keyof typeof DIFFICULTY_LABEL] ?? battle.difficulty}`;
  return (
    <section className="arena-vs" aria-labelledby="arena-vs-title" data-ready={ready || undefined}>
      <h2 id="arena-vs-title" className="sr-only">{`${fighter.name} versus ${battle.boss.name}`}</h2>
      <div className="arena-vs__side arena-vs__side--hero" style={{ "--hero-accent": fighter.accent } as React.CSSProperties}>
        <PixelSprite hero={fighter} pet={pet} anim="win" className="arena-vs__sprite" />
        <span className="arena-vs__name pixel-font">{fighter.name}</span>
      </div>
      <span className="arena-vs__vs pixel-font" aria-hidden="true">VS</span>
      <div className="arena-vs__side arena-vs__side--boss">
        {battle.boss.species && <PixelSprite boss={battle.boss.species} anim="idle" fidget flip className="arena-vs__sprite" />}
        <span className="arena-vs__name pixel-font">{battle.boss.name}</span>
        {battle.boss.title && <span className="arena-vs__title">{battle.boss.title}</span>}
        <span className="arena-vs__tag pixel-font">{tag}</span>
      </div>
      <div className="arena-vs__foot">
        <p className="arena-vs__status" role="status" aria-live="polite">
          {failed ? "The questions didn't come. Nothing is lost."
            : ready ? "Ready. Press Enter to fight."
            : <>Writing the fight&apos;s questions…{secs >= 3 && <span className="pixel-font" aria-hidden="true"> {secs}s</span>}</>}
        </p>
        {failed && <Button variant="primary" onClick={onRetry}>Try again</Button>}
        {ready && !failed && <Button variant="primary" onClick={begin} aria-keyshortcuts="Enter">Fight!</Button>}
        {!ready && !failed && <LoreTip />}
      </div>
    </section>
  );
}
