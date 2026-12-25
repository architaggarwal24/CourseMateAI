"use client";

import { useEffect, useState } from "react";
import { ArrowDown, ArrowUp, Trash2, Upload } from "@/components/ui/icons";
import { Button, Checkbox, Input, Modal, Textarea } from "@/components/ui";
import { toast } from "@/lib/toast";
import { useCourses } from "@/hooks/useCourses";
import { useDocumentUpload } from "@/hooks/useDocumentUpload";
import { useFileDrop } from "@/hooks/useFileDrop";
import { featureEnabled, useReview } from "@/hooks/useReview";
import DropOverlay from "@/components/ui/DropOverlay";
import { DOCUMENT_ACCEPT, DOCUMENT_KINDS } from "@/lib/study/formats";
import type { DocumentInfo } from "@/lib/study/documents";
import { localDay, type Course } from "@/lib/study/courses";
import { COURSE_DESCRIPTION_CHARS, COURSE_NAME_CHARS } from "@/lib/study/limits";

/**
 * Create or edit a course: its name, a line about it, its exam date, and which documents it holds, in order (the order the
 * overview lists them). Deleting a course keeps its documents. New files (PDF, Word, PowerPoint, Excel, text) can be added right here: Add files, a drop
 * anywhere while the dialog is open, or a paste (Ctrl+V outside the text boxes). They are ticked in at once.
 */
