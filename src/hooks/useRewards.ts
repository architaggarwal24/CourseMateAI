import { useCallback } from "react";
import { announceAchievements } from "@/lib/fx/celebrate";
import { rewardText, type Rewards } from "@/lib/game/reward-text";
import { toast } from "@/lib/toast";
import { useHUDStore } from "./useHUD";

/**
 * Something was studied: the header's numbers soon after, and what it paid, said once: "+50 XP, +25 coins" (under
 * `title`, when the moment has one), then any achievement's banner. Nothing is said when nothing was paid (an
 * achievement can still come with the study that found the day's rewards spent).
 */
export function useRewards(): (rewards: Rewards | null | undefined, title?: string) => void {
  const refreshIfStale = useHUDStore((s) => s.refreshIfStale);
  return useCallback((rewards, title) => {
    void refreshIfStale(5_000);                          // the streak and the quests move even when nothing is paid
    if (!rewards) return;
    if (rewards.ok !== false) {
      const paid = rewardText(rewards.xp_gained, rewards.coins_gained);
      if (title) toast.success(title, { description: paid || undefined }); else if (paid) toast.success(paid);
    }
    announceAchievements(rewards.new_achievements);
  }, [refreshIfStale]);
}
