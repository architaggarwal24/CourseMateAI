"use client";

import { useCallback, useState } from "react";
import { Button, toast } from "@/components/ui";
import { useSessionStore } from "@/hooks/useSessions";
import { useCourses } from "@/hooks/useCourses";
import type { Course } from "@/lib/study/courses";
import { restoreItem } from "@/lib/study/trash";

/** How long the Undo stays on screen after a delete (UX details, #5: 5 to 10 seconds). */
export const UNDO_MS = 8000;

/** Undo, in the toast after a delete: the PDF comes straight back from the Trash (with its courses). */
function UndoDelete({ id, name }: { id: string; name: string }) {
  const [done, setDone] = useState(false);
  return (
    <Button size="sm" variant="ghost" disabled={done} onClick={async () => {
      setDone(true);
      try {
        await restoreItem(id);
        useSessionStore.setState({ documentsLoaded: false });
        await useSessionStore.getState().refreshDocument(id).catch(() => null);
        void useCourses.getState().load(true).catch(() => {});
        toast.success(`${name} is back`);
      } catch (e) { toast.apiError(e); setDone(false); }
    }}>Undo</Button>
  );
}

/** Undo, in the toast after a PDF left one course: it goes back into that course. */
function UndoLeave({ courseId, docId, name }: { courseId: string; docId: string; name: string }) {
  const [done, setDone] = useState(false);
  return (
    <Button size="sm" variant="ghost" disabled={done} onClick={async () => {
      setDone(true);
      try {
        const now = useCourses.getState().courses.find((c) => c.id === courseId);
        const ids = (now?.documents ?? []).map((d) => d.id);
        await useCourses.getState().update(courseId, { document_ids: ids.includes(docId) ? ids : [...ids, docId] });
        toast.success(`${name} is back in the course`);
      } catch (e) { toast.apiError(e); setDone(false); }
    }}>Undo</Button>
  );
}

/**
 * Deleting a PDF, with no "are you sure?" (UX details, #5): it is reversible, so it happens at once and the toast
 * offers Undo for a few seconds. A deleted document goes to the Trash for 30 days (Account -> Trash): it leaves its
 * courses, and Restore brings it back with its pages, search index and courses. Saved chats and quizzes stay in
 * History. With `course` (the bin in the course switcher) the PDF comes out of that course only, and goes to the
 * Trash only when no other course has it (Study works inside courses, so it would be left with nowhere to be studied).
 * `onDeleted(id, deleted)`: `deleted` is false when it only left `course`.
 */
export function useDeleteDocument(onDeleted: (id: string, deleted: boolean) => void) {
  const remove = useSessionStore((s) => s.removeDocument);
  const update = useCourses((s) => s.update);
  return useCallback(async (doc: { id: string; filename: string }, course?: Course | null) => {
    const courses = useCourses.getState().courses;
    const elsewhere = course ? courses.filter((c) => c.id !== course.id && c.documents.some((d) => d.id === doc.id)) : [];
    const onlyLeaves = !!course && elsewhere.length > 0;
    try {
      if (onlyLeaves) {
        await update(course!.id, { document_ids: course!.documents.filter((d) => d.id !== doc.id).map((d) => d.id) });
        toast.success(`Removed ${doc.filename} from ${course!.name}. It stays in ${elsewhere.map((c) => c.name).join(", ")}.`,
          { duration: UNDO_MS, action: <UndoLeave courseId={course!.id} docId={doc.id} name={doc.filename} /> });
      } else {
        await remove(doc.id);
        toast.success(`${doc.filename} moved to the Trash`, { duration: UNDO_MS, action: <UndoDelete id={doc.id} name={doc.filename} /> });
      }
      onDeleted(doc.id, !onlyLeaves);
    } catch (e) {
      toast.apiError(e);
    }
  }, [remove, update, onDeleted]);
}
