"use client";

import { create } from "zustand";
import { sharedRequest } from "@/lib/api/shared";
import { createCourse, deleteCourse, fetchCourses, updateCourse, type Course } from "@/lib/study/courses";

/**
 * The signed-in user's courses, for the document switcher and the workspace (a course id stands in for a document
 * id).
 */
interface CoursesState {
  courses: Course[];
  loaded: boolean;
  /** Why the first load failed; null once the courses are in. (Then the list is unknown, not empty.) */
  error: unknown;
  load: (force?: boolean) => Promise<void>;
  create: (name: string, documentIds: string[], description?: string, examDate?: string | null) => Promise<Course>;
  update: (id: string, change: { name?: string; description?: string; document_ids?: string[]; exam_date?: string | null }) => Promise<Course>;
  remove: (id: string) => Promise<void>;
}

const request = sharedRequest();

export const useCourses = create<CoursesState>()((set, get) => ({
  courses: [],
  loaded: false,
  error: null,
  load: (force = false) => {
    if (get().loaded && !force) return Promise.resolve();
    return request.ask(async () => {
      try {
        set({ courses: await fetchCourses(), loaded: true, error: null });
      } catch (e) {
        if (!get().loaded) set({ error: e });               // (a list already on screen stays)
      }
    }, { fresh: force });
  },
  create: async (name, documentIds, description, examDate) => {
    const c = await createCourse(name, documentIds, description, examDate);
    set((s) => ({ courses: [c, ...s.courses.filter((x) => x.id !== c.id)] }));
    return c;
  },
  update: async (id, change) => {
    const c = await updateCourse(id, change);
    set((s) => ({ courses: s.courses.map((x) => (x.id === id ? c : x)) }));
    return c;
  },
  remove: async (id) => {
    await deleteCourse(id);
    set((s) => ({ courses: s.courses.filter((x) => x.id !== id) }));
  },
}));

export function courseById(courses: Course[], id: string | undefined | null): Course | undefined {
  return id ? courses.find((c) => c.id === id) : undefined;
}
