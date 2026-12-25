"use client";
import DeskObject from "@/components/study/DeskObject";
import CountField from "@/components/study/CountField";
import { useState, useEffect, useCallback, useRef } from "react";
import { Brain, Zap, Target, TrendingUp } from "@/components/ui/icons";
import HistoryPanel from "../history/HistoryPanel";
import QuizQuestionView from "./QuizQuestionView";
import QuizReview from "./QuizReview";
import Writing from "../study/Writing";
import { normalizeAnswer } from "./answers";
import { Button, Input, Select } from "@/components/ui";
import { generateQuiz, answerQuizQuestion, finishQuiz, retryMissedQuiz } from "@/lib/study/tools";
import type { QuizData, QuizFeedback, QuizQuestion } from "./types";
import { useDraft } from "@/lib/study/memory";
import { useToolSession } from "@/hooks/useToolSession";
import { toast } from "@/lib/toast";
import { useRewards } from "@/hooks/useRewards";
import StudyToolbar from "@/components/study/StudyToolbar";

// Ready-made quizzes: each says how long it is, and sends the server's own type names.
const QUIZ_SUGGESTIONS = [
  { label: "Quick quiz",    icon: <Zap size={16} />,        topic: "key concepts",      type: "MCQ",        num: 5  },
  { label: "Full test",     icon: <Target size={16} />,     topic: "all topics",        type: "MCQ",        num: 10 },
  { label: "True or false", icon: <Brain size={16} />,      topic: "main concepts",     type: "True/False", num: 8  },
  { label: "Deep dive",     icon: <TrendingUp size={16} />, topic: "advanced concepts", type: "Mixed",      num: 15 },
];

interface SavedQuiz {
  quiz: QuizData;
  topic: string;
  answers: Record<number, string>;
  currentQ: number;
  score?: number;
  /** Finished on the server (its rewards paid, the missed questions in Review). */
  finished?: boolean;
  quizId?: string;                          // absent on quizzes saved before answers moved to the server
  feedback?: Record<number, QuizFeedback>;
}

