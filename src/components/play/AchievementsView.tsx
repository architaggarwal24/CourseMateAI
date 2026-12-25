"use client";

import { useState, useEffect } from "react";
import { BookOpen, Coins, Flame, Lock, Shield, Star, Sword, Swords, TrendingUp, Trophy, Zap, type IconType } from "@/components/ui/icons";
import { fetchAchievements, type Achievement } from "@/lib/game/api";
import { useHUDStore } from "@/hooks/useHUD";
import { Badge } from "@/components/ui";
import FilterBar from "./FilterBar";
import PixelLoader from "./PixelLoader";
import { RARITIES, RARITY_LABEL, rarityClass, type Rarity } from "@/lib/game/rarity";

/** What an achievement can count: its icon, and what the number under the bar is a number of. */
export const COUNTED: Record<string, { Icon: IconType; label: string }> = {
  total_quizzes_completed: { Icon: Star, label: "quizzes" },
  streak_days: { Icon: Flame, label: "day streak" },
  total_bosses_defeated: { Icon: Swords, label: "bosses defeated" },
  current_level: { Icon: TrendingUp, label: "level" },
  best_quiz_accuracy: { Icon: Zap, label: "% accuracy" },
  nightmare_bosses_defeated: { Icon: Shield, label: "nightmare clears" },
  bestiary_creatures_defeated: { Icon: BookOpen, label: "creatures beaten" },
  bestiary_banes_found: { Icon: Sword, label: "banes found" },
};

const onDate = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

export default function AchievementsView() {
  const guestMode = useHUDStore((s) => s.guestMode);
  const [achievements, setAchievements] = useState<Achievement[]>([]);
  const [unlocked, setUnlocked] = useState<Record<string, string>>({});
  const [progress, setProgress] = useState<Record<string, number>>({});
  const [load, setLoad] = useState<"loading" | "failed" | "ready">("loading");
  const [tries, setTries] = useState(0);
  const [filter, setFilter] = useState<"all" | "unlocked" | "locked">("all");
  const [tierFilter, setTierFilter] = useState<"all" | Rarity>("all");

  useEffect(() => {
    setLoad("loading");
    fetchAchievements()
      .then((d) => { setAchievements(d.achievements); setUnlocked(d.unlocked); setProgress(d.progress); setLoad("ready"); })
      .catch(() => setLoad("failed"));
  }, [tries]);

  const tiers = ["all", ...RARITIES] as const;
  const unlockedCount = achievements.filter((a) => unlocked[a.achievement_id]).length;

  const filtered = achievements.filter((a) => {
    const isUnlocked = !!unlocked[a.achievement_id];
    if (filter === "unlocked" && !isUnlocked) return false;
    if (filter === "locked"   && isUnlocked)  return false;
    if (tierFilter !== "all"  && a.tier !== tierFilter) return false;
    return true;
  });

  if (load !== "ready") return <PixelLoader label="Opening the trophy case" onRetry={load === "failed" ? () => setTries((n) => n + 1) : undefined} />;

  const count = (pred: (a: Achievement) => boolean) => achievements.filter(pred).length;
  const pctDone = achievements.length ? Math.round((unlockedCount / achievements.length) * 100) : 0;

  return (
    <div className="ach">
      <header className="ach__head">
        <div className="ach__title">
          <Trophy size={22} aria-hidden="true" className="ach__trophy" />
          <div>
            <h2 className="collection-title__name">Achievements</h2>
            <p className="collection-title__desc">{guestMode ? "Log in to track your achievements" : `${unlockedCount} of ${achievements.length} unlocked`}</p>
          </div>
          {!guestMode && achievements.length > 0 && <p className="ach__pct pixel-font">{pctDone}%<span>complete</span></p>}
        </div>
        {!guestMode && achievements.length > 0 && (
          <div className="px-meter" role="progressbar" aria-label="Achievements unlocked" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pctDone}>
            <span style={{ width: `${pctDone}%` }} />
          </div>
        )}
        <div className="ach__filters">
          <FilterBar label="Show" value={filter} onChange={setFilter} options={[
            { id: "all", label: "All", count: achievements.length },
            { id: "unlocked", label: "Unlocked", count: unlockedCount },
            { id: "locked", label: "Locked", count: achievements.length - unlockedCount },
          ]} />
          <FilterBar label="Tier" value={tierFilter} onChange={setTierFilter} options={tiers.map((t) => ({
            id: t, label: t === "all" ? "Every tier" : RARITY_LABEL[t],
            icon: t === "all" ? undefined : <span className={`ach__dot ${rarityClass(t)}`} aria-hidden="true" />,
            count: t === "all" ? undefined : count((a) => a.tier === t),
          }))} />
        </div>
      </header>

      <div className="ach__body" role="region" aria-label="Achievements" tabIndex={0}>
        {filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-64 text-fg-muted">
            <Trophy size={40} className="mb-3 opacity-20" />
            <p className="text-sm">No achievements match this filter</p>
          </div>
        ) : (
          <ul className="ach__grid">
            {filtered.map((a) => {
              const isUnlocked = !!unlocked[a.achievement_id];
              const tier = a.tier;
              const statValue = progress[a.unlock_type] ?? 0;
              const threshold = a.unlock_threshold;
              const pct = Math.min(100, Math.round((statValue / threshold) * 100));
              const { Icon, label } = COUNTED[a.unlock_type];
              return (
                <li key={a.achievement_id} className={`ach-card ${rarityClass(tier)}`} data-unlocked={isUnlocked || undefined}>
                  <div className="ach-card__top">
                    <span className="ach-card__icon">
                      {isUnlocked ? <Icon size={32} /> : <Lock size={20} role="img" aria-label="Locked" />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <h3 className="ach-card__name">{a.name}</h3>
                      <p className="ach-card__desc">{a.description}</p>
                    </div>
                    <Badge tone={tier}>{RARITY_LABEL[tier]}</Badge>
                  </div>
                  {!isUnlocked && !guestMode && (
                    <div className="ach-card__progress">
                      <span className="ach-card__line"><span>{statValue} / {threshold} {label}</span><span>{pct}%</span></span>
                      <span className="px-meter px-meter--thin" aria-hidden="true"><span style={{ width: `${pct}%` }} /></span>
                    </div>
                  )}
                  <div className="ach-card__foot">
                    <span>{isUnlocked ? `Unlocked ${onDate(unlocked[a.achievement_id])}` : "Reward"}</span>
                    <span className="ach-card__reward">
                      {a.reward_xp > 0 && <span className="text-ink-purple">+{a.reward_xp} XP</span>}
                      {a.reward_coins > 0 && <span className="text-ink-gold inline-flex items-center gap-1">+{a.reward_coins}<Coins size={12} aria-label="coins" /></span>}
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