export default function CourseEditor({ open, onClose, course, documents, onSaved, onDeleted }: {
  open: boolean; onClose: () => void; course?: Course | null; documents: DocumentInfo[];
  onSaved?: (c: Course) => void; onDeleted?: () => void;
}) {
  const create = useCourses((s) => s.create);
  const update = useCourses((s) => s.update);
  const remove = useCourses((s) => s.remove);
  const hasReview = useReview((s) => featureEnabled(s.entitlements, "review_queue"));
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [examDate, setExamDate] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // PDFs added in this dialog: they join the list (and are ticked) before the library list catches up
  const [added, setAdded] = useState<DocumentInfo[]>([]);
  const upload = useDocumentUpload(undefined, course?.id, { multiple: true });
  const addFiles = async (files: File[]) => {
    const docs = await upload.uploadMany(files);
    if (!docs.length) return;
    setAdded((a) => [...a, ...docs.filter((d) => !a.some((x) => x.id === d.id))]);
    setPicked((p) => [...p, ...docs.map((d) => d.id).filter((id) => !p.includes(id))]);
  };
  const { dragging } = useFileDrop((files) => void addFiles(files), { enabled: open && !confirmDelete, priority: 2 });

  useEffect(() => {
    if (!open) return;
    setName(course?.name ?? "");
    setDescription(course?.description ?? "");
    setExamDate(course?.exam_date ?? "");
    setPicked(course?.documents.map((d) => d.id) ?? []);
    setError(null);
    setConfirmDelete(false);
    setAdded([]);
  }, [open, course]);

  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const move = (id: string, by: number) => setPicked((p) => {
    const i = p.indexOf(id), j = i + by;
    if (i < 0 || j < 0 || j >= p.length) return p;
    const next = [...p];
    [next[i], next[j]] = [next[j], next[i]];
    return next;
  });

  const save = async () => {
    if (!name.trim()) { setError("Give the course a name."); return; }
    setSaving(true);
    try {
      const c = course
        ? await update(course.id, { name, description, document_ids: picked, exam_date: examDate || null })
        : await create(name, picked, description, examDate || null);
      toast.success(course ? "Course saved" : `Course "${c.name}" created`);
      onSaved?.(c);
      onClose();
    } catch (e) {
      toast.apiError(e);
    } finally {
      setSaving(false);
    }
  };

  const destroy = async () => {
    if (!course) return;
    setSaving(true);
    try {
      await remove(course.id);
      toast.success(`${course.name} moved to the Trash`, { description: "Its PDFs are still in your library. Restore it from Account → Trash for 30 days." });
      onDeleted?.();
      onClose();
    } catch (e) {
      toast.apiError(e);
    } finally {
      setSaving(false);
    }
  };

  const all = [...documents, ...added.filter((a) => !documents.some((d) => d.id === a.id))];
  const byId = new Map(all.map((d) => [d.id, d]));
  const inCourse = picked.map((id) => byId.get(id)).filter(Boolean) as DocumentInfo[];
  return (
    <>
    <DropOverlay show={dragging} title={course ? `Drop files into ${course.name}` : "Drop files for this course"} hint={`${DOCUMENT_KINDS}. Release to upload`} />
    <Modal open={open} onClose={onClose} title={course ? "Edit course" : "New course"} size="wide"
           actions={confirmDelete ? (
             <>
               <Button onClick={() => setConfirmDelete(false)}>Keep it</Button>
               <Button variant="danger" loading={saving} onClick={() => void destroy()}>Delete course</Button>
             </>
           ) : (
             <>
               {course && <Button variant="ghost" className="mr-auto" onClick={() => setConfirmDelete(true)}><Trash2 size={15} aria-hidden="true" />Delete</Button>}
               <Button onClick={onClose}>Cancel</Button>
               <Button variant="primary" loading={saving} onClick={() => void save()}>{course ? "Save" : "Create course"}</Button>
             </>
           )}>
      {confirmDelete ? (
        <p className="m-0 text-fg-2">Move <b>{course?.name}</b> to the Trash? Its PDFs stay in your library, and you can restore the course for 30 days.</p>
      ) : (
        <div className="course-editor">
          <Input label="Name" value={name} maxLength={COURSE_NAME_CHARS} onChange={(e) => { setName(e.target.value); setError(null); }}
                 placeholder="e.g. Biology 101" error={error} autoFocus />
          <Textarea label="About (optional)" value={description} maxLength={COURSE_DESCRIPTION_CHARS} rows={2}
                    onChange={(e) => setDescription(e.target.value)} placeholder="What the course covers" />
          {/* today to one day inside the server's two years: it counts in UTC days, this field in the student's own */}
          <Input type="date" label="Exam date (optional)" value={examDate} min={localDay()} max={localDay(729)} onChange={(e) => setExamDate(e.target.value)}
                 hint={`The days left show on the course and on Today.${hasReview ? " In the last two weeks, Review also brings up the cards that would come back after the exam." : ""}`}
                 wrapperClassName="course-editor__exam" />
          <div className="course-editor__add">
            <Button onClick={upload.pick} loading={upload.uploading} disabled={!upload.signedIn}><Upload size={15} aria-hidden="true" />Add files</Button>
            <span className="course-editor__hint">{DOCUMENT_KINDS}: or drop them anywhere, or paste one with Ctrl+V</span>
            <input ref={upload.inputRef} type="file" accept={DOCUMENT_ACCEPT} className="hidden" aria-label="Choose files to add" multiple
                   onChange={(e) => void addFiles(Array.from(e.currentTarget.files ?? []))} />
          </div>
          <fieldset className="course-editor__docs">
            <legend>Documents <span>({picked.length} of {all.length})</span></legend>
            {all.length === 0 && <p className="text-sm text-fg-muted m-0">Add a file above: courses group your documents.</p>}
            <ul>
              {all.map((d) => (
                <li key={d.id}>
                  <Checkbox label={d.filename} checked={picked.includes(d.id)} onChange={() => toggle(d.id)}
                            description={d.status === "ready" ? `${d.chunks ?? 0} chunks` : d.status === "failed" ? "Failed to index" : "Still indexing"} />
                </li>
              ))}
            </ul>
          </fieldset>
          {inCourse.length > 1 && (
            <section aria-labelledby="course-order" className="course-editor__order">
              <h3 id="course-order">Order</h3>
              <ol>
                {inCourse.map((d, i) => (
                  <li key={d.id}>
                    <span className="min-w-0 flex-1 truncate">{i + 1}. {d.filename}</span>
                    <Button size="sm" icon variant="ghost" disabled={i === 0} onClick={() => move(d.id, -1)} aria-label={`Move ${d.filename} up`}><ArrowUp size={14} /></Button>
                    <Button size="sm" icon variant="ghost" disabled={i === inCourse.length - 1} onClick={() => move(d.id, 1)} aria-label={`Move ${d.filename} down`}><ArrowDown size={14} /></Button>
                  </li>
                ))}
              </ol>
            </section>
          )}
        </div>
      )}
    </Modal>
    </>
  );
}
