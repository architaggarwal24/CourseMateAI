import { afterEach, describe, expect, it } from "vitest";
import { claimStudyStorage, clearStudyStorage } from "./sessions";

// Study sessions live in this browser's localStorage, so they must never outlast the account
// that wrote them on a shared computer.
afterEach(() => { localStorage.clear(); sessionStorage.clear(); });

const seed = () => {
  localStorage.setItem("cmai_metadata", "{}");
  localStorage.setItem("cmai_session_chat-a", "[]");
  localStorage.setItem("cmai_active_chat_doc-a", "chat-a");
  localStorage.setItem("cmai_draft_chat_doc-a", "half a question");
  localStorage.setItem("cmai_arena_session", "{}");
  localStorage.setItem("cmai_world_study", "/study?tab=chat&doc=doc-a&session=chat-a");   // the last page: an id (run 10)
  sessionStorage.setItem("cmai_arena_session", "doc-a");
  sessionStorage.setItem("other_tab_state", "x");
  localStorage.setItem("cmai_appearance", '{"theme":"dark"}');                    // a device setting: stays
  localStorage.setItem("cmai_level_seen", "7");                                    // what the account has seen
  localStorage.setItem("other_app", "x");
};

describe("study storage belongs to one account", () => {
  it("clearStudyStorage removes every study key and keeps device settings", () => {
    seed();
    clearStudyStorage();
    expect(Object.keys(localStorage).sort()).toEqual(["cmai_appearance", "other_app"]);
    expect(Object.keys(sessionStorage)).toEqual(["other_tab_state"]);
  });

  it("a different account signing in on this browser starts empty; the same account keeps its sessions", () => {
    seed();
    claimStudyStorage("1");
    expect(localStorage.getItem("cmai_session_chat-a")).toBe("[]");              // first claim keeps what's there
    claimStudyStorage("1");
    expect(localStorage.getItem("cmai_session_chat-a")).toBe("[]");
    claimStudyStorage("2");
    expect(localStorage.getItem("cmai_session_chat-a")).toBeNull();
    expect(localStorage.getItem("cmai_appearance")).toBe('{"theme":"dark"}');
  });
});
