"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter, useSearchParams } from "next/navigation";
import { BookMarked, FileX, GraduationCap, Layers, ListChecks, MessageSquare, Network, NotebookPen, Repeat, type IconType } from "@/components/ui/icons";
import { Button, EmptyState, ErrorState } from "@/components/ui";
import { toast } from "@/lib/toast";
import { DOCUMENT_GONE_EVENT } from "@/lib/api/client";
import { useDocumentUpload } from "@/hooks/useDocumentUpload";
import { useDocuments, useDocumentStore } from "@/hooks/useDocuments";
import { useAuth } from "@/contexts/AuthContext";
import { dueBadge, useReview } from "@/hooks/useReview";
import { courseById, useCourses } from "@/hooks/useCourses";
import { useRevalidate } from "@/hooks/useRevalidate";
import type { Course } from "@/lib/study/courses";
import LibraryMenu from "@/components/course/LibraryMenu";
import { useDeleteDocument } from "@/components/course/useDeleteDocument";
import "@/components/course/course.css";
import { activeSession } from "@/lib/study/memory";
import { DEFAULT_STUDY_TAB, ROUTES, isStudyTab, type StudyTab } from "@/lib/routes";
import DocumentHeader from "./DocumentHeader";
import SubNav from "../ui/SubNav";
import ToolSheet from "./ToolSheet";
import "@/components/study/study.css";

const ChatView = dynamic(() => import("@/components/chat/ChatView"), { ssr: false });
const QuizView = dynamic(() => import("@/components/quiz/QuizView"), { ssr: false });
const NotesView = dynamic(() => import("@/components/notes/NotesView"), { ssr: false });
const FlashcardView = dynamic(() => import("@/components/flashcards/FlashcardView"), { ssr: false });
const ReviewView = dynamic(() => import("@/components/review/ReviewView"), { ssr: false });
const ExamView = dynamic(() => import("@/components/exam/ExamView"), { ssr: false });
const ConceptMapView = dynamic(() => import("@/components/map/ConceptMapView"), { ssr: false });
const CourseOverview = dynamic(() => import("@/components/course/CourseOverview"), { ssr: false });
const CourseEditor = dynamic(() => import("@/components/course/CourseEditor"), { ssr: false });
const CourseOnboarding = dynamic(() => import("@/components/course/CourseOnboarding"), { ssr: false });

const LABELS: Record<StudyTab, string> = {
  chat: "Chat", quiz: "Quiz", notes: "Notes", flashcards: "Flashcards", map: "Map", review: "Review", exam: "Exam", overview: "Overview",
};
const ICONS: Record<StudyTab, IconType> = {
  overview: BookMarked, chat: MessageSquare, notes: NotebookPen, map: Network, quiz: ListChecks, flashcards: Layers, review: Repeat, exam: GraduationCap,
};
/** The tabs over one document in two groups (read and explore, then test yourself), and over a course (its page first). */
const GROUP: Partial<Record<StudyTab, string>> = { overview: "Course", chat: "Learn", notes: "Learn", map: "Learn", quiz: "Practice", flashcards: "Practice", review: "Practice", exam: "Practice" };
const DOCUMENT_TABS: StudyTab[] = ["chat", "notes", "map", "quiz", "flashcards", "review", "exam"];
const COURSE_TABS: StudyTab[] = ["overview", ...DOCUMENT_TABS];

/**
 * The document workspace. The document comes first: a header shows the active document (from the server's list)
 * and chat, quiz, notes, flashcards, the daily review and exam mode are tabs over it (the review spans every document). The URL holds the state - `?tab=` the active tab,
 * `?doc=` the active document, `?session=` a saved session to reopen (Account > History) - so a refresh keeps all of it.
 * `?doc=` can also be a course (several PDFs studied together): every tab then works on the whole course, and an
 * Overview tab shows its progress. The name in the header is the switcher between courses and documents.
 */