/** `documentId` is the workspace's active document (what the quiz is about); `historyId` is just this saved quiz. */
export default function QuizView({ documentId, restoreSessionId, initialTopic }: {
  documentId?: string; restoreSessionId?: string;
  /** A topic to start from (the concept map's "Quick quiz" / "Flashcards" on one concept). */
  initialTopic?: string;
}) {
  const celebrate = useRewards();
  const [topic, setTopic] = useDraft("quiz", documentId, initialTopic);
  const [qType, setQType] = useState("MCQ");
  const [numQ, setNumQ] = useState(5);
  const [difficulty, setDifficulty] = useState("mixed");
  // after finishing: what was missed went to Review, and the weak spots
  const [summary, setSummary] = useState<{ missed: number[]; added_to_review: number; weak_concepts: string[] } | null>(null);
  const [retrying, setRetrying] = useState(false);
  const [quiz, setQuiz] = useState<QuizData | null>(null);
  const [currentQ, setCurrentQ] = useState(0);
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [quizId, setQuizId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<Record<number, QuizFeedback>>({});
  const [checking, setChecking] = useState(false);
  const [showExplanation, setShowExplanation] = useState(false);
  const [finished, setFinished] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  /** The quiz whose end the server was asked about. */
  const asked = useRef<string | null>(null);

  const { id: historyId, open: openQuiz, save, startNew, job, generating: loading, generate } = useToolSession<SavedQuiz>("quiz", documentId, restoreSessionId, (saved) => {
    if (!saved.quiz?.questions?.length) return false;
    setQuiz(saved.quiz);
    setTopic(saved.topic || "");
    setAnswers(saved.answers || {});
    setQuizId(saved.quizId ?? null);
    setFeedback(saved.feedback || {});
    const at = saved.currentQ ?? 0, question = saved.quiz.questions[at];
    setCurrentQ(at);
    // left on a question already answered: back to its verdict (the answer can't be given again)
    setShowExplanation(!!question && !!(saved.quizId ? saved.feedback : saved.answers)?.[question.id]);
    setSummary(null);
    asked.current = null;
    setFinished(!!saved.finished);
    setShowHistory(false);
    return true;
  });
  const sessionId = documentId ?? historyId;

  const isComplete = quiz !== null && currentQ >= quiz.questions.length;

  // The server grades every answer. Quizzes saved in the browser before that change still carry their
  // correct answers, so those (and only those) are graded locally for review.
  const feedbackFor = useCallback((q: QuizQuestion): QuizFeedback | undefined => {
    if (feedback[q.id]) return feedback[q.id];
    const picked = answers[q.id];
    if (!picked || !q.correct_answer) return undefined;
    return {
      correct: normalizeAnswer(picked) === normalizeAnswer(q.correct_answer),
      correct_answer: q.correct_answer,
      explanation: q.explanation,
    };
  }, [feedback, answers]);

  const computeScore = useCallback(() => {
    if (!quiz) return { score: 0, total: 0 };
    let score = 0;
    for (const q of quiz.questions) {
      if (feedbackFor(q)?.correct) score++;
    }
    return { score, total: quiz.questions.length };
  }, [quiz, feedbackFor]);

  // Kept as it goes: it reopens here, on this question.
  useEffect(() => {
    if (!quiz || !topic) return;
    const { score, total } = computeScore();
    save({
      topic,
      preview: isComplete ? `${topic}, ${score}/${total} (${Math.round((100 * score) / Math.max(total, 1))}%)` : `${topic}, ${Object.keys(answers).length}/${total} answered`,
      data: { quiz, topic, answers, currentQ, score, finished, quizId: quizId ?? undefined, feedback },
    });
  }, [answers, currentQ, quiz, topic, save, computeScore, quizId, feedback, finished, isComplete]);

  // The end: the server grades the finished quiz itself and pays out once per quiz. If it can't be reached, the quiz
  // stays unfinished and asks again the next time it is opened. (A quiz saved before answers moved to the server has
  // no id there, so it earns nothing.) A finished quiz opened again asks what was missed, so it can still be retried.
  useEffect(() => {
    if (!isComplete || !quizId || asked.current === quizId) return;
    asked.current = quizId;
    finishQuiz(quizId).then((done) => {
      setFinished(true);
      if (Array.isArray(done?.missed)) setSummary({ missed: done.missed, added_to_review: done.added_to_review ?? 0, weak_concepts: done.weak_concepts ?? [] });
      celebrate(done?.rewards);
    }).catch(() => { /* see above */ });
  }, [isComplete, quizId, celebrate]);

  const handleGenerate = (customTopic?: string, customType?: string, customNum?: number) => {
    const wanted = customTopic || topic, type = customType || qType, count = customNum || numQ, level = difficulty;
    if (!wanted.trim()) { toast.error("Please enter a topic"); return; }
    generate(wanted, async () => {
      const made = await generateQuiz(wanted, count, type, sessionId, level);
      if (!made?.content?.questions?.length) return null;
      return { preview: `${wanted}, 0/${made.content.questions.length} answered`, topic: wanted,
        data: { quiz: made.content, topic: wanted, answers: {}, currentQ: 0, score: 0, quizId: made.quiz_id ?? undefined, feedback: {} } };
    }, {
      nothing: "Quiz generation failed. Make sure a PDF is uploaded.",
      ready: `Your quiz on “${wanted}” is ready. Open Quiz to start it.`,
      retry: () => handleGenerate(wanted, customType, customNum),
    });
  };

  const handleAnswer = useCallback(async (option: string) => {
    if (!quiz || checking) return;
    const question = quiz.questions[currentQ];
    // Quizzes saved before answers moved to the server have no id there: they are graded locally.
    if (!quizId) {
      setAnswers((prev) => ({ ...prev, [question.id]: option }));
      setShowExplanation(true);
      return;
    }
    setChecking(true);
    try {
      const res = await answerQuizQuestion(quizId, question.id, option);
      setAnswers((prev) => ({ ...prev, [question.id]: res.answer }));
      setFeedback((prev) => ({ ...prev, [question.id]: {
        correct: !!res.correct, correct_answer: res.correct_answer, explanation: res.explanation, source: res.source ?? null, concept: res.concept ?? null } }));
      setShowExplanation(true);
    } catch (e) {
      toast.apiError(e, { onRetry: () => handleAnswer(option) });
    } finally {
      setChecking(false);
    }
  }, [quiz, checking, currentQ, quizId]);

  const handleNext = () => { setShowExplanation(false); setCurrentQ((c) => c + 1); };

  const handleRestart = () => {
    startNew();
    setQuiz(null); setTopic(""); setCurrentQ(0);
    setQuizId(null); setFeedback({}); setSummary(null);
    setAnswers({}); setShowExplanation(false); setFinished(false);
  };

  /** A new quiz of just the questions missed (no AI call): the same questions, options in a new order. */
  const handleRetryMissed = async () => {
    if (!quizId) return;
    setRetrying(true);
    try {
      const data = await retryMissedQuiz(quizId);
      startNew();
      setQuiz(data.content as QuizData);
      setQuizId(data.quiz_id);
      setTopic(data.topic);
      setFeedback({}); setAnswers({}); setCurrentQ(0); setShowExplanation(false); setFinished(false); setSummary(null);
    } catch (e) {
      toast.apiError(e);
    } finally { setRetrying(false); }
  };



  const toolbar = (title: string, subtitle: string, newQuiz?: boolean) => (
    <StudyToolbar title={title} subtitle={subtitle} historyLabel="Quiz history" historyOpen={showHistory}
      onToggleHistory={() => setShowHistory((v) => !v)} onNew={newQuiz ? handleRestart : undefined} newLabel="New quiz" />
  );

  const shell = (children: React.ReactNode) => (
    <div className="flex h-full overflow-hidden">
      {showHistory && (
        <HistoryPanel tool="quiz" documentId={documentId} onSelect={openQuiz}
          onNew={() => { handleRestart(); setShowHistory(false); }} onClose={() => setShowHistory(false)} />
      )}
      <div className="ws-pane flex flex-col flex-1 min-w-0 overflow-hidden">{children}</div>
    </div>
  );

  // ── SETUP ────────────────────────────────────────────────────────────────
  if (!quiz) {
    return shell(
      <>
        {toolbar("Quiz", "Test your understanding of your document")}
        <div className="flex-1 min-h-0 overflow-y-auto px-6 py-10">
          <div className="mx-auto w-full max-w-[72ch]">
            <div className="study-intro">
              <DeskObject kind="quiz" />
              <div>
                <h3>Quiz yourself</h3>
                <p>Name a topic from your PDF. Questions come one at a time, each with the page that answers it.</p>
              </div>
            </div>

            {loading && job && (
              <Writing what="a quiz" topic={job.label} startedAt={job.startedAt}
                steps={["Finding the passages about it in your PDFs…", "Writing the questions…", "Checking every answer against your PDFs…", "Shuffling the options…", "Almost done…"]} />
            )}
            <form hidden={loading} className="study-card space-y-5 mb-8" onSubmit={(e) => { e.preventDefault(); handleGenerate(); }}>
              <Input label="What topic would you like to be quizzed on?" value={topic} onChange={(e) => setTopic(e.target.value)}
                     placeholder="e.g. Machine learning basics, Chapter 5, Neural networks" />
              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                <Select label="Question type" value={qType} onChange={(e) => setQType(e.target.value)}>
                  <option value="MCQ">Multiple choice</option>
                  <option value="True/False">True/False</option>
                  <option value="Mixed">Mixed</option>
                </Select>
                <Select label="Difficulty" value={difficulty} onChange={(e) => setDifficulty(e.target.value)}
                  hint="Hard asks you to apply and compare, not just remember.">
                  <option value="mixed">Mixed (easy to hard)</option>
                  <option value="easy">Easy: key facts</option>
                  <option value="medium">Medium: understand and apply</option>
                  <option value="hard">Hard: analyse and compare</option>
                </Select>
                <CountField id="quiz-count" label="Questions" value={numQ} min={3} max={20} onChange={setNumQ}
                  fewerLabel="Fewer questions" moreLabel="More questions" />
              </div>
              <Button type="submit" variant="primary" block loading={loading} disabled={!topic.trim()}>
                {loading ? "Generating quiz…" : <><Zap size={16} aria-hidden="true" />Generate quiz</>}
              </Button>
            </form>
            <div hidden={loading}>
              <p className="study-suggest-label">Or start with a ready-made quiz:</p>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {QUIZ_SUGGESTIONS.map((s) => (
                  <button type="button" key={s.label} disabled={loading} onClick={() => handleGenerate(s.topic, s.type, s.num)} className="study-prompt">
                    <span className="text-ink-blue" aria-hidden="true">{s.icon}</span>
                    <span className="min-w-0 flex-1">{s.label}</span><span className="study-prompt__count">{s.num} questions</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </>,
    );
  }

  // ── REVIEW (after the last question) ─────────────────────────────────────
  if (isComplete) {
    return shell(
      <>
        {toolbar("Quiz complete", `${topic}, ${quiz.questions.length} ${quiz.questions.length === 1 ? "question" : "questions"}`)}
        <QuizReview topic={topic} questions={quiz.questions} answers={answers} verdict={feedbackFor} onNewQuiz={handleRestart}
          summary={summary} onRetryMissed={quizId && summary?.missed.length ? () => { void handleRetryMissed(); } : undefined} retrying={retrying} />
      </>,
    );
  }

  const q = quiz.questions[currentQ];
  return shell(
    <>
      {toolbar("Quiz", topic, true)}
      <QuizQuestionView
        key={q.id}
        index={currentQ}
        total={quiz.questions.length}
        question={q}
        picked={answers[q.id]}
        result={feedbackFor(q)}
        revealed={showExplanation}
        checking={checking}
        onAnswer={handleAnswer}
        onNext={handleNext}
      />
    </>,
  );
}
