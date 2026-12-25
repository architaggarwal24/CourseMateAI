"use client";

import DeskObject from "@/components/study/DeskObject";
import CountField from "@/components/study/CountField";
import AiLabel from "@/components/study/AiLabel";
import { useState, useCallback, useEffect, useMemo, useRef } from "react";
import { motion } from "motion/react";
import { SPRING } from "@/lib/motion";
import { ChevronLeft, ChevronRight, RotateCcw, Shuffle, CheckCircle2, XCircle, Repeat } from "@/components/ui/icons";
import HistoryPanel from "../history/HistoryPanel";
import StudyToolbar from "../study/StudyToolbar";
import Writing from "../study/Writing";
import { Badge, Button, ButtonLink, Card, Input, Meter } from "@/components/ui";
import { lockedPlan } from "@/lib/api";
import { fetchReviewDeck, generateFlashcards, reviewFlashcard, type ReviewCard } from "@/lib/study/tools";
import { addToReview } from "@/lib/study/review";
import { useReview } from "@/hooks/useReview";
import { ROUTES } from "@/lib/routes";
import { useDraft } from "@/lib/study/memory";
import { useToolSession } from "@/hooks/useToolSession";
import { toast } from "@/lib/toast";
import { useRewards } from "@/hooks/useRewards";
import type { Rewards } from "@/lib/game/reward-text";
import { useSwipe } from "@/hooks/useSwipe";
import { useKeys } from "@/hooks/useKeys";

interface Card {
  id: number;
  front: string;
  back: string;
  topic: string;
  difficulty: "easy" | "medium" | "hard";
}

type CardResult = "correct" | "wrong" | null;

interface SavedFlashcardSession {
  cards: Card[];
  results: Record<number, CardResult>;
  currentIndex: number;
  topic: string;
  /** Going through the missed cards again: only these (their ids). */
  round?: number[] | null;
  /** What finishing the deck pays (shown once, at the end). */
  rewards?: Rewards | null;
}

