"use client";

import { Coins, FlaskConical, type IconType, Star } from "@/components/ui/icons";
import { useHUDStore } from "@/hooks/useHUD";
import { minSec } from "@/lib/game/format";
import { TIMED_BUFFS } from "@/lib/game/buffs";
import { useSecondsLeft } from "@/hooks/useClock";

const LOOK: Record<string, { Icon: IconType; color: string }> = {
  xp_boost_1h: { Icon: FlaskConical, color: "text-ink-purple" },
  xp_boost_2h: { Icon: Star, color: "text-ink-purple" },
  coin_boost_1h: { Icon: Coins, color: "text-ink-gold" },
};

function TimedBuffRow({ effect, data }: { effect: string; data: any }) {
  const remaining = useSecondsLeft((data.expires_at || 0) * 1000)!;

  const { Icon, color } = LOOK[effect] ?? LOOK.xp_boost_1h;

  const isUrgent   = remaining <= 60;
  const isWarning  = remaining <= 300;
  const pulseClass = isUrgent ? "animate-pulse" : "";

  return (
    <div className={`buff ${color} ${pulseClass}`} data-urgency={isUrgent ? "urgent" : isWarning ? "warning" : undefined}>
      <span className="inline-flex items-center gap-1.5"><Icon size={14} aria-hidden="true" />{TIMED_BUFFS[effect].text}</span>
      <span className="buff__time pixel-font">{minSec(remaining)}</span>
    </div>
  );
}

export default function ActiveBuffsSidebar() {
  const buffs = useHUDStore((s) => s.buffs);

  const timedEntries = Object.entries(buffs || {}).filter(([effect]) => effect in TIMED_BUFFS);         // (an arena potion waits for a fight: it has no clock)

  if (timedEntries.length === 0) return null;

  return (
    <div className="buffs">
      <p className="buffs__label">Active buffs</p>
      {timedEntries.map(([effect, data]) => (
        <TimedBuffRow key={effect} effect={effect} data={data} />
      ))}
    </div>
  );
}