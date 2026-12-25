"use client";

import { useEffect, useRef, useState } from "react";
import { Coins, FlaskConical, Flag } from "@/components/ui/icons";
import { Button } from "@/components/ui";
import type { Battle } from "@/lib/arena/types";
import { useKeys } from "@/hooks/useKeys";
import { useSecondsLeft } from "@/hooks/useClock";
import { CONTINUE_GRACE_MS } from "@/lib/arena/rules";

/** The server settles the fight once its grace is over: ask just after. */
const SETTLE_AFTER_MS = CONTINUE_GRACE_MS + 500;

/**
 * Knocked down: CONTINUE? with a countdown. A health potion from the bag brings you back free; coins cost
 * more each time; up to 3 a fight (the boss keeps its HP). Keys: P potion, C coins, Esc give up. When the count
 * reaches 0 the fight is lost (the server settles it; this asks for the result a moment later).
 */
export default function ContinueScreen({ battle, potions, onContinue, onGiveUp, onTimeout }: {
  battle: Battle; potions: number; onContinue: (by: "potion" | "coins") => Promise<boolean>; onGiveUp: () => void; onTimeout: () => void;
}) {
  const down = battle.down!;
  const deadline = Date.parse(down.deadline);
  const left = useSecondsLeft(deadline)!;
  const [busy, setBusy] = useState<"potion" | "coins" | null>(null);
  useEffect(() => {
    const settle = setTimeout(onTimeout, Math.max(0, deadline - Date.now()) + SETTLE_AFTER_MS);
    return () => clearTimeout(settle);
  }, [deadline]); // eslint-disable-line react-hooks/exhaustive-deps

  const can = down.can_continue && left > 0 && busy === null;
  const go = async (by: "potion" | "coins") => { setBusy(by); await onContinue(by); setBusy(null); };
  useKeys({ p: can && potions > 0 && (() => go("potion")), c: can && (() => go("coins")), Escape: onGiveUp });
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus({ preventScroll: true }); }, []);

  return (
    <section className="arena-continue" aria-labelledby="arena-continue-title" data-urgent={left <= 3 || undefined}>
      <h3 id="arena-continue-title" ref={heading} tabIndex={-1} className="arena-continue__title pixel-font">Continue?</h3>
      <p className="arena-continue__count pixel-font" role="timer" aria-label={`${left} seconds to continue`}>{left}</p>
      <p className="m-0 text-sm text-fg-2">
        {down.can_continue
          ? <>You&apos;re down. Get back up with full hearts: {battle.boss.name} keeps its wounds. Continue {down.continues + 1} of {down.max}.</>
          : <>No continues left in this fight.</>}
      </p>
      <div className="arena-continue__actions">
        <Button variant="reward" disabled={!can || potions <= 0} loading={busy === "potion"} aria-keyshortcuts="P" onClick={() => void go("potion")}>
          <FlaskConical size={16} aria-hidden="true" />Use a potion <span className="arena-item-count pixel-font">x{potions}</span>
        </Button>
        <Button variant="primary" disabled={!can} loading={busy === "coins"} aria-keyshortcuts="C" onClick={() => void go("coins")}>
          <Coins size={16} aria-hidden="true" />Pay {down.coins} coins
        </Button>
        <Button variant="ghost" onClick={onGiveUp} aria-keyshortcuts="Escape"><Flag size={16} aria-hidden="true" />Give up</Button>
      </div>
    </section>
  );
}
