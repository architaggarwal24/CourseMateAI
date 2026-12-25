import type { ReactNode } from "react";
import { levelProgress, type Levelled } from "@/lib/game/level";

/** "Lv 4" and the bar to the next level. `name`: whose, for a screen reader. What stands beside the bar is yours to say. */
export default function LevelBar({ name, p, children }: { name?: string; p: Levelled; children?: ReactNode }) {
  const { pct, text } = levelProgress(p);
  return (
    <>
      <span className="sr-only">{name ? `${name} level ${p.level}, ${text}` : `Level ${p.level}`}</span>
      <span className="pixel-font" aria-hidden="true">Lv {p.level}</span>
      <span className="px-hero-card__xp" aria-hidden="true"><span style={{ width: `${pct}%` }} /></span>
      {children ?? (name && <span className="text-xs text-fg-muted" aria-hidden="true">{text}</span>)}
    </>
  );
}
