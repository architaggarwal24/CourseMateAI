import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { json } from "@/test/sse";

const toasts = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), info: vi.fn(), apiError: vi.fn(), dismiss: vi.fn() }));
vi.mock("@/lib/toast", async (orig) => ({ ...(await orig<typeof import("@/lib/toast")>()), toast: toasts }));
vi.mock("@/hooks/useHUD", () => ({ useHUDStore: (sel: (s: unknown) => unknown) => sel({ refreshIfStale: vi.fn() }) }));

import ExamView from "./ExamView";

const QS = [0, 1, 2].map((i) => ({ index: i, question: `Exam question ${i + 1}?`, options: [`A${i}`, `B${i}`, `C${i}`, `D${i}`], answer: null, flagged: false }));
const exam = (over: Record<string, unknown> = {}) => ({
  id: "e1", status: "active", session_id: "d1", doc_name: "biology.pdf", length: 3, difficulty: "hard", topics: [],
  time_limit_s: 270, started_at: "2026-11-04T09:00:00+00:00", deadline: "2026-11-04T09:04:30+00:00", seconds_left: 270,
  answered: 0, total: 3, questions: QS.map((q) => ({ ...q })), ...over,
});
const graded = () => exam({
  status: "graded", seconds_left: 0, answered: 1,
  questions: QS.map((q, i) => ({ ...q, answer: i === 0 ? "B0" : null, correct_answer: `A${i}`, explanation: `Because ${i}.`,
                                  concept: i === 2 ? "Osmosis" : "ATP", difficulty: "hard", correct: false })),
  result: { score: 0, total: 3, accuracy: 0, time_used_s: 95, submitted_at: "2026-11-04T09:01:35+00:00", auto_submitted: false,
            concepts: [{ concept: "ATP", correct: 0, total: 2, accuracy: 0 }, { concept: "Osmosis", correct: 0, total: 1, accuracy: 0 }],
            difficulties: [{ difficulty: "hard", correct: 0, total: 3, accuracy: 0 }], unanswered: 2, weak_concepts: ["ATP", "Osmosis"] },
  rewards: { ok: true, xp_gained: 150, coins_gained: 40 },
});

function server(opts: { active?: unknown; locked?: boolean; /** How long each answer takes to save. */ saveMs?: number[] } = {}) {
  const log = { creates: [] as any[], answers: [] as any[], submits: 0, submittedAfter: 0 };
  vi.stubGlobal("fetch", vi.fn(async (req: Request) => {
    const url = new URL(req.url);
    const path = url.pathname.replace("/api/v1", "");
    const method = req.method;
    if (opts.locked) {
      return json(403, { error: { code: "feature_locked", message: "Exam mode comes with the Sage plan.", action: null,
                                  details: { feature: "exam_mode", tier: "scholar", required_tier: "sage", required_tier_name: "Sage" } } });
    }
    if (path === "/exams/active") return json(200, { exam: opts.active ?? null });
    if (path === "/exams/options") return json(200, { lengths: [10, 20, 30], difficulties: ["easy", "medium", "hard", "mixed"],
      seconds_per_question: { easy: 60, medium: 75, hard: 90, mixed: 75 }, suggested_topics: ["Osmosis", "ATP"], max_topics: 5 });
    if (path === "/exams" && method === "GET") return json(200, { exams: [] });
    if (path === "/exams" && method === "POST") { log.creates.push(await req.json()); return json(200, exam()); }
    if (path === "/exams/e1/answers") {
      const b = await req.json(), wait = opts.saveMs?.shift();
      if (wait) await new Promise((r) => setTimeout(r, wait));
      log.answers.push(b);
      return json(200, { ok: true, index: b.index, answer: b.clear ? null : b.answer ?? null, flagged: !!b.flagged, answered: 1, seconds_left: 200 });
    }
    if (path === "/exams/e1/submit") { log.submits += 1; log.submittedAfter = log.answers.length; return json(200, graded()); }
    if (path.startsWith("/review/")) return json(200, {});
    return json(404, { error: { code: "not_found", message: "nope", action: null, details: null } });
  }));
  return log;
}
const press = (key: string) => fireEvent.keyDown(window, { key });

