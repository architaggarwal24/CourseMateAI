import { describe, expect, it } from "vitest";
import { greeting, reviewProgress, todaySummary } from "./today";

const at = (h: number) => new Date(2026, 10, 6, h, 15);

describe("Today", () => {
  it("greets by the time of day", () => {
    expect(greeting(at(7))).toBe("Good morning");
    expect(greeting(at(13))).toBe("Good afternoon");
    expect(greeting(at(19))).toBe("Good evening");
    expect(greeting(at(2))).toBe("Good evening");
  });

  it("the review: what's due, how much of today is done, about how long the rest takes", () => {
    expect(reviewProgress({ due: 7, reviewed_today: 5, locked: false } as never)).toEqual({ locked: false, due: 7, done: 5, total: 12, pct: 42, minutes: 2 });
    expect(reviewProgress({ due: 0, reviewed_today: 0, locked: false } as never)).toMatchObject({ due: 0, total: 0, pct: 100, minutes: 0 });
    expect(reviewProgress({ due: 4, reviewed_today: 0, locked: true } as never).locked).toBe(true);
    expect(reviewProgress(null)).toMatchObject({ locked: false, due: 0, total: 0 });
  });

  it("sums up what's left today in words (one line, so it is quick to read)", () => {
    expect(todaySummary({ due: 3, questsLeft: 2 })).toBe("Two things left today: your review and 2 quests.");
    expect(todaySummary({ due: 3, questsLeft: 0 })).toBe("One thing left today: your review.");
    expect(todaySummary({ due: 0, questsLeft: 1 })).toBe("One thing left today: 1 quest.");
    expect(todaySummary({ due: 0, questsLeft: 0 })).toBe("You're all caught up today.");
  });

  it("and names an exam that is two weeks away or less", () => {
    expect(todaySummary({ due: 3, questsLeft: 0, exam: { name: "Biology", days: 6 } })).toBe("One thing left today: your review. Biology exam in 6 days.");
    expect(todaySummary({ due: 0, questsLeft: 0, exam: { name: "Biology", days: 1 } })).toBe("You're all caught up today. Biology exam tomorrow.");
    expect(todaySummary({ due: 0, questsLeft: 0, exam: { name: "Biology", days: 0 } })).toBe("You're all caught up today. Biology exam today.");
    expect(todaySummary({ due: 0, questsLeft: 0, exam: { name: "Biology", days: 15 } })).toBe("You're all caught up today.");
    expect(todaySummary({ due: 0, questsLeft: 0, exam: null })).toBe("You're all caught up today.");
  });
});