export default function StudyWorkspace() {
  const router = useRouter();
  const params = useSearchParams();
  const tabParam = params.get("tab") ?? undefined;
  const restoreSessionId = params.get("session") || undefined;
  const requestedDocId = params.get("doc") || undefined;
  const topic = params.get("topic") || undefined;                     // a tool opened on one concept (the map)
  const ask = params.get("ask")?.slice(0, 600) || undefined;          // Chat opened with a question typed in, unsent
  const missed = params.get("missed") === "1";                        // Flashcards opened on the questions missed
  // handed over once: they leave the address, so a reload (or the link, shared) doesn't do it again
  useEffect(() => {
    if (!ask && !missed) return;
    const url = new URL(window.location.href);
    url.searchParams.delete("ask");
    url.searchParams.delete("missed");
    window.history.replaceState(window.history.state, "", url);
  }, [ask, missed]);

  const { documents, list, loaded, error: documentsError, retry: retryDocuments } = useDocuments();
  const refreshDocument = useDocumentStore((s) => s.refreshDocument);
  const { courses, loaded: coursesLoaded, error: coursesError, load: loadCourses } = useCourses();
  const update = useCourses((s) => s.update);
  const [editor, setEditor] = useState<{ course: Course | null } | null>(null);

  // The courses load alongside the documents (not after them): a course link (?doc=<course>) waited for both in turn.
  const { user } = useAuth();
  useEffect(() => { if (user) void loadCourses(); }, [user, loadCourses]);
  // The URL names a document (or course) the server no longer has. A saved session of it still opens, on what there is.
  const missing = loaded && coursesLoaded && !!requestedDocId && !documents[requestedDocId] && !courseById(courses, requestedDocId);
  // Which subject: the one in the URL (a course, or one PDF of a course); else the PDF an older saved session was
  // made on (its id is the document's); else the course changed last (once the courses are in).
  const documentId =
    (missing && restoreSessionId ? undefined : requestedDocId) ?? (restoreSessionId && documents[restoreSessionId] ? restoreSessionId : undefined)
    ?? (coursesLoaded ? courses[0]?.id ?? list[0]?.id : undefined);
  const course = courseById(courses, documentId) ?? null;
  // Study needs a course: the course on screen, or the one the open PDF belongs to.
  const parentCourse = course ?? courses.find((c) => c.documents.some((d) => d.id === documentId)) ?? null;
  const noCourses = loaded && coursesLoaded && !!user && courses.length === 0;
  const loose = loaded && coursesLoaded && !!documentId && !course && !parentCourse && !!documents[documentId];
  // a course opens on its page unless a tool was asked for
  const tab: StudyTab = isStudyTab(tabParam) && (tabParam !== "overview" || course) ? tabParam : course && !tabParam ? "overview" : DEFAULT_STUDY_TAB;
  const doc = documentId ? documents[documentId] ?? null : null;
  // expired, or removed: one clear state, not failing screens
  const gone = missing && documentId === requestedDocId;

  // A course is seen by the tools through the documents API (its record: name, status, chunks over its PDFs).
  // When each document was last asked about: the course's record arriving flips `doc` on, and the open-a-tab recheck
  // below would ask for the same record again straight away.
  const checkedAt = useRef<{ id: string; at: number } | null>(null);
  useEffect(() => {
    if (!course) return;
    checkedAt.current = { id: course.id, at: Date.now() };
    refreshDocument(course.id).catch(() => { /* offline: the overview still shows */ });
  }, [course?.id, course?.updated_at, course?.ready, course?.documents.length, refreshDocument]); // eslint-disable-line react-hooks/exhaustive-deps

  // On a course a dropped PDF becomes a new document in it (a course isn't replaced by one file); on one of its PDFs
  // a new file replaces that PDF (and it stays in the course).
  const upload = useDocumentUpload(course ? undefined : documentId, parentCourse?.id);

  // Keep the document in the URL once it is known, so a refresh or a shared link opens the same one.
  useEffect(() => {
    if (loaded && documentId && requestedDocId !== documentId) {
      router.replace(ROUTES.studyTab(tab, restoreSessionId, documentId));
    }
  }, [loaded, documentId, requestedDocId, tab, restoreSessionId, router]);

  // Ask the server again whether the document is still there: on opening a tab, when the user comes back to the
  // tab, when the network comes back, and when a request fails because its document is gone. (A document that
  // vanished is dropped from the list.)
  const canRecheck = loaded && !!documentId && !!documents[documentId];
  const recheckDocument = () => {
    if (documentId) refreshDocument(documentId).catch(() => { /* offline: keep what we know */ });
  };
  useEffect(() => {
    if (!canRecheck) return;
    const last = checkedAt.current;
    const justAsked = !!last && last.id === documentId && Date.now() - last.at < 2000;
    checkedAt.current = { id: documentId!, at: Date.now() };
    if (!justAsked) recheckDocument();
    window.addEventListener(DOCUMENT_GONE_EVENT, recheckDocument);
    return () => window.removeEventListener(DOCUMENT_GONE_EVENT, recheckDocument);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, documentId, tab, !!doc, refreshDocument]);
  useRevalidate(() => { if (documentsError) retryDocuments(); else recheckDocument(); }, canRecheck || !!documentsError);

  // Deleting a PDF (from the header for good, or from the switcher's bin out of one course) happens at once with Undo
  // in the toast. Afterwards: the open PDF goes back to its course's page (or the next PDF).
  const deletedFrom = useRef<Course | null>(null);
  const afterDelete = useCallback((id: string) => {
    const from = deletedFrom.current;
    if (id !== documentId) return;                           // another PDF of the course: stay where you are
    if (from) router.replace(ROUTES.studyTab("overview", undefined, from.id));
    else router.replace(ROUTES.studyTab(tab === "overview" ? DEFAULT_STUDY_TAB : tab, undefined, list.find((d) => d.id !== id)?.id));
  }, [documentId, router, tab, list]);
  const deleteDocument = useDeleteDocument(afterDelete);
  const startDelete = (doc: { id: string; filename: string }, from: Course | null) => {
    deletedFrom.current = from ?? parentCourse;
    void deleteDocument(doc, from);
  };

  const due = useReview((s) => dueBadge(s.stats));
  const items = (course ? COURSE_TABS : DOCUMENT_TABS).map((t) => ({
    href: ROUTES.studyTab(t, undefined, documentId),
    label: LABELS[t],
    icon: ICONS[t],
    group: GROUP[t],
    current: t === tab,
    ...(t === "review" && due ? { badge: { count: due, label: `${due} ${due === 1 ? "card" : "cards"} due` } } : {}),
  }));
  const key = `${tab}:${documentId ?? ""}:${restoreSessionId ?? ""}:${topic ?? ""}`;
  // Switching tools (or documents) brings the new one in with the "reveal" motion; the tool a visit opens on paints
  // at once (the page's own entrance, if any, is the (app) template's).
  const [firstKey] = useState(key);
  const entering = key !== firstKey;
  // Each tool reopens what it had open on this course / PDF (lib/study/memory.ts), unless History or the concept
  // map asked for something else. Read once per tool and subject: the view keeps it up to date from then on.
  const resume = useMemo(() => restoreSessionId ?? (topic || missed ? undefined : activeSession(tab, documentId)),
    [tab, documentId, restoreSessionId, topic, missed]);

  return (
    <div className="ws">
      <DocumentHeader doc={doc} gone={gone} loaded={loaded} failed={!!documentsError} upload={upload} course={course}
        onEditCourse={() => setEditor({ course })}
        onDelete={doc && !course ? () => startDelete({ id: doc.id, filename: doc.filename }, null) : undefined}
        inCourse={!course && parentCourse ? { name: parentCourse.name, href: ROUTES.studyTab("overview", undefined, parentCourse.id) } : undefined}
        noCourse={noCourses}
        switcher={loaded && upload.signedIn && !noCourses ? (name) => (
          <LibraryMenu current={documentId} courses={courses} documents={list}
            onPick={(id, kind) => router.push(ROUTES.studyTab(kind === "course" ? "overview" : tab === "overview" ? DEFAULT_STUDY_TAB : tab, undefined, id))}
            onNewCourse={() => setEditor({ course: null })}
            onDelete={(id, courseId) => {
              const d = documents[id] ?? courses.flatMap((c) => c.documents).find((x) => x.id === id);
              if (d) startDelete({ id, filename: d.filename }, courses.find((c) => c.id === courseId) ?? null);
            }}>{name}</LibraryMenu>
        ) : undefined}
        tabs={noCourses || loose ? undefined : (
          <>
            <SubNav label="Study tools" items={items} variant="toolbar" />
            <ToolSheet items={items} />
          </>
        )} />
      {editor && (
        <CourseEditor open onClose={() => setEditor(null)} course={editor.course} documents={list}
          onSaved={(c) => { if (!editor.course) router.push(ROUTES.studyTab("overview", undefined, c.id)); }}
          onDeleted={() => router.push(ROUTES.studyTab(DEFAULT_STUDY_TAB))} />
      )}
      <div className="ws-tools flex-1 min-h-0 flex flex-col overflow-hidden" data-enter={entering || undefined}>
        {documentsError || (coursesError && !doc) ? (
          <div className="p-6"><ErrorState error={documentsError ?? coursesError} onRetry={() => { if (documentsError) retryDocuments(); if (coursesError) void loadCourses(); }} /></div>
        ) : noCourses ? (
          <CourseOnboarding onCreated={(c) => router.push(ROUTES.studyTab("overview", undefined, c.id))} />
        ) : loose && doc ? (
          <div className="flex-1 flex items-center justify-center px-6">
            <EmptyState
              icon={<BookMarked size={32} />}
              title="Add this PDF to a course first"
              description={`Study works inside a course. Put ${doc.filename} in one to chat, quiz and review it.`}
              action={
                <div className="flex flex-wrap justify-center gap-2">
                  {courses.slice(0, 3).map((c) => (
                    <Button key={c.id} variant="primary" onClick={async () => {
                      try {
                        await update(c.id, { document_ids: [...c.documents.map((d) => d.id), doc.id] });
                        router.replace(ROUTES.studyTab(tab === "overview" ? DEFAULT_STUDY_TAB : tab, undefined, doc.id));
                      } catch (e) { toast.apiError(e); }
                    }}>Add to {c.name}</Button>
                  ))}
                  <Button onClick={() => setEditor({ course: null })}>New course…</Button>
                </div>
              } />
          </div>
        ) : gone ? (
          <div className="flex-1 flex items-center justify-center px-6">
            <EmptyState
              icon={<FileX size={32} />}
              title="This document is no longer available"
              description="It expired or was removed from the server. Upload the PDF again to keep studying."
              action={<Button variant="primary" onClick={upload.pick} loading={upload.uploading} disabled={!upload.signedIn}>Upload PDF</Button>}
            />
          </div>
        ) : (
          <>
            {tab === "chat"       && <ChatView      key={key} documentId={documentId} restoreSessionId={resume} initialQuestion={ask} />}
            {tab === "quiz"       && <QuizView      key={key} documentId={documentId} restoreSessionId={resume} initialTopic={topic} />}
            {tab === "notes"      && <NotesView     key={key} documentId={documentId} restoreSessionId={resume} />}
            {tab === "flashcards" && <FlashcardView key={key} documentId={documentId} restoreSessionId={resume} initialTopic={topic} startMissed={missed} />}
            {tab === "map"        && <ConceptMapView key={key} documentId={documentId} />}
            {tab === "review"     && <ReviewView    key={key} documentId={documentId} />}
            {tab === "exam"       && <ExamView      key={key} documentId={documentId} />}
            {tab === "overview"   && course && <CourseOverview key={course.id} course={course} onEdit={() => setEditor({ course })} onUpload={upload.pick} uploading={upload.uploading} hasOtherPdfs={list.length > course.documents.length} />}
          </>
        )}
      </div>
    </div>
  );
}