beforeEach(() => Object.values(toasts).forEach((f) => f.mockClear()));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.useRealTimers(); });

describe("ExamView: setting up", () => {
  it("picks length, difficulty and topics (suggested or typed), shows the clock it will get, and starts", async () => {
    const log = server();
    render(<ExamView documentId="d1" />);
    await screen.findByRole("heading", { name: "Mock exam" });
    fireEvent.click(screen.getByRole("button", { name: "10 questions" }));
    fireEvent.click(screen.getByRole("button", { name: "Hard" }));
    expect(screen.getByText(/15:00/)).toBeTruthy();                              // 10 x 90 s
    fireEvent.click(screen.getByRole("button", { name: /Osmosis/ }));
    fireEvent.change(screen.getByLabelText("Add a topic"), { target: { value: "Krebs cycle" } });
    fireEvent.click(screen.getByRole("button", { name: /^Add$/ }));
    expect(within(screen.getByRole("list", { name: "Chosen topics" })).getAllByRole("button").map((b) => b.textContent))
      .toEqual(["Osmosis", "Krebs cycle"]);
    fireEvent.click(screen.getByRole("button", { name: "Start exam" }));
    await screen.findByRole("heading", { name: "Exam question 1?" });
    expect(log.creates).toEqual([{ session_id: "d1", length: 10, difficulty: "hard", topics: ["Osmosis", "Krebs cycle"] }]);
  });

  it("an exam already running elsewhere that can't be opened leaves the setup, not 'Writing your exam…'", async () => {
    server();
    const real = globalThis.fetch as unknown as (req: Request) => Promise<Response>;
    vi.stubGlobal("fetch", vi.fn(async (req: Request) => {
      const path = new URL(req.url).pathname;
      if (path.endsWith("/exams") && req.method === "POST") return json(409, { error: { code: "exam_in_progress", message: "Finish it first.", action: null, details: { exam_id: "e9" } } });
      if (path.endsWith("/exams/e9")) return json(500, { error: { code: "internal", message: "Something went wrong.", action: "retry", details: null } });
      return real(req);
    }));
    render(<ExamView documentId="d1" />);
    fireEvent.click(await screen.findByRole("button", { name: "Start exam" }));
    expect(await screen.findByRole("heading", { name: "Mock exam" })).toBeTruthy();
    expect(screen.queryByText("Writing your exam…")).toBeNull();
    expect(toasts.apiError).toHaveBeenCalledTimes(1);
  });

  it("a setup that didn't load says so, and tries again", async () => {
    server();
    const real = globalThis.fetch as unknown as (req: Request) => Promise<Response>;
    let down = true;
    vi.stubGlobal("fetch", vi.fn(async (req: Request) => (down && req.url.includes("/exams/options") ? json(500, { error: { code: "internal", message: "Something went wrong.", action: "retry", details: null } }) : real(req))));
    render(<ExamView documentId="d1" />);
    const retry = await screen.findByRole("button", { name: "Retry" });
    down = false;
    fireEvent.click(retry);
    expect(await screen.findByRole("heading", { name: "Mock exam" })).toBeTruthy();
  });

  it("a plan without exam mode gets the calm upgrade card", async () => {
    server({ locked: true });
    render(<ExamView documentId="d1" />);
    expect(await screen.findByRole("heading", { name: "Exam mode comes with Sage" })).toBeTruthy();
  });
});

