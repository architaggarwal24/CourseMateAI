import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";

const nav = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => nav, usePathname: () => "/today" }));
const auth = vi.hoisted(() => ({ user: { user_id: 1, full_name: "Archit Aggarwal", username: "archit" } as Record<string, unknown> | null, loading: false }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => auth }));

import TodayView from "./TodayView";
import { useReview } from "@/hooks/useReview";
import { useHUDStore } from "@/hooks/useHUD";
import { useDocumentStore } from "@/hooks/useDocuments";
import { useCourses } from "@/hooks/useCourses";
import { saveMetadata } from "@/lib/study/sessions";
import { resetFileDropForTests } from "@/hooks/useFileDrop";

const doc = (id: string, filename: string, last: string) => ({ id, filename, status: "ready", chunks: 10, kind: "document", last_used_at: last }) as never;

beforeEach(() => {
  localStorage.clear();
  auth.user = { user_id: 1, full_name: "Archit Aggarwal", username: "archit" };
  useReview.setState({ stats: { due: 7, reviewed_today: 5, locked: false } as never });
  useHUDStore.setState({ guestMode: false, level: 7, coins: 1240, xpInto: 150, xpToNext: 400, streakDays: 6, streakFreezes: 1,
    quests: [{ quest_type: "chat", title: "Ask 10 questions", current_count: 10, target_count: 10, completed: true },
      { quest_type: "quiz", title: "Complete 3 quizzes", current_count: 1, target_count: 3, completed: false }], refresh: vi.fn() } as never);
  useDocumentStore.setState({ documentsOwner: "1", documentsLoaded: true, loadDocuments: vi.fn(async () => {}),
    documents: { d1: doc("d1", "Mitosis.pdf", "2026-11-05T10:00:00Z"), d2: doc("d2", "Enzymes.pdf", "2026-11-04T10:00:00Z") } } as never);
  useCourses.setState({ loaded: true, load: vi.fn(async () => {}), courses: [
    { id: "c1", name: "Biology", description: null, ready: 2, created_at: "", updated_at: "", documents: [{ id: "d1", filename: "Mitosis.pdf", status: "ready" }, { id: "d2", filename: "Enzymes.pdf", status: "ready" }] },
    { id: "c2", name: "Chemistry", description: null, ready: 0, created_at: "", updated_at: "", documents: [] },
  ] } as never);
  saveMetadata({ q1: { type: "quiz", preview: "cells, 3/5 answered", updated: "2026-11-05T09:00:00Z", title: "Mitosis.pdf" } as never });
});
afterEach(() => { cleanup(); resetFileDropForTests(); nav.push.mockClear(); });

