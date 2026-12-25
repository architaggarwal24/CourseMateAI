"use client";

import { useEffect, useState } from "react";
import { BookMarked, Brain, CalendarClock, FileText, GraduationCap, Layers, MessageSquare, Repeat, Upload } from "@/components/ui/icons";
import StudyToolbar from "@/components/study/StudyToolbar";
import Link from "next/link";
import { Badge, Button, EmptyState, ErrorState, Skeleton } from "@/components/ui";
import Meter from "@/components/ui/Meter";
import { ROUTES, type StudyTab } from "@/lib/routes";
import { EXAM_WINDOW_DAYS, examDay, examDays, examLabel, fetchCourseProgress, type Course, type CourseProgress } from "@/lib/study/courses";
import { featureEnabled, useReview } from "@/hooks/useReview";
import StudyPane from "@/components/study/StudyPane";

const pct = (x: number | null | undefined) => (x == null ? "–" : `${Math.round(x * 100)}%`);

/**
 * A course's page: how it is going (concepts mastered, accuracy, review cards due, exams), its documents, and
 * every study tool on the whole course at once. All of it is stored data: no AI call.
 */
export default function CourseOverview({ course, onEdit, onUpload, uploading, hasOtherPdfs }: {
  course: Course; onEdit: () => void;
  /** Upload a PDF into this course (the workspace's file picker). */
  onUpload?: () => void; uploading?: boolean;
  /** The user has PDFs outside this course that could be added. */
  hasOtherPdfs?: boolean;
}) {
  const [p, setP] = useState<CourseProgress | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [tries, setTries] = useState(0);
  useEffect(() => {
    let alive = true;
    setP(null);
    setError(null);
    fetchCourseProgress(course.id).then((x) => { if (alive) setP(x); }).catch((e) => { if (alive) setError(e); });
    return () => { alive = false; };
  }, [course.id, course.updated_at, tries]);

  const link = (tab: StudyTab) => ROUTES.studyTab(tab, undefined, course.id);
  const days = examDays(course.exam_date), countdown = examLabel(days);
  const hasReview = useReview((s) => featureEnabled(s.entitlements, "review_queue"));
  // each tool says in a few words what it does over the whole course (cards, not a row of equal buttons)
  const tools: { tab: StudyTab; label: string; note: string; Icon: typeof Brain }[] = [
    { tab: "chat", label: "Ask the course", note: "Answers that cite the page", Icon: MessageSquare },
    { tab: "quiz", label: "Quiz", note: "Questions across all of it", Icon: Brain },
    { tab: "flashcards", label: "Flashcards", note: "A deck for the whole course", Icon: Layers },
    { tab: "exam", label: "Mock exam", note: "Timed, marked at the end", Icon: GraduationCap },
    { tab: "review", label: "Review", note: "What's due, spaced out", Icon: Repeat },
  ];
  return (
    <StudyPane label="Course overview" width="wide" className="course-overview"
      toolbar={<StudyToolbar title={course.name} subtitle={course.description || `${course.documents.length} documents studied together`} />}>
          {course.documents.length === 0 ? (
            <EmptyState icon={<BookMarked size={30} />} title="Add your PDFs"
                        description="Lecture slides, chapters, past papers: everything this course covers. Chat, notes, quizzes, review and exams then use all of it together. Pick several at once, or drop them anywhere on this page."
                        action={
                          <div className="flex flex-wrap justify-center gap-2">
                            {onUpload && <Button variant="primary" onClick={onUpload} loading={uploading}><Upload size={15} aria-hidden="true" />Upload PDFs</Button>}
                            {(hasOtherPdfs || !onUpload) && <Button onClick={onEdit}>Pick from your PDFs</Button>}
                          </div>
                        } />
          ) : (
            <>
              {/* the exam: how far off it is, and (in its last two weeks, on a plan with Review) what Review does about it */}
              <p className="course-exam" data-near={(countdown && days! <= EXAM_WINDOW_DAYS) || undefined}>
                <span>
                  <CalendarClock size={16} aria-hidden="true" />
                  {countdown ? (
                    <><b>{countdown}</b> ({examDay(course.exam_date!)}).{days! <= EXAM_WINDOW_DAYS && hasReview && (days ? " Until then, Review also brings up the cards that would come back after it." : " Review brings up the cards that would come back after it.")}</>
                  ) : course.exam_date && days !== null ? <>The exam was on {examDay(course.exam_date)}.</> : "No exam date yet."}
                </span>
                <Button size="sm" className="course-exam__set" onClick={onEdit} aria-label={countdown ? "Change the exam date" : undefined}>
                  {countdown ? "Change" : course.exam_date ? "Set the next one" : "Set an exam date"}
                </Button>
              </p>

              <section aria-labelledby="course-progress-title">
                <h3 id="course-progress-title" className="course-h">Progress</h3>
                {/* The same grid as the tiles (4 across, 2 on a phone) at a tile's height, so nothing below moves when
                    the numbers arrive. (Skeleton's own inline height wins over a class: it is passed as a prop.) */}
                {error ? <ErrorState error={error} onRetry={() => setTries((n) => n + 1)} /> : !p ? (
                  <div className="course-tiles" aria-label="Loading progress" role="status">
                    {[0, 1, 2, 3].map((i) => <Skeleton key={i} height="var(--course-tile-h)" className="rounded-[var(--radius-lg)]" />)}
                  </div>
                ) : (
                  // one number leads (how much of the course you've got), the other three are facts beside it
                  <dl className="course-tiles course-stats">
                    <div className="course-stat course-stat--lead lit">
                      <dt>Concepts mastered <span>({p.concepts.strong ?? 0} of {p.concepts.seen ?? 0})</span></dt>
                      <dd>{pct(p.mastery)}</dd>
                      {/* the bar belongs to the number (a <dd> of its own: a definition list holds only dt and dd) */}
                      <dd className="course-stat__meter"><Meter label="Concepts mastered" value={Math.round((p.mastery ?? 0) * 100)} size="md" /></dd>
                    </div>
                    <div className="course-stat"><dt>Right answers <span>({p.answers.correct ?? 0} of {p.answers.total ?? 0})</span></dt><dd>{pct(p.answers.accuracy)}</dd></div>
                    <div className="course-stat" data-due={p.review.due > 0 || undefined}>
                      <dt>Cards due <span>({p.review.cards} in review)</span></dt>
                      <dd>{p.review.due > 0 ? <Link href={link("review")} className="course-stat__go" aria-label={`${p.review.due} cards due: review them`}>{p.review.due}</Link> : p.review.due}</dd>
                    </div>
                    <div className="course-stat"><dt>Last exam <span>({p.exams.length} taken)</span></dt><dd>{p.exams[0] ? pct(p.exams[0].accuracy) : "–"}</dd></div>
                  </dl>
                )}
                {p && p.concepts.weakest?.length ? (
                  // each weak concept is a way straight into a quiz on it
                  <p className="course-weak">Weakest so far: {p.concepts.weakest.map((c) => (
                    <Link key={c} href={ROUTES.studyTopic("quiz", course.id, c)} className="course-weak__go" title={`Quiz on ${c}`}><mark className="hl">{c}</mark></Link>
                  ))}</p>
                ) : null}
              </section>

              <section aria-labelledby="course-tools-title">
                <h3 id="course-tools-title" className="course-h">Study the whole course</h3>
                <ul className="course-tools stage" role="list">
                  {tools.map(({ tab, label, note, Icon }) => (
                    // the whole card is the link (its ::after covers it); the note sits beside the link, so the link's
                    // name is just the tool's (and the note is its description)
                    <li key={tab} className="course-tool">
                      <span className="course-tool__icon" aria-hidden="true"><Icon size={18} /></span>
                      <Link href={link(tab)} className="course-tool__label" aria-describedby={`course-tool-${tab}-note`}>{label}</Link>
                      <span id={`course-tool-${tab}-note`} className="course-tool__note">{note}</span>
                    </li>
                  ))}
                </ul>
              </section>

              <section aria-labelledby="course-docs-title">
                <h3 id="course-docs-title" className="course-h">Documents</h3>
                <ul className="course-docs stage">
                  {course.documents.map((d) => {
                    const stats = p?.documents.find((x) => x.id === d.id);
                    return (
                      <li key={d.id}>
                        <FileText size={16} aria-hidden="true" />
                        <a className="course-docs__name" href={ROUTES.studyTab("chat", undefined, d.id)}>{d.filename}</a>
                        {d.status !== "ready" && <Badge tone={d.status === "failed" ? "danger" : "accent"}>{d.status === "failed" ? "Failed" : "Indexing"}</Badge>}
                        {stats?.answered ? (
                          <Meter label={`${d.filename}: right answers`} value={Math.round((stats.accuracy ?? 0) * 100)} size="sm" className="course-docs__meter" />
                        ) : null}
                        <span className="course-docs__meta">
                          {stats?.answered ? `${stats.concepts} concepts, ${pct(stats.accuracy)} right` : "Not studied yet"}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </section>
            </>
          )}
    </StudyPane>
  );
}
