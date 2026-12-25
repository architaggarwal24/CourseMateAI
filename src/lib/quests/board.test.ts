import { describe, expect, it } from "vitest";
import { callHref, callLabel, dailyScroll } from "./board";

// "Answer the call" opens the exact place a quest is done.
describe("the quest board's links", () => {
  it("each place has its link; a hunt fills its topic in the arena", () => {
    expect(callHref({ place: "arena", topic: "graph algorithms" })).toBe("/arena?topic=graph%20algorithms");
    expect(callHref({ place: "arena" })).toBe("/arena");
    expect(callHref({ place: "review" })).toBe("/study?tab=review");
    expect(callHref({ place: "bestiary" })).toBe("/bestiary");
    expect(callHref(undefined)).toBe("/today");
  });

  it("each button says what you'll do there", () => {
    expect(callLabel({ place: "quiz" })).toBe("Take a quiz");
    expect(callLabel({ place: "review" })).toBe("Review cards");
    expect(callLabel({ place: "arena", topic: "mechanics" })).toBe("Hunt it");
    expect(callLabel({ place: "arena" })).toBe("Fight");
    expect(callLabel(undefined)).toBe("Study today");
  });

  it("a daily quest becomes a scroll", () => {
    expect(dailyScroll({ quest_type: "complete_quizzes", description: "Complete 3 quizzes", target_count: 3, current_count: 5, reward_xp: 60, reward_coins: 30, completed: 1, claimed: 0, place: "quiz" }))
      .toEqual({ id: "daily:complete_quizzes", kind: "daily", title: "Complete 3 quizzes", text: "", target: 3, progress: 3, completed: true, claimed: false,
        reward: { xp: 60, coins: 30 }, call: { place: "quiz" } });
  });
});
