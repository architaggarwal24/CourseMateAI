import { describe, expect, it } from "vitest";
import { MODE_META, modeMeta } from "./session-meta";

// Security run 10: a stored session type is looked up by own key only, so "constructor" or "__proto__" shows as Chat
// instead of breaking the history list.
describe("modeMeta", () => {
  it.each(["chat", "quiz", "notes", "flashcards"])("%s", (t) => expect(modeMeta(t)).toBe(MODE_META[t]));
  it.each(["constructor", "__proto__", "toString", "hasOwnProperty", "nope"])("%s falls back to Chat", (t) => {
    expect(modeMeta(t)).toBe(MODE_META.chat);
    expect(typeof modeMeta(t).icon).toBe("function");
  });
});
