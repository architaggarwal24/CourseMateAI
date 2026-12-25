// Exam mode (server/study/exams.ts): a timed mock test from a document, graded on the server.
import { api, at } from "@/lib/api/client";
import { idempotencyKey } from "@/lib/api/idempotency";
import type * as Api from "@/lib/api/types";

export type Exam = Api.Exam;
export type ExamQuestion = Api.ExamQuestion;
export type ExamOptions = Api.ExamOptionsResponse;
export type ExamDifficulty = "easy" | "medium" | "hard" | "mixed";
export type ExamSummary = {
  id: string; status: string; doc_name: string; session_id: string; length: number; difficulty: string;
  started_at: string; submitted_at: string | null; score: number | null; total: number; accuracy: number | null;
};

export const DIFFICULTY_LABEL: Record<ExamDifficulty, string> = { easy: "Easy", medium: "Medium", hard: "Hard", mixed: "Mixed" };

export async function fetchExamOptions(sessionId: string) {
  return api.GET<ExamOptions>("/exams/options", { query: { session_id: sessionId } });
}

export async function startExam(sessionId: string, length: number, difficulty: ExamDifficulty, topics: string[]) {
  const body = { session_id: sessionId, length: length as 10 | 20 | 30, difficulty, topics };
  const once = idempotencyKey("exams", body);
  const exam = await api.POST<Exam>("/exams", { body, headers: once.headers });
  once.done();
  return exam;
}

export async function fetchActiveExam(): Promise<Exam | null> {
  return (await api.GET<{ exam: Exam | null }>("/exams/active")).exam ?? null;
}

export async function fetchExam(id: string) {
  return api.GET<Exam>(at`/exams/${id}`);
}

export async function fetchExamHistory(): Promise<ExamSummary[]> {
  return (await api.GET<{ exams: ExamSummary[] }>("/exams", { query: { limit: 10 } })).exams;
}

export async function saveExamAnswer(id: string, index: number, change: { answer?: string; clear?: boolean; flagged?: boolean }) {
  return api.POST<Api.ExamAnswerResponse>(at`/exams/${id}/answers`, { body: { index, ...change } });
}

export async function submitExam(id: string) {
  return api.POST<Exam>(at`/exams/${id}/submit`);
}

/** m:ss (or h:mm:ss) for the exam clock. */
export function clock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}` : `${m}:${String(r).padStart(2, "0")}`;
}