/** `documentId` is the workspace's active document (what the cards are about); `historyId` is just this saved deck. */
export default function FlashcardView({ documentId, restoreSessionId, initialTopic, startMissed = false }: {
  documentId?: string; restoreSessionId?: string;
  /** A topic to start from (the concept map's "Quick quiz" / "Flashcards" on one concept). */
  initialTopic?: string;
  /** Open on the questions missed in quizzes and the arena. */
  startMissed?: boolean;
}) {
  const [showHistory, setShowHistory] = useState(false);
  const celebrate = useRewards();
  const [topic, setTopic] = useDraft("flashcards", documentId, initialTopic);
  const [numCards, setNumCards] = useState(10);
  const [deck, setDeck] = useState<Card[]>([]);
  const [round, setRound] = useState<number[] | null>(null);
  const cards = useMemo(() => (round ? deck.filter((c) => round.includes(c.id)) : deck), [deck, round]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [results, setResults] = useState<Record<number, CardResult>>({});
  const [done, setDone] = useState(false);
  const [pendingRewards, setPendingRewards] = useState<Rewards | null>(null);

  const [addedToReview, setAddedToReview] = useState(false);
  const marking = useRef(false);
  const advanceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  /** Put a deck on the desk: a saved one where it was left, a new one from its first card. */
  const lay = useCallback((saved: Partial<SavedFlashcardSession> & { cards: Card[] }) => {
    setDeck(saved.cards);
    setRound(saved.round ?? null);
    setCurrentIndex(saved.currentIndex ?? 0);
    setResults(saved.results ?? {});
    setPendingRewards(saved.rewards ?? null);
    setFlipped(false);
    setDone(false);
    setAddedToReview(false);
    if (advanceTimer.current) clearTimeout(advanceTimer.current);          // a mark on the deck before doesn't move this one
    marking.current = false;
  }, []);
  const { id: historyId, open: openDeck, save, startNew, job, generating: loading, generate } = useToolSession<SavedFlashcardSession>("flashcards", documentId, restoreSessionId, (saved) => {
    if (!saved.cards?.length) return false;
    lay(saved);
    setTopic(saved.topic || "");
    setShowHistory(false);
    return true;
  });
  const sessionId = documentId ?? historyId;

  // Kept as it goes: it reopens here, on this card.
  useEffect(() => {
    if (!cards.length || !topic) return;
    save({ topic, preview: `${topic}, ${currentIndex + 1}/${cards.length}`, data: { cards: deck, round, results, currentIndex, topic, rewards: pendingRewards } });
  }, [results, currentIndex, cards.length, deck, round, topic, save, pendingRewards]);

  // Missed questions from the arena and quizzes, as a ready-made deck ("Study scrolls").
  const [reviewDeck, setReviewDeck] = useState<ReviewCard[]>([]);
  const [openMissed] = useState(startMissed);
  useEffect(() => {
    if (!documentId) return;
    let alive = true;
    fetchReviewDeck(documentId).then((found) => {
      if (!alive) return;
      setReviewDeck(found);
      if (openMissed) startReview(found);
    }).catch(() => { /* optional */ });
    return () => { alive = false; };
  }, [documentId]); // eslint-disable-line react-hooks/exhaustive-deps

  const startReview = (missed: ReviewCard[] = reviewDeck) => {
    if (!missed.length) return;
    startNew();
    setTopic("Missed questions");
    lay({ cards: missed.map((c, i) => ({
      id: i + 1, front: c.front, back: c.explanation ? `${c.back}\n\n${c.explanation}` : c.back,
      topic: c.concept, difficulty: c.difficulty === "easy" || c.difficulty === "hard" ? c.difficulty : "medium",
    })) });
  };

  const handleGenerate = () => {
    const wanted = topic.trim(), count = numCards;
    if (!wanted) { toast.error("Enter a topic first"); return; }
    generate(wanted, async () => {
      const made = await generateFlashcards(wanted, sessionId, count);
      if (!made?.cards?.length) return null;
      return { preview: `${wanted}, 1/${made.cards.length}`, topic: wanted,
        data: { cards: made.cards, results: {}, currentIndex: 0, topic: wanted, rewards: made.rewards?.ok ? made.rewards : null } };
    }, {
      nothing: "No flashcards generated. Make sure a PDF is uploaded.",
      ready: `Your flashcards on “${wanted}” are ready. Open Flashcards to study them.`,
      retry: handleGenerate,
    });
  };

  const flip = () => setFlipped((f) => !f);

  // Fire reward toast when deck is finished
  useEffect(() => {
    if (done && pendingRewards) {
      celebrate(pendingRewards);
      setPendingRewards(null);
    }
  }, [done, pendingRewards, celebrate]);

  // One mark per card: a swipe plus a click (or a double click) during the short advance must not count twice or skip.
  useEffect(() => () => { if (advanceTimer.current) clearTimeout(advanceTimer.current); }, []);
  const markResult = (result: "correct" | "wrong") => {
    const card = cards[currentIndex];
    if (!card || marking.current) return;
    marking.current = true;
    setResults((r) => ({ ...r, [card.id]: result }));
    if (sessionId) reviewFlashcard(sessionId, card.topic || topic, result === "correct", { front: card.front, back: card.back });
    const last = currentIndex >= cards.length - 1;
    advanceTimer.current = setTimeout(() => {
      marking.current = false;
      if (!last) {
        setCurrentIndex((i) => Math.min(i + 1, cards.length - 1));
        setFlipped(false);
        requestAnimationFrame(() => cardRef.current?.focus({ preventScroll: true }));   // focus stays on the deck
      } else {
        setDone(true);
      }
    }, 300);
  };

  const next = () => {
    if (marking.current) return;                                            // (the mark is moving on already)
    if (currentIndex < cards.length - 1) { setCurrentIndex((i) => i + 1); setFlipped(false); }
  };
  const prev = () => {
    if (marking.current) return;
    if (currentIndex > 0) { setCurrentIndex((i) => i - 1); setFlipped(false); }
  };

  const shuffle = useCallback(() => {
    setDeck((c) => c.toSorted(() => Math.random() - 0.5));
    setCurrentIndex(0); setFlipped(false); setResults({});
  }, []);

  const newTopic = () => { startNew(); lay({ cards: [] }); setTopic(""); };
  const restart = (only: number[] | null = null) => { setRound(only); setCurrentIndex(0); setFlipped(false); setResults({}); setDone(false); };

  const restartWrong = () => {
    const missed = cards.filter((c) => results[c.id] === "wrong").map((c) => c.id);
    if (missed.length) restart(missed);
  };

  // "Add deck to review": every card of this deck joins the spaced-repetition queue (ones already there stay as they are).
  const [adding, setAdding] = useState(false);
  const addDeckToReview = async () => {
    if (!sessionId || !cards.length || adding) return;
    setAdding(true);
    try {
      const r = await addToReview(sessionId, deck.map((c) => ({ front: c.front, back: c.back, concept: c.topic || topic })));
      useReview.getState().setStats(r.stats);
      setAddedToReview(true);
      toast.success(r.added ? `${r.added} ${r.added === 1 ? "card" : "cards"} added to your review queue` : "These cards are already in your review queue");
    } catch (e) {
      if (lockedPlan(e)) toast.info((e as Error).message); else toast.apiError(e);
    } finally {
      setAdding(false);
    }
  };
  useEffect(() => { if (done) void useReview.getState().load(); }, [done]);       // graded cards joined the queue

  const correct = Object.values(results).filter((r) => r === "correct").length;
  const wrong = Object.values(results).filter((r) => r === "wrong").length;
  const card = cards[currentIndex];
  const reviewing = cards.length > 0 && !done;

  const cardRef = useRef<HTMLDivElement>(null);
  // Swipe: the card follows the pointer horizontally, leans as it goes, and stamps "Got it" / "Missed" as it nears the edge.
  const swipe = useSwipe({ enabled: flipped, tilt: 14, onRight: () => markResult("correct"), onLeft: () => markResult("wrong") });
  useKeys(reviewing ? { Enter: flip, ArrowRight: next, ArrowLeft: prev } : {});

  const difficultyTone = { easy: "success", medium: "warning", hard: "danger" } as const;

  if (!cards.length) {
    return (
      <div className="flex h-full overflow-hidden">
        {showHistory && (
          <HistoryPanel
            tool="flashcards" documentId={documentId}
            onSelect={(id) => openDeck(id)}
            onNew={() => setShowHistory(false)}
            onClose={() => setShowHistory(false)}
          />
        )}
        <div className="ws-pane flex flex-col flex-1 min-w-0 overflow-hidden">
          <StudyToolbar title="Flashcards" subtitle="Practice cards from your document"
            historyLabel="Flashcard history" historyOpen={showHistory} onToggleHistory={() => setShowHistory((v) => !v)} />
          <div className="flex-1 min-h-0 overflow-y-auto px-6 py-10">
            <div className="mx-auto w-full max-w-[72ch]">
              <div className="study-intro">
                <DeskObject kind="flashcards" />
                <div>
                  <h3>Make flashcards</h3>
                  <p>Name a topic from your PDF, then flip through the cards: the ones you miss come back in Review.</p>
                </div>
              </div>
              {loading && job && (
                <Writing what="flashcards" topic={job.label} startedAt={job.startedAt}
                    steps={["Finding the passages about it in your PDFs…", "Picking what's worth remembering…", "Writing the cards…", "Almost done…"]} />
              )}
              <form hidden={loading} className="study-card space-y-5" onSubmit={(e) => { e.preventDefault(); handleGenerate(); }}>
                <Input label="Topic" value={topic} onChange={(e) => setTopic(e.target.value)}
                       placeholder="e.g. Machine learning, The French Revolution" />
                <CountField id="card-count" label="Cards" value={numCards} min={5} max={30} onChange={setNumCards}
                  fewerLabel="Fewer cards" moreLabel="More cards" />
                <Button type="submit" variant="primary" block loading={loading} disabled={!topic.trim()}>
                  {loading ? "Generating cards…" : <>Generate {numCards} cards</>}
                </Button>
              </form>
              {reviewDeck.length > 0 && !loading && (
                <div className="mt-6">
                  <p className="study-suggest-label">Or review what you got wrong:</p>
                  <button type="button" className="study-prompt" onClick={() => startReview()}>
                    <RotateCcw size={16} aria-hidden="true" />Review {reviewDeck.length} missed {reviewDeck.length === 1 ? "question" : "questions"} from quizzes and the arena
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (done) {
    const accuracy = Math.round((correct / cards.length) * 100);
    return (
      <div className="ws-pane flex flex-col h-full overflow-y-auto px-6 py-10">
        <div className="mx-auto w-full max-w-[72ch]">
          <h2 className="text-2xl font-semibold text-fg mb-1">Session complete</h2>
          <p className="text-fg-muted mb-6">You went through all {cards.length} cards.</p>

          <dl className="grid grid-cols-3 gap-3 mb-8">
            <Card pad="sm"><dd className="m-0 text-2xl font-semibold text-fg">{accuracy}%</dd><dt className="text-xs text-fg-muted mt-1">Accuracy</dt></Card>
            <Card pad="sm" tone="success"><dd className="m-0 text-2xl font-semibold text-fg">{correct}</dd><dt className="text-xs text-fg-muted mt-1">Got it</dt></Card>
            <Card pad="sm" tone={wrong > 0 ? "danger" : "default"}><dd className="m-0 text-2xl font-semibold text-fg">{wrong}</dd><dt className="text-xs text-fg-muted mt-1">Missed</dt></Card>
          </dl>

          <div className="flex flex-col gap-3">
            {wrong > 0 && <Button variant="primary" block onClick={restartWrong}>Review {wrong} missed {wrong === 1 ? "card" : "cards"}</Button>}
            <Button variant={wrong > 0 ? "secondary" : "primary"} block onClick={() => restart()}><RotateCcw size={16} aria-hidden="true" />Restart all</Button>
            {addedToReview
              ? <ButtonLink block href={ROUTES.studyTab("review", undefined, documentId)}><Repeat size={16} aria-hidden="true" />Open your review queue</ButtonLink>
              : <Button block onClick={() => void addDeckToReview()} loading={adding}><Repeat size={16} aria-hidden="true" />Add deck to review</Button>}
            <Button block onClick={newTopic}>New topic</Button>
          </div>
        </div>
      </div>
    );
  }

  const cardResult = results[card.id];

  return (
    <div className="flex h-full overflow-hidden">
      <div className="ws-pane flex flex-col flex-1 min-w-0 overflow-hidden">
        <StudyToolbar title="Flashcards" subtitle={topic} onNew={newTopic} newLabel="New topic">
          <Button size="sm" icon onClick={shuffle} aria-label="Shuffle" title="Shuffle"><Shuffle size={16} /></Button>
          <Button size="sm" icon onClick={() => restart()} aria-label="Restart" title="Restart"><RotateCcw size={16} /></Button>
          <Button size="sm" icon onClick={() => void addDeckToReview()} loading={adding} disabled={addedToReview}
                  aria-label="Add deck to review" title={addedToReview ? "In your review queue" : "Add deck to review"}><Repeat size={16} /></Button>
        </StudyToolbar>

        <Meter label="Deck progress" value={currentIndex + 1} max={cards.length}
               valueText={`Card ${currentIndex + 1} of ${cards.length}`} className="mx-6 shrink-0" />

        <div className="mx-auto flex w-full max-w-[72ch] shrink-0 items-center justify-between px-6 py-2 text-sm text-fg-muted">
          <span className="inline-flex items-center gap-1.5 text-fg-2"><CheckCircle2 size={14} className="text-ink-green" aria-hidden="true" />Got it: {correct}</span>
          <span>Card {currentIndex + 1} of {cards.length}</span>
          <span className="inline-flex items-center gap-1.5 text-fg-2"><XCircle size={14} className="text-ink-red" aria-hidden="true" />Missed: {wrong}</span>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto px-6 pb-6">
          <div className="mx-auto flex w-full max-w-[72ch] flex-col items-center">
            {/* The card: one focusable control; Space / Enter / click turn it over. Once the answer shows it can be
                flung right ("got it") or left ("missed it") - the buttons below do the same. */}
            <motion.div
              ref={cardRef} role="button" tabIndex={0} onClick={() => { if (!swipe.wasDrag()) flip(); }}
              aria-pressed={flipped}
              aria-label={flipped ? `Answer: ${card.back}. Press Space to see the question` : `Question: ${card.front}. Press Space to reveal the answer`}
              className="fc-stage cursor-pointer select-none rounded-[var(--radius-xl)] touch-pan-y"
              {...swipe.props} style={swipe.style}
              initial={{ opacity: 0, y: 24, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }}
              key={card.id}
              transition={SPRING.card}
            >
              <motion.div className="fc-card" animate={{ rotateY: flipped ? 180 : 0 }}
                          transition={SPRING.flip}>
                <div aria-hidden={flipped} className="fc-face" data-result={cardResult}>
                  <div className="fc-meta mb-4">Question: <kbd className="kbd">Space</kbd> to reveal</div>
                  <p className="text-center text-2xl font-semibold leading-[1.5] tracking-tight text-fg">{card.front}</p>
                  <div className="mt-6 flex items-center gap-3 text-xs text-fg-muted">
                    <Badge tone={difficultyTone[card.difficulty] ?? "neutral"}>{card.difficulty}</Badge>
                    {card.topic && <span>{card.topic}</span>}
                  </div>
                  {cardResult && (
                    <div className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-fg">
                      {cardResult === "correct"
                        ? <><CheckCircle2 size={16} className="text-ink-green" aria-hidden="true" />Got it</>
                        : <><XCircle size={16} className="text-ink-red" aria-hidden="true" />Missed</>}
                    </div>
                  )}
                </div>
                <div aria-hidden={!flipped} className="fc-face fc-face--back">
                  <motion.span className="fc-stamp fc-stamp--yes" style={{ opacity: swipe.right }} aria-hidden="true">Know it</motion.span>
                  <motion.span className="fc-stamp fc-stamp--no" style={{ opacity: swipe.left }} aria-hidden="true">Again</motion.span>
                  <div className="fc-meta mb-4">Answer: drag → got it, ← missed</div>
                  <p className="text-center text-lg leading-[1.65] text-fg whitespace-pre-line">{card.back}</p>
                </div>
              </motion.div>
            </motion.div>

            {/* Mark the card: only once the answer is showing (invisible = out of the Tab order too) */}
            <div className={`mt-6 flex gap-3 ${flipped ? "" : "invisible"}`}>
              <Button variant="danger" onClick={() => markResult("wrong")}><XCircle size={18} aria-hidden="true" />Missed it</Button>
              <Button variant="primary" onClick={() => markResult("correct")}><CheckCircle2 size={18} aria-hidden="true" />Got it</Button>
            </div>

            <div className="mt-4 flex items-center gap-4">
              <Button size="sm" icon onClick={prev} disabled={currentIndex === 0} aria-label="Previous card"><ChevronLeft size={20} /></Button>
              <span className="text-xs text-fg-muted">Space flips, ← → change card</span>
              <Button size="sm" icon onClick={next} disabled={currentIndex === cards.length - 1} aria-label="Next card"><ChevronRight size={20} /></Button>
            </div>
            <AiLabel what="cards" />
          </div>
        </div>
      </div>
    </div>
  );
}
