"use client";

import { useEffect } from "react";
import { ArrowLeft, Play, HelpCircle, Settings, UserCircle, BookOpen } from "@/components/ui/icons";
import { Button, ButtonLink, Modal } from "@/components/ui";
import { usePause } from "@/hooks/usePause";
import { ROUTES } from "@/lib/routes";
import { lastPage } from "@/lib/worlds";
import { portalCross } from "../common/PortalLink";
import { isTyping } from "@/lib/keys";
import HeroSettings from "./HeroSettings";

/** Every key the Hero world answers to (the Controls page). */
export const CONTROLS: { group: string; keys: [string, string][] }[] = [
  { group: "Anywhere in the Hero world", keys: [["Esc", "Pause menu"], ["↑ ↓", "Move through the menu"], ["Ctrl K", "Search"], ["Ctrl B", "Fold the side panel"]] },
  { group: "In a fight: your move", keys: [["Q", "Strike"], ["W", "Jab"], ["E", "Heavy"], ["R", "Guard"], ["Enter / Space", "The same move again"]] },
  { group: "In a fight: the question", keys: [["1 – 4", "Answer"], ["U", "Ultimate"], ["T", "Taunt"], ["Enter", "Next, after the verdict"]] },
  { group: "Final move and Continue", keys: [["F / Enter", "Final move"], ["P", "Continue with a potion"], ["C", "Continue with coins"], ["Esc", "Give up (on Continue?)"]] },
];


/**
 * The pause menu: Esc anywhere in the Hero world. Resume, Options (sound and the Hero
 * world's switches), Controls (every key), and the portal back to Study. In a fight it pauses the clock (the arena
 * listens to it). Esc that something else used (Continue's give up, a dialog) doesn't open it.
 */
export default function PauseMenu() {
  const open = usePause((s) => s.open);
  const view = usePause((s) => s.view);
  const { show, close, setView } = usePause.getState();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.repeat || isTyping(e.target) || usePause.getState().open) return;
      if (document.querySelector('[aria-modal="true"]')) return;
      // after everyone else has heard it: an Esc a screen used for itself is not a pause
      setTimeout(() => { if (!e.defaultPrevented && !document.querySelector('[aria-modal="true"]')) show(); }, 0);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [show]);

  const title = view === "options" ? "Options" : view === "controls" ? "Controls" : "Paused";
  return (
    <Modal open={open} onClose={close} title={<span className="pixel-font">{title}</span>} className="pause">
      {view === "menu" && (
        <div className="pause__menu" role="group" aria-label="Pause menu">
          <Button variant="primary" block onClick={close}><Play size={16} aria-hidden="true" />Resume</Button>
          <ButtonLink block href={ROUTES.heroProfile} onClick={close}><UserCircle size={16} aria-hidden="true" />Hero profile</ButtonLink>
          <Button block onClick={() => setView("options")}><Settings size={16} aria-hidden="true" />Options</Button>
          <Button block onClick={() => setView("controls")}><HelpCircle size={16} aria-hidden="true" />Controls</Button>
          <Button variant="ghost" block onClick={() => { close(); portalCross("study", lastPage("study")); }}><BookOpen size={16} aria-hidden="true" />Return to Study</Button>
          <p className="pause__hint">A fight&apos;s clock stops while you&apos;re here.</p>
        </div>
      )}
      {view === "options" && (
        <div className="pause__options">
          <HeroSettings />
          <Button variant="ghost" onClick={() => setView("menu")}><ArrowLeft size={16} aria-hidden="true" />Back</Button>
        </div>
      )}
      {view === "controls" && (
        <div className="pause__controls">
          {CONTROLS.map((g) => (
            <section key={g.group} aria-label={g.group}>
              <h3 className="pause__group pixel-font">{g.group}</h3>
              <dl className="pause__keys">
                {g.keys.map(([k, what]) => <div key={k + what}><dt><kbd className="kbd">{k}</kbd></dt><dd>{what}</dd></div>)}
              </dl>
            </section>
          ))}
          <Button variant="ghost" onClick={() => setView("menu")}><ArrowLeft size={16} aria-hidden="true" />Back</Button>
        </div>
      )}
    </Modal>
  );
}
