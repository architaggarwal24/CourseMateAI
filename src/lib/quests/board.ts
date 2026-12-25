// The quest board's shapes and links (server: src/server/game/scrolls.ts). Every quest is a scroll; "Answer
// the call" opens the place it is done.
import { api } from "@/lib/api/client";
import { ROUTES } from "@/lib/routes";

export type ScrollKind = "daily" | "weekly" | "hunt" | "story";
export interface Call { place: string; topic?: string }
export interface Scroll {
  id: string; kind: ScrollKind; title: string; text: string; target: number; progress: number;
  completed: boolean; claimed: boolean; reward: { xp: number; coins: number }; call: Call;
  /** A hunt: the creature whose lost page it finds. */
  lost_page?: string;
}
export interface Board {
  week: string;
  weekly: Scroll[];
  hunts: Scroll[];
  story: { champion: string; chapters_done: number; chapters: number; scroll: Scroll | null };
}
export interface ClaimResult {
  ok: boolean; id: string; kind: ScrollKind; reward: { xp: number; coins: number }; lost_page: string | null;
  totals: { total_xp: number; coins: number; level: number };
  new_achievements: { id: string; name: string; description: string }[];
}

/** What a quest's button says: the thing you'll do there. */
export function callLabel(call: Call | undefined): string {
  switch (call?.place) {
    case "arena": return call.topic ? "Hunt it" : "Fight";
    case "chat": return "Ask in Chat";
    case "quiz": return "Take a quiz";
    case "review": return "Review cards";
    case "notes": return "Write notes";
    case "flashcards": return "Flip flashcards";
    case "exam": return "Sit an exam";
    case "bestiary": return "Open the Bestiary";
    default: return "Study today";
  }
}

/** The link behind a quest's button. */
export function callHref(call: Call | undefined): string {
  switch (call?.place) {
    case "arena": return call.topic ? `${ROUTES.heroArena}?topic=${encodeURIComponent(call.topic)}` : ROUTES.heroArena;
    case "chat": case "quiz": case "review": case "notes": case "flashcards": case "exam": return ROUTES.studyTab(call.place);
    case "bestiary": return ROUTES.heroBestiary;
    default: return ROUTES.today;
  }
}

/** A daily quest (GET /hud's shape) as a scroll. */
export function dailyScroll(q: { quest_type: string; description: string; target_count: number; current_count: number; reward_xp: number; reward_coins: number; completed: boolean | number; claimed: boolean | number; place?: string }): Scroll {
  return {
    id: `daily:${q.quest_type}`, kind: "daily", title: q.description, text: "", target: q.target_count || 1,
    progress: Math.min(q.current_count || 0, q.target_count || 1), completed: q.completed === true || q.completed === 1,
    claimed: q.claimed === true || q.claimed === 1, reward: { xp: q.reward_xp, coins: q.reward_coins }, call: { place: q.place ?? "today" },
  };
}

export const fetchBoard = () => api.GET<Board>("/quests");
export const claimScroll = (id: string) => api.POST<ClaimResult>("/quests/claim", { body: { id } });
