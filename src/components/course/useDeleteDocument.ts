"use client";

import { useCallback } from "react";
import { toast } from "@/lib/toast";
import { doneWithUndo } from "@/lib/undo";
import { useDocumentStore } from "@/hooks/useDocuments";
import { useCourses } from "@/hooks/useCourses";
import type { Course } from "@/lib/study/courses";

/** Undo of a delete: the PDF comes straight back from the Trash (with its courses). */
async function undoDelete(id: string, name: string) {
  try {
    await useDocumentStore.getState().restore(id);
    toast.success(`${name} is back`);
  } catch (e) { toast.apiError(e, { onRetry: () => { void undoDelete(id, name); } }); }
}

/** Undo of a PDF leaving one course: it goes back into that course. */
async function undoLeave(courseId: string, docId: string, name: string) {
  try {
    const now = useCourses.getState().courses.find((c) => c.id === courseId);
    const ids = (now?.documents ?? []).map((d) => d.id);
    await useCourses.getState().update(courseId, { document_ids: ids.includes(docId) ? ids : [...ids, docId] });
    toast.success(`${name} is back in the course`);
  } catch (e) { toast.apiError(e, { onRetry: () => { void undoLeave(courseId, docId, name); } }); }
}

/**
 * Deleting a PDF, with no "are you sure?": it is reversible, so it happens at once and the toast
 * offers Undo for a few seconds. A deleted document goes to the Trash for 30 days (Account -> Trash): it leaves its
 * courses, and Restore brings it back with its pages, search index and courses. Saved chats and quizzes stay in
 * History. With `course` (the bin in the course switcher) the PDF comes out of that course only, and goes to the
 * Trash only when no other course has it (Study works inside courses, so it would be left with nowhere to be studied).
 * `onDeleted(id, deleted)`: `deleted` is false when it only left `course`.
 */
export function useDeleteDocument(onDeleted: (id: string, deleted: boolean) => void) {
  const remove = useDocumentStore((s) => s.removeDocument);
  const update = useCourses((s) => s.update);
  return useCallback(async (doc: { id: string; filename: string }, course?: Course | null) => {
    const courses = useCourses.getState().courses;
    const elsewhere = course ? courses.filter((c) => c.id !== course.id && c.documents.some((d) => d.id === doc.id)) : [];
    const onlyLeaves = !!course && elsewhere.length > 0;
    try {
      if (onlyLeaves) {
        await update(course!.id, { document_ids: course!.documents.filter((d) => d.id !== doc.id).map((d) => d.id) });
        doneWithUndo(`Removed ${doc.filename} from ${course!.name}. It stays in ${elsewhere.map((c) => c.name).join(", ")}.`,
          () => { void undoLeave(course!.id, doc.id, doc.filename); });
      } else {
        await remove(doc.id);
        doneWithUndo(`${doc.filename} moved to the Trash`, () => { void undoDelete(doc.id, doc.filename); });
      }
      onDeleted(doc.id, !onlyLeaves);
    } catch (e) {
      toast.apiError(e);
    }
  }, [remove, update, onDeleted]);
}
