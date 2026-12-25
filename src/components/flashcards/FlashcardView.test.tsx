import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { json } from "@/test/sse";
import { saveSession } from "@/lib/study/sessions";

const toasts = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), info: vi.fn(), apiError: vi.fn() }));
vi.mock("@/hooks/useHUD", () => ({ useHUDStore: (sel: (s: unknown) => unknown) => sel({ refreshIfStale: vi.fn() }) }));
vi.mock("@/lib/toast", async (orig) => ({ ...(await orig<typeof import("@/lib/toast")>()), toast: toasts }));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

import FlashcardView from "@/components/flashcards/FlashcardView";

const DECK = [
  { id: 1, front: "What is ATP?", back: "The cell's energy currency.", topic: "Cells", difficulty: "easy" },
  { id: 2, front: "Where is DNA kept?", back: "In the nucleus.", topic: "Cells", difficulty: "medium" },
  { id: 3, front: "What is osmosis?", back: "Water moving across a membrane.", topic: "Cells", difficulty: "hard" },
];
const SAVED = "deck-1";

const key = (k: string, target: Element | Window = window) => fireEvent.keyDown(target, { key: k });
const card = () => screen.getByRole("button", { name: /^(Question|Answer):/ });
const position = () => screen.getByText(/^Card \d of \d$/).textContent;