describe("ExamView: taking it", () => {
  it("resumes the exam in progress; keys answer, clear, flag and move; answers are saved, no feedback", async () => {
    const log = server({ active: exam() });
    render(<ExamView documentId="d1" />);
    await screen.findByRole("heading", { name: "Exam question 1?" });
    expect(screen.getByRole("timer").textContent).toContain("4:30");
    press("2");
    await waitFor(() => expect(log.answers).toEqual([{ index: 0, answer: "B0" }]));
    expect(screen.getByRole("radio", { name: /B0/ }).getAttribute("aria-checked")).toBe("true");
    expect(screen.queryByText(/correct/i)).toBeNull();                          // no hints, no verdict
    press("2");                                                                  // the same answer again clears it
    await waitFor(() => expect(log.answers[1]).toEqual({ index: 0, clear: true }));
    press("1");
    press("f");
    await waitFor(() => expect(log.answers.at(-1)).toEqual({ index: 0, flagged: true }));
    const grid = screen.getByRole("navigation", { name: "Questions" });
    expect(within(grid).getByRole("button", { name: "Question 1, answered, flagged" })).toBeTruthy();
    press("ArrowRight");
    expect(await screen.findByRole("heading", { name: "Exam question 2?" })).toBeTruthy();
    fireEvent.click(within(grid).getByRole("button", { name: "Question 3, not answered" }));
    expect(await screen.findByRole("heading", { name: "Exam question 3?" })).toBeTruthy();
  });

  it("submitting asks first (saying what is unanswered), then shows the graded results and the report", async () => {
    const log = server({ active: exam() });
    render(<ExamView documentId="d1" />);
    await screen.findByRole("heading", { name: "Exam question 1?" });
    fireEvent.click(screen.getByRole("button", { name: /^Submit$/ }));
    const dialog = await screen.findByRole("dialog", { name: "Submit your exam?" });
    expect(within(dialog).getByText(/3 of 3 questions have no answer yet/)).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Submit exam" }));
    expect(await screen.findByRole("heading", { name: "Exam results" })).toBeTruthy();
    expect(log.submits).toBe(1);
    expect(screen.getByText("Score").closest("div")!.textContent).toContain("0 / 3");
    expect(screen.getByRole("rowheader", { name: "ATP" })).toBeTruthy();
    expect(screen.getByText(/3 missed questions are now in your review queue/)).toBeTruthy();
    const print = vi.spyOn(window, "print").mockImplementation(() => {});
    fireEvent.click(screen.getByRole("button", { name: /Save as PDF/ }));      // the browser's print: Save as PDF
    expect(print).toHaveBeenCalledTimes(1);
    expect(document.querySelector(".exam-results")!.getAttribute("data-print")).toBe("report");
    expect(screen.getByRole("link", { name: "Review them" }).getAttribute("href")).toBe("/study?tab=review&doc=d1");
    expect(screen.getByText("Because 0.")).toBeTruthy();
    expect(toasts.success).toHaveBeenCalledWith("Exam handed in", { description: "+150 XP, +40 coins" });
  });

  it("answers reach the server in the order they were picked, and the exam is handed in after the last of them", async () => {
    const log = server({ active: exam(), saveMs: [60, 20, 40] });
    render(<ExamView documentId="d1" />);
    await screen.findByRole("heading", { name: "Exam question 1?" });
    press("1"); press("2"); press("3");
    fireEvent.click(screen.getByRole("button", { name: /^Submit$/ }));
    fireEvent.click(within(await screen.findByRole("dialog", { name: "Submit your exam?" })).getByRole("button", { name: "Submit exam" }));
    await screen.findByRole("heading", { name: "Exam results" });
    expect(log.answers.map((a) => a.answer)).toEqual(["A0", "B0", "C0"]);
    expect(log.submittedAfter).toBe(3);
  });

  it("when the clock runs out the exam is handed in", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const log = server({ active: exam({ seconds_left: 2 }) });
    render(<ExamView documentId="d1" />);
    await screen.findByRole("heading", { name: "Exam question 1?" });
    await act(async () => { await vi.advanceTimersByTimeAsync(2600); });
    await screen.findByRole("heading", { name: "Exam results" });
    expect(log.submits).toBe(1);
    expect(toasts.info).toHaveBeenCalledWith("Time's up. Your exam was handed in.");
  });
});
