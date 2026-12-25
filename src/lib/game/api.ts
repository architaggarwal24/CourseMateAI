// The Hero world's own numbers and what can be claimed (the arena's calls are in lib/arena/api.ts).
import { api } from "@/lib/api";
import type { Rarity } from "./rarity";

export const fetchHUD = () => api.GET("/hud");
export const claimQuest = (questType: string) => api.POST("/daily-quests/claim", { body: { quest_type: questType } });
export interface Achievement {
  achievement_id: string; name: string; description: string; unlock_type: string; unlock_threshold: number;
  reward_xp: number; reward_coins: number; tier: Rarity;
}
export const fetchAchievements = () => api.GET<{ achievements: Achievement[]; unlocked: Record<string, string>; progress: Record<string, number> }>("/achievements");