beforeEach(() => {
  localStorage.clear();
  Object.values(toasts).forEach((f) => f.mockClear());
  saveSession(SAVED, "flashcards", "cells, 1/3", { cards: DECK, results: {}, currentIndex: 0, topic: "cells" }, { title: "cells" });
  vi.useFakeTimers();
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("FlashcardView: keyboard alone", () => {
  it("Space turns the card over and back; the card says which side is showing", () => {
    render(<FlashcardView restoreSessionId={SAVED} />);
    expect(position()).toBe("Card 1 of 3");
    expect(card().getAttribute("aria-label")).toContain("Question: What is ATP?");
    expect(card().getAttribute("aria-pressed")).toBe("false");

    key(" ");
    expect(card().getAttribute("aria-pressed")).toBe("true");
    expect(card().getAttribute("aria-label")).toContain("Answer: The cell's energy currency.");

    key(" ");
    expect(card().getAttribute("aria-pressed")).toBe("false");
  });

  it("the card is reachable by Tab and Enter turns it over too", () => {
    render(<FlashcardView restoreSessionId={SAVED} />);
    expect(card().getAttribute("tabindex")).toBe("0");
    card().focus();
    key("Enter", card());
    expect(card().getAttribute("aria-pressed")).toBe("true");
  });

  it("the arrow keys move between cards, showing each question side first, and stop at the ends", () => {
    render(<FlashcardView restoreSessionId={SAVED} />);
    key("ArrowLeft");
    expect(position()).toBe("Card 1 of 3");                               // nothing before the first card
    key(" ");                                                             // answer showing...
    key("ArrowRight");
    expect(position()).toBe("Card 2 of 3");
    expect(card().getAttribute("aria-pressed")).toBe("false");            // ...the next card starts on its question
    expect(card().getAttribute("aria-label")).toContain("Where is DNA kept?");
    key("ArrowRight"); key("ArrowRight");
    expect(position()).toBe("Card 3 of 3");                               // nothing after the last
    key("ArrowLeft");
    expect(position()).toBe("Card 2 of 3");
  });

  it("marks a card with the keyboard: Tab to 'Got it' (hidden until the answer shows), activate it, and the deck moves on to the end", async () => {
    render(<FlashcardView restoreSessionId={SAVED} />);
    const gotIt = screen.getByRole("button", { name: "Got it" });
    expect(gotIt.parentElement!.className).toContain("invisible");        // out of sight and out of the Tab order until flipped
    key(" ");
    expect(gotIt.parentElement!.className).not.toContain("invisible");

    gotIt.focus();
    key(" ", gotIt);                                                      // Space on a focused button is the button's, not a flip
    expect(card().getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(gotIt);                                               // what Enter/Space do on a button
    await act(async () => { await vi.advanceTimersByTimeAsync(400); });
    expect(position()).toBe("Card 2 of 3");

    key(" "); fireEvent.click(screen.getByRole("button", { name: "Missed it" }));
    await act(async () => { await vi.advanceTimersByTimeAsync(400); });
    key(" "); fireEvent.click(screen.getByRole("button", { name: "Got it" }));
    await act(async () => { await vi.advanceTimersByTimeAsync(400); });

    expect(screen.getByRole("heading", { name: "Session complete" })).toBeTruthy();
    expect(screen.getByText("67%")).toBeTruthy();                         // 2 of 3
    expect(screen.getByRole("button", { name: "Review 1 missed card" })).toBeTruthy();
  });

  it("leaves the keys alone while a field has the keyboard (the setup form's slider uses the arrows)", () => {
    render(<FlashcardView />);
    const slider = screen.getByRole("slider");
    key("ArrowRight", slider);
    key(" ", slider);
    expect(screen.queryByText(/Card \d of/)).toBeNull();                  // still on the setup screen, nothing happened
  });
});

describe("FlashcardView: what each side shows", () => {
  it("shows difficulty as text, and a card's result as an icon with text, not colour alone", async () => {
    render(<FlashcardView restoreSessionId={SAVED} />);
    expect(screen.getByText("easy")).toBeTruthy();
    key(" "); fireEvent.click(screen.getByRole("button", { name: "Missed it" }));
    await act(async () => { await vi.advanceTimersByTimeAsync(400); });
    key("ArrowLeft");
    expect(screen.getByText("Missed").closest("div")!.querySelector("svg")).toBeTruthy();
    expect(screen.getByText("Missed: 1")).toBeTruthy();
  });
});

describe("FlashcardView: generating a deck", () => {
  it("builds cards from the server's answer and shows the first", async () => {
    vi.stubGlobal("fetch", vi.fn(async (req: Request) => {
      expect(new URL(req.url).pathname.endsWith("/flashcards")).toBe(true);
      expect(await req.json()).toMatchObject({ topic: "cells", num_cards: 10 });
      return json(200, { mode: "flashcards", cards: DECK, sources: [], rewards: null });
    }));
    render(<FlashcardView documentId="d1" />);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "cells" } });
    fireEvent.click(screen.getByRole("button", { name: "Generate 10 cards" }));
    await act(async () => { await vi.advanceTimersByTimeAsync(10); });
    expect(position()).toBe("Card 1 of 3");
  });

  it("says so in a toast and lets the user try again when generation fails", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json(500, { error: { code: "internal", message: "The AI request failed.", action: "retry", details: null } })));
    render(<FlashcardView documentId="d1" />);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "cells" } });
    fireEvent.click(screen.getByRole("button", { name: "Generate 10 cards" }));
    await act(async () => { await vi.advanceTimersByTimeAsync(10); });
    expect(toasts.apiError).toHaveBeenCalledWith(expect.objectContaining({ code: "internal", message: "The AI request failed." }), { onRetry: expect.any(Function) });
    expect((screen.getByRole("button", { name: "Generate 10 cards" }) as HTMLButtonElement).disabled).toBe(false);
  });
});