describe("Today", () => {
  it("greets you by first name and says in one line what is left", () => {
    render(<TodayView />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toMatch(/^Good (morning|afternoon|evening), Archit$/);
    expect(screen.getByText("Two things left today: your review and 1 quest.")).toBeTruthy();
  });

  it("courses that couldn't be loaded say so and offer Retry, never 'make a course'", () => {
    const load = vi.fn(async () => {});
    useCourses.setState({ courses: [], loaded: false, error: new TypeError("offline"), load });
    render(<TodayView />);
    const tile = screen.getByRole("region", { name: "Your courses" });
    expect(within(tile).queryByText(/Make a course|Loading your courses/)).toBeNull();
    load.mockClear();
    within(tile).getByRole("button", { name: "Retry" }).click();
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("puts the review first, the one filled card: what's due, how far through today, and the way in", () => {
    render(<TodayView />);
    const review = screen.getByRole("region", { name: "Review" });
    expect(review.getAttribute("data-emphasis")).toBe("true");
    expect(review.textContent).toContain("7");
    expect(review.textContent).toContain("5 of 12 done today");
    expect(within(review).getByRole("progressbar").getAttribute("aria-valuenow")).toBe("42");
    expect(within(review).getByRole("link", { name: "Start review" }).getAttribute("href")).toBe("/study?tab=review");
  });

  it("says when the review is done, and offers the plan when the plan has none", () => {
    useReview.setState({ stats: { due: 0, reviewed_today: 12, locked: false } as never });
    const { unmount } = render(<TodayView />);
    expect(within(screen.getByRole("region", { name: "Review" })).getByText("All caught up")).toBeTruthy();
    unmount();
    useReview.setState({ stats: { due: 3, reviewed_today: 0, locked: true } as never });
    render(<TodayView />);
    expect(within(screen.getByRole("region", { name: "Review" })).getByRole("link", { name: /See plans/ })).toBeTruthy();
  });

  it("continues where you left off, from your last session in this browser", () => {
    render(<TodayView />);
    const card = screen.getByRole("region", { name: "Continue" });
    expect(card.textContent).toContain("Quiz");
    expect(card.textContent).toContain("cells, 3/5 answered");
    expect(within(card).getByRole("link", { name: /Continue/ }).getAttribute("href")).toBe("/study?tab=quiz&session=q1");
  });

  it("with no saved session, it opens your latest course instead", () => {
    localStorage.clear();
    render(<TodayView />);
    expect(within(screen.getByRole("region", { name: "Continue" })).getByRole("link").getAttribute("href")).toBe("/study?tab=overview&doc=c1");
  });

  it("with no course yet, both Continue and Add point to making one", () => {
    localStorage.clear();
    useCourses.setState({ courses: [] } as never);
    render(<TodayView />);
    expect(within(screen.getByRole("region", { name: "Continue" })).getByRole("link", { name: /Create a course/ }).getAttribute("href")).toBe("/study");
    expect(within(screen.getByRole("region", { name: "Add" })).getByRole("link", { name: /Create a course/ })).toBeTruthy();
  });

  it("shows the streak, the quests, your level and coins, and your courses", () => {
    render(<TodayView />);
    expect(screen.getByRole("region", { name: "Streak" }).textContent).toContain("6-day streak");
    // the week at a glance, one mark per streak day (up to seven)
    expect(screen.getByRole("region", { name: "Streak" }).querySelectorAll(".today-week > [data-on]")).toHaveLength(6);
    const quests = screen.getByRole("region", { name: "Daily quests" });
    expect(quests.textContent).toContain("1 of 2 done");
    expect(within(quests).getByRole("link").getAttribute("href")).toBe("/quests");
    const hero = screen.getByRole("region", { name: "Hero" });
    expect(hero.textContent).toContain("Lv 7");
    expect(hero.textContent).toContain("1,240");
    const list = within(screen.getByRole("region", { name: "Your courses" })).getAllByRole("link");
    expect(list.map((a) => a.textContent)).toEqual([expect.stringContaining("Biology2 PDFs"), expect.stringContaining("Chemistry0 PDFs"), "All courses"]);
    expect(list[2].getAttribute("href")).toBe("/study");
    expect(list[0].getAttribute("href")).toBe("/study?tab=overview&doc=c1");
    expect(screen.getByRole("button", { name: "Add files to Biology" })).toBeTruthy();
  });

  it("a PDF dropped or pasted anywhere on Today goes into the latest course, like the button", async () => {
    const uploaded: { name: string; course?: string }[] = [];
    useDocumentStore.setState({ uploadDocument: vi.fn(async (_id: string | undefined, file: File, courseId?: string) => {
      uploaded.push({ name: file.name, course: courseId });
      return doc("d9", file.name, "2026-11-06T10:00:00Z");
    }) } as never);
    render(<TodayView />);
    expect(screen.getByText("PDF, Word, PowerPoint, Excel, text or photos. Or drop files anywhere on this page, or paste one with Ctrl+V.")).toBeTruthy();
    const drop = new Event("drop", { bubbles: true, cancelable: true });
    Object.defineProperty(drop, "dataTransfer", { value: { types: ["Files"], files: [new File(["%PDF"], "cells.pdf", { type: "application/pdf" })] } });
    window.dispatchEvent(drop);
    await waitFor(() => expect(nav.push).toHaveBeenCalledWith("/study?tab=chat&doc=d9"));
    expect(uploaded).toEqual([{ name: "cells.pdf", course: "c1" }]);
  });
});
