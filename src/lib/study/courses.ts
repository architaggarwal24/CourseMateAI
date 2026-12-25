// Courses (server/study/courses.ts): several PDFs studied together. A course id works wherever a document id does.
import { api, at } from "@/lib/api/client";
import { idempotencyKey } from "@/lib/api/idempotency";
import type * as Api from "@/lib/api/types";

export type Course = Api.Course;
/** GET /courses/{id}/progress (src/server/study/courses.ts). */
export interface CourseProgress {
  course_id: string;
  mastery: number;
  concepts: { seen: number; strong: number; weak: number; weakest: string[] };
  answers: { total: number; correct: number; accuracy: number | null };
  review: { cards: number; due: number };
  exams: { accuracy: number | null; [key: string]: unknown }[];
  documents: { id: string; filename: string; concepts: number; answered: number; accuracy: number | null }[];
}

/** This many days before a course's exam, Review starts to plan for it (and Today mentions it). */
export const EXAM_WINDOW_DAYS = 14;

/**
 * Whole calendar days from today to the exam, where the student is: 0 today, 1 tomorrow, negative once it has passed.
 * Null with no date (or one that is not a real day).
 */
export function examDays(examDate: string | null | undefined, now = new Date()): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(examDate ?? "");
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const exam = new Date(y, mo - 1, d);
  if (exam.getFullYear() !== y || exam.getMonth() !== mo - 1 || exam.getDate() !== d) return null;      // 30 February
  // both at local midnight; rounding takes care of the hour a clock change adds or removes
  return Math.round((exam.getTime() - new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()) / 86_400_000);
}

/** The student's calendar day `ahead` days from today, as a date field holds it: YYYY-MM-DD. */
export function localDay(ahead = 0, now = new Date()): string {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + ahead);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** "Exam in 12 days", "Exam tomorrow", "Exam today"; nothing once it has passed. */
export function examLabel(days: number | null): string | null {
  if (days === null || days < 0) return null;
  return days === 0 ? "Exam today" : days === 1 ? "Exam tomorrow" : `Exam in ${days} days`;
}

/** The exam date as people write it: "Mon 15 Mar". */
export function examDay(examDate: string): string {
  const [y, m, d] = examDate.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });
}

/** The course whose exam comes next (today counts), for the line on Today. */
export function nearestExam(courses: Pick<Course, "id" | "name" | "exam_date">[], now = new Date()): { id: string; name: string; days: number } | null {
  let best: { id: string; name: string; days: number } | null = null;
  for (const c of courses) {
    const days = examDays(c.exam_date, now);
    if (days !== null && days >= 0 && (!best || days < best.days)) best = { id: c.id, name: c.name, days };
  }
  return best;
}

export async function fetchCourses(): Promise<Course[]> {
  return (await api.GET<{ courses: Course[] }>("/courses")).courses;
}

export async function createCourse(name: string, documentIds: string[], description?: string, examDate?: string | null) {
  const body = { name, document_ids: documentIds, description: description || null, ...(examDate ? { exam_date: examDate } : {}) };
  const once = idempotencyKey("courses", body);
  const course = await api.POST<Course>("/courses", { body, headers: once.headers });
  once.done();
  return course;
}

/** `exam_date`: YYYY-MM-DD, or null to clear it. */
export async function updateCourse(id: string, change: { name?: string; description?: string; document_ids?: string[]; exam_date?: string | null }) {
  return api.PUT<Course>(at`/courses/${id}`, { body: change });
}

export async function deleteCourse(id: string) {
  await api.DELETE(at`/courses/${id}`);
}

export async function fetchCourseProgress(id: string) {
  return api.GET<CourseProgress>(at`/courses/${id}/progress`);
}