describe("FlashcardView: the review queue", () => {
  function recorder() {
    const calls: { path: string; body: any }[] = [];
    vi.stubGlobal("fetch", vi.fn(async (req: Request) => {
      const path = new URL(req.url).pathname.replace("/api/v1", "");
      calls.push({ path, body: await req.json().catch(() => null) });
      if (path === "/review/cards") {
        return json(200, { ok: true, added: 3, existing: 0, skipped: 0, stats: { due: 0, learning: 0, review: 0, new: 0, new_waiting: 0,
          new_left_today: 20, reviewed_today: 0, total: 3, by_source: {}, next_due_at: null, locked: false } });
      }
      if (path === "/study/review-deck") return json(200, { cards: [] });
      return json(200, { ok: true, concept: "Cells", mastery: {} });
    }));
    return calls;
  }

  it("grading a card sends the card itself, so it joins the review queue", async () => {
    const calls = recorder();
    render(<FlashcardView documentId="d1" restoreSessionId={SAVED} />);
    key(" "); fireEvent.click(screen.getByRole("button", { name: "Missed it" }));
    await act(async () => { await vi.advanceTimersByTimeAsync(10); });
    const review = calls.find((c) => c.path === "/study/flashcards/review")!;
    expect(review.body).toMatchObject({ session_id: "d1", concept: "Cells", correct: false, front: "What is ATP?", back: "The cell's energy currency." });
  });

  it("'Add deck to review' puts every card of the deck in the queue", async () => {
    const calls = recorder();
    render(<FlashcardView documentId="d1" restoreSessionId={SAVED} />);
    fireEvent.click(screen.getByRole("button", { name: "Add deck to review" }));
    await act(async () => { await vi.advanceTimersByTimeAsync(10); });
    const add = calls.find((c) => c.path === "/review/cards")!;
    expect(add.body.session_id).toBe("d1");
    expect(add.body.cards.map((c: any) => c.front)).toEqual(DECK.map((c) => c.front));
    expect(toasts.success).toHaveBeenCalledWith("3 cards added to your review queue");
    expect((screen.getByRole("button", { name: "Add deck to review" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("the next deck can join it too", async () => {
    recorder();
    saveSession("deck-2", "flashcards", "tissues, 1/3", { cards: DECK, results: {}, currentIndex: 0, topic: "tissues" }, { title: "tissues" });
    render(<FlashcardView documentId="d1" restoreSessionId={SAVED} />);
    fireEvent.click(screen.getByRole("button", { name: "Add deck to review" }));
    await act(async () => { await vi.advanceTimersByTimeAsync(10); });
    fireEvent.click(screen.getByRole("button", { name: "New topic" }));
    fireEvent.click(screen.getByRole("button", { name: "Flashcard history" }));
    fireEvent.click(screen.getByText("tissues"));
    expect((screen.getByRole("button", { name: "Add deck to review" }) as HTMLButtonElement).disabled).toBe(false);
  });
});

describe("FlashcardView: the missed cards again", () => {
  const mark = async (name: string) => {
    key(" "); fireEvent.click(screen.getByRole("button", { name }));
    await act(async () => { await vi.advanceTimersByTimeAsync(400); });
  };
  it("goes through only those, and the deck stays whole", async () => {
    render(<FlashcardView restoreSessionId={SAVED} />);
    await mark("Missed it"); await mark("Got it"); await mark("Missed it");
    fireEvent.click(screen.getByRole("button", { name: "Review 2 missed cards" }));
    expect(position()).toBe("Card 1 of 2");
    expect(JSON.parse(localStorage.getItem(`cmai_session_${SAVED}`)!).cards).toHaveLength(3);
    await mark("Got it"); await mark("Got it");
    fireEvent.click(screen.getByRole("button", { name: "Restart all" }));
    expect(position()).toBe("Card 1 of 3");
  });
});

describe("FlashcardView: opened on what you missed", () => {
  it("lays the missed questions out at once", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json(200, { cards: [{ front: "What is a ribosome?", back: "A protein maker.", concept: "Cells" }] })));
    render(<FlashcardView documentId="d1" startMissed />);
    await act(async () => { await vi.advanceTimersByTimeAsync(10); });
    expect(card().getAttribute("aria-label")).toContain("What is a ribosome?");
  });
});

describe("FlashcardView: what a deck pays", () => {
  it("survives leaving half-way: it is paid out when the deck is finished later, once", async () => {
    saveSession(SAVED, "flashcards", "cells, 1/3", { cards: DECK, results: {}, currentIndex: 0, topic: "cells", rewards: { xp_gained: 20, coins_gained: 4 } }, { title: "cells" });
    render(<FlashcardView restoreSessionId={SAVED} />);
    key("ArrowRight"); key("ArrowRight");
    cleanup();
    render(<FlashcardView restoreSessionId={SAVED} />);
    expect(position()).toBe("Card 3 of 3");
    key(" "); fireEvent.click(screen.getByRole("button", { name: "Got it" }));
    await act(async () => { await vi.advanceTimersByTimeAsync(400); });
    expect(toasts.success).toHaveBeenCalledTimes(1);
    expect(JSON.parse(localStorage.getItem(`cmai_session_${SAVED}`)!).rewards).toBeNull();
  });
});
