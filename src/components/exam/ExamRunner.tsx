"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, Clock, Flag, Send } from "@/components/ui/icons";
import { Button, Modal } from "@/components/ui";
import { toast } from "@/lib/toast";
import { useCountdown } from "@/hooks/useClock";
import { ApiError } from "@/lib/api";
import { clock, saveExamAnswer, type Exam, type ExamQuestion } from "@/lib/study/exam";
import { numberKeys, useKeys } from "@/hooks/useKeys";

const MAX_KEY = 4;
/** The longest a hand-in waits for answers still being saved. */
const SAVE_WAIT_MS = 4000;

/**
 * Taking an exam: one question at a time, a clock that never stops, no hints and no feedback. Answers are saved on
 * the server as they are picked (and can be changed); a question can be flagged to come back to. The grid jumps to
 * any question. Keys: 1-4 pick an option, ← → move, F flags. When the clock hits zero the exam is submitted.
 */
export default function ExamRunner({ exam, onSubmit, submitting }: { exam: Exam; onSubmit: () => void; submitting: boolean }) {
  const [questions, setQuestions] = useState<ExamQuestion[]>(exam.questions);
  const [index, setIndex] = useState(() => Math.max(0, exam.questions.findIndex((q) => q.answer == null)));
  const [confirm, setConfirm] = useState(false);
  const left = useCountdown(exam.seconds_left);
  const q = questions[index];
  const answered = questions.filter((x) => x.answer != null).length;
  const flagged = questions.filter((x) => x.flagged).length;
  const heading = useRef<HTMLHeadingElement>(null);

  // Answers are saved one after the other, in the order they were picked, and the exam is handed in after the last of
  // them (or a few seconds later, when the connection is gone).
  const saving = useRef<Promise<unknown>>(Promise.resolve());
  const handIn = useCallback(async () => {
    await Promise.race([saving.current, new Promise((r) => setTimeout(r, SAVE_WAIT_MS))]);
    onSubmit();
  }, [onSubmit]);

  // the clock ran out: hand it in (the server grades whatever is saved even if this never arrives)
  const fired = useRef(false);
  useEffect(() => {
    if (left === 0 && !fired.current) {
      fired.current = true;
      toast.info("Time's up. Your exam was handed in.");
      void handIn();
    }
  }, [left, handIn]);

  useEffect(() => { heading.current?.focus({ preventScroll: true }); }, [index]);

  const patch = (i: number, change: Partial<ExamQuestion>) =>
    setQuestions((list) => list.map((x) => (x.index === i ? { ...x, ...change } : x)));

  /** Show a change at once and save it; one that isn't saved goes back, unless the student has changed it again since. */
  const save = (i: number, change: { answer?: string; clear?: boolean; flagged?: boolean }, shown: Partial<ExamQuestion>, undo: Partial<ExamQuestion>) => {
    patch(i, shown);
    saving.current = saving.current.then(() => saveExamAnswer(exam.id, i, change)).catch((e: unknown) => {
      const still = (x: ExamQuestion) => (Object.keys(shown) as (keyof ExamQuestion)[]).every((k) => x[k] === shown[k]);
      setQuestions((list) => list.map((x) => (x.index === i && still(x) ? { ...x, ...undo } : x)));
      if (e instanceof ApiError && e.code === "exam_closed") { onSubmit(); return; }
      toast.apiError(e);
    });
  };

  const pick = (option: string) => {
    if (!q || submitting) return;
    const before = { answer: q.answer };
    if (q.answer === option) save(q.index, { clear: true }, { answer: null }, before);
    else save(q.index, { answer: option }, { answer: option }, before);
  };
  const toggleFlag = () => {
    if (!q || submitting) return;
    save(q.index, { flagged: !q.flagged }, { flagged: !q.flagged }, { flagged: q.flagged });
  };
  const go = (i: number) => setIndex(Math.max(0, Math.min(questions.length - 1, i)));

  useKeys(confirm || !q ? {} : {
    ...numberKeys(q.options, pick), ArrowRight: () => go(index + 1), ArrowLeft: () => go(index - 1), f: toggleFlag,
  });

  if (!q) return null;
  const low = left <= 60;
  return (
    <div className="exam-run">
      <div className="exam-run__bar">
        <span className="exam-clock" data-low={low || undefined} role="timer" aria-live={low ? "polite" : "off"}
              aria-label={`Time left: ${clock(left)}`}>
          <Clock size={15} aria-hidden="true" />{clock(left)}
        </span>
        <span className="text-sm text-fg-muted">{answered} of {questions.length} answered{flagged ? `, ${flagged} flagged` : ""}</span>
        <Button size="sm" variant="primary" onClick={() => setConfirm(true)} loading={submitting}>
          <Send size={15} aria-hidden="true" />Submit
        </Button>
      </div>

      <nav className="exam-grid" aria-label="Questions">
        {questions.map((x) => (
          <Button key={x.index} size="sm" className="exam-grid__cell" aria-current={x.index === index ? "step" : undefined}
                  data-answered={x.answer != null || undefined} data-flagged={x.flagged || undefined}
                  aria-label={`Question ${x.index + 1}${x.answer != null ? ", answered" : ", not answered"}${x.flagged ? ", flagged" : ""}`}
                  onClick={() => go(x.index)}>
            {x.index + 1}
            {x.flagged && <Flag size={10} className="exam-grid__flag" aria-hidden="true" />}
          </Button>
        ))}
      </nav>

      <section className="exam-q" aria-labelledby="exam-q-title">
        <p className="exam-q__count">Question {index + 1} of {questions.length}</p>
        <h3 id="exam-q-title" ref={heading} tabIndex={-1} className="exam-q__text outline-none">{q.question}</h3>
        <div role="radiogroup" aria-labelledby="exam-q-title" className="exam-q__options">
          {q.options.map((opt, i) => (
            <button key={opt} type="button" role="radio" aria-checked={q.answer === opt} className="quiz-opt"
                    data-state={q.answer === opt ? "picked" : undefined} disabled={submitting}
                    aria-keyshortcuts={i < MAX_KEY ? String(i + 1) : undefined} onClick={() => pick(opt)}>
              <span aria-hidden="true" className="quiz-opt__key">{i < MAX_KEY ? i + 1 : ""}</span>
              <span className="min-w-0 flex-1 text-sm text-fg">{opt}</span>
            </button>
          ))}
        </div>
        <div className="exam-q__nav">
          <Button size="sm" onClick={() => go(index - 1)} disabled={index === 0}><ArrowLeft size={15} aria-hidden="true" />Previous</Button>
          <Button size="sm" variant="ghost" pressed={!!q.flagged} onClick={toggleFlag} aria-keyshortcuts="F">
            <Flag size={15} aria-hidden="true" />{q.flagged ? "Flagged" : "Flag for review"}
          </Button>
          {index < questions.length - 1
            ? <Button size="sm" variant="secondary" onClick={() => go(index + 1)}>Next</Button>
            : <Button size="sm" variant="primary" onClick={() => setConfirm(true)}>Review &amp; submit</Button>}
        </div>
        <p className="exam-q__keys">1–{Math.min(MAX_KEY, q.options.length)} answer, ← → move, F flag, picking the same answer again clears it</p>
      </section>

      <Modal open={confirm} onClose={() => setConfirm(false)} title="Submit your exam?"
             actions={<>
               <Button onClick={() => setConfirm(false)}>Keep going</Button>
               <Button variant="primary" loading={submitting} onClick={() => { setConfirm(false); void handIn(); }}>Submit exam</Button>
             </>}>
        <p className="m-0 text-fg-2">
          {answered === questions.length ? "Every question has an answer." : `${questions.length - answered} of ${questions.length} questions have no answer yet.`}
          {flagged ? ` ${flagged} ${flagged === 1 ? "is" : "are"} flagged.` : ""} You can't change answers after submitting.
        </p>
      </Modal>
    </div>
  );
}
