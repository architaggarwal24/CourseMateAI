"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import { motion, useMotionValue, useTransform } from "motion/react";
import { SPRING } from "@/components/fx/motion";
import { CalendarClock, CheckCircle2, FileText, Layers, Lightbulb, Repeat, Trash2 } from "@/components/ui/icons";
import { useRoomKit } from "@/components/looks/kit";
import StudyToolbar from "@/components/study/StudyToolbar";
import UpgradeCard from "@/components/study/UpgradeCard";
import { Badge, Button, ButtonLink, Card, EmptyState, Meter, Skeleton } from "@/components/ui";
import { useReview } from "@/hooks/useReview";
import { useReviewSession } from "@/hooks/useReviewSession";
import { shortcutBlocked } from "@/lib/keys";
import { ROUTES } from "@/lib/routes";
import { RATINGS, SOURCE_LABEL, formatInterval, isLeech, leechQuestion, nextDueText, type Rating } from "@/lib/study/review";
import "./review.css";

const STATE_LABEL: Record<string, string> = { new: "New", learning: "Learning", review: "Review", relearning: "Relearning" };

/**
 * The daily review (Phase 3 Stage 3A): one spaced-repetition queue of flashcards, study scrolls (missed arena
 * questions) and quiz / exam mistakes, scheduled by FSRS on the server. Keyboard first: Space shows the answer,
 * 1-4 grade it (Again, Hard, Good, Easy - each button says when the card comes back). On a phone: tap to reveal,
 * then swipe right for Good, left for Again.
 */
export default function ReviewView({ documentId }: { documentId?: string }) {
  const stats = useReview((s) => s.stats);
  const [thisDocOnly, setThisDocOnly] = useState(false);
  const cardRef = useRef<HTMLElement>(null);
  const { phase, items, item, revealed, busy, done, lockInfo, load, reveal, grade: save, remove } = useReviewSession({
    scope: thisDocOnly ? documentId : undefined,
    onAdvance: () => requestAnimationFrame(() => cardRef.current?.focus({ preventScroll: true })),
  });
  // In a room look the grade is a rubber stamp: it lands on the card and the card slides away while the grade is saved.
  const kit = useRoomKit(), screen = useRef<HTMLDivElement>(null);
  const [stamped, setStamped] = useState<Rating | null>(null);
  const grade = async (r: Rating) => {
    if (!kit || !revealed || busy || stamped) { if (!kit) await save(r); return; }
    const saved = await save(r, kit.stampCard(cardRef.current, screen.current?.querySelector(`[data-rating="${r}"] svg`), r, () => setStamped(r)));
    setStamped(null);
    if (!saved) kit.unstamp(screen.current);
  };
  useLayoutEffect(() => { kit?.unstamp(screen.current); }, [item, kit]);       // the next card may be the same element
  // Keyboard first: the card takes the focus when the review starts (so Space is the card's, not the tab link's).
  useEffect(() => { if (phase === "reviewing") cardRef.current?.focus({ preventScroll: true }); }, [phase]);

  // On a phone a long answer (or the line under a card that keeps being forgotten) pushes the grades off the screen:
  // once the answer shows, they are brought back into view.
  useEffect(() => {
    if (revealed) screen.current?.querySelector('[role="group"][aria-label="How well did you know it?"]')?.scrollIntoView?.({ block: "nearest" });
  }, [revealed, item]);

  // Keyboard: Space / Enter reveal; 1-4 grade once the answer shows.
  const live = useRef({ reveal, grade, revealed, phase });
  live.current = { reveal, grade, revealed, phase };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const l = live.current;
      if (l.phase !== "reviewing" || shortcutBlocked(e)) return;
      const t = e.target as HTMLElement | null;
      if ((e.key === " " || e.key === "Enter") && !l.revealed) {
        if (t && t !== cardRef.current && /^(BUTTON|A|SUMMARY)$/.test(t.tagName)) return;
        e.preventDefault();
        l.reveal();
        return;
      }
      const r = RATINGS.find((x) => x.key === e.key);
      if (r && l.revealed) { e.preventDefault(); void l.grade(r.rating); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Swipe (after reveal): right = Good, left = Again.
  const dragX = useMotionValue(0);
  const rotate = useTransform(dragX, [-240, 240], [-10, 10]);
  const goodOpacity = useTransform(dragX, [20, 120], [0, 1]);
  const againOpacity = useTransform(dragX, [-120, -20], [1, 0]);
  const dragged = useRef(false);

  const subtitle = stats
    ? `${stats.due} due${stats.reviewed_today ? `, ${stats.reviewed_today} reviewed today` : ""}`
    : "Spaced repetition across your documents";
  const toolbar = (
    <StudyToolbar title="Review" subtitle={subtitle}>
      {documentId && phase !== "locked" && (
        <Button size="sm" pressed={thisDocOnly} onClick={() => setThisDocOnly((v) => !v)}
                title="Review only this document's cards">
          <FileText size={15} aria-hidden="true" />This document
        </Button>
      )}
    </StudyToolbar>
  );

  const frame = (body: React.ReactNode) => (
    <div className="ws-pane flex flex-col h-full overflow-hidden">
      {toolbar}
      {/* focusable, so a keyboard can scroll it on a small screen even when it holds no control */}
      <div className="flex-1 min-h-0 overflow-y-auto px-6 py-8" tabIndex={0} role="region" aria-label="Review">
        <div className="mx-auto w-full max-w-[72ch]">{body}</div>
      </div>
    </div>
  );

  if (phase === "loading") {
    return frame(<div aria-busy="true" aria-label="Loading your review queue"><Skeleton className="h-[320px] w-full rounded-[var(--radius-xl)]" /></div>);
  }
  if (phase === "locked") {
    return frame(
      <UpgradeCard feature="Spaced-repetition review" plan={lockInfo?.plan ?? "Scholar"}
                   description="One daily queue of your flashcards, missed arena questions and quiz mistakes, scheduled so you review each one just before you would forget it.">
        <ButtonLink href={ROUTES.studyTab("flashcards", undefined, documentId)} size="sm"><Layers size={15} aria-hidden="true" />Practise flashcards</ButtonLink>
      </UpgradeCard>,
    );
  }
  if (phase === "error") {
    return frame(<EmptyState icon={<Repeat size={30} />} title="The review queue didn't load"
                             action={<Button variant="primary" onClick={() => void load()}>Try again</Button>} />);
  }
  if (phase === "empty") {
    return frame(
      <EmptyState icon={<Repeat size={30} />} title="Your review queue is empty"
        description="Cards join it on their own: every flashcard you grade, every arena question you miss (study scrolls) and every quiz or exam mistake. Then they come back right before you'd forget them."
        action={<ButtonLink variant="primary" href={ROUTES.studyTab("flashcards", undefined, documentId)}><Layers size={16} aria-hidden="true" />Make flashcards</ButtonLink>} />,
    );
  }
  if (phase === "done" || !item) {
    const next = nextDueText(stats?.next_due_at);
    return frame(
      <section className="review-done" aria-labelledby="review-done-title">
        <span className="review-done__icon" aria-hidden="true"><CheckCircle2 size={30} /></span>
        <h3 id="review-done-title">All caught up</h3>
        <p>{done ? `You reviewed ${done} ${done === 1 ? "card" : "cards"} this session.` : "Nothing is due right now."}
          {next && <> Next card {next}.</>}</p>
        <dl className="review-done__stats">
          <Card pad="sm"><dd>{stats?.reviewed_today ?? 0}</dd><dt>Reviewed today</dt></Card>
          <Card pad="sm"><dd>{stats?.total ?? 0}</dd><dt>Cards in your queue</dt></Card>
          <Card pad="sm"><dd>{stats?.new_waiting ?? 0}</dd><dt>New, waiting</dt></Card>
        </dl>
        {!!stats?.new_waiting && !stats.new_left_today && (
          <p className="review-done__note">You've met today's limit of new cards. More tomorrow.</p>
        )}
      </section>,
    );
  }

  const sourceLabel = SOURCE_LABEL[item.source] ?? item.source;
  return (
    <div ref={screen} className="ws-pane flex flex-col h-full overflow-hidden">
      {toolbar}
      <Meter label="Review progress" value={done} max={done + (stats?.due ?? items.length)}
             valueText={`${done} reviewed, ${stats?.due ?? items.length} to go`} className="mx-6 shrink-0" />
      <div className="flex-1 min-h-0 overflow-y-auto px-6 py-6">
        <div className="mx-auto flex w-full max-w-[72ch] flex-col items-center">
          <motion.section
            ref={cardRef} key={item.id} tabIndex={-1} style={{ x: dragX, rotate, outline: "none" }} data-testid="review-card" data-revealed={revealed || undefined}
            aria-label={`Review card ${done + 1}`} aria-live="polite"
            onClick={() => { if (!dragged.current) reveal(); }}
            className="review-card touch-pan-y"
            drag={revealed && !busy ? "x" : false} dragSnapToOrigin dragElastic={0.6}
            onDragStart={() => { dragged.current = true; }}
            onDragEnd={(_, info) => {
              setTimeout(() => { dragged.current = false; }, 0);
              if (info.offset.x > 120) void grade(3);
              else if (info.offset.x < -120) void grade(1);
            }}
            initial={{ opacity: 0, y: 18, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={SPRING.card}
          >
            <motion.span className="review-stamp review-stamp--good" style={{ opacity: goodOpacity }} aria-hidden="true">Good</motion.span>
            <motion.span className="review-stamp review-stamp--again" style={{ opacity: againOpacity }} aria-hidden="true">Again</motion.span>
            <div className="review-card__meta">
              <Badge tone={item.state === "new" ? "accent" : item.state === "review" ? "success" : "warning"}>{STATE_LABEL[item.state] ?? item.state}</Badge>
              <span>{sourceLabel}</span>
              {item.concept && <span>{item.concept}</span>}
              {item.document?.name && <span className="review-card__doc" title={item.document.name}>{item.document.name}</span>}
            </div>
            <p className="review-card__front">{item.front}</p>
            {revealed ? (
              <div className="review-card__back">
                <p className="review-card__answer">{item.back}</p>
                {item.explanation && <p className="review-card__why">{item.explanation}</p>}
              </div>
            ) : (
              <p className="review-card__hint"><kbd className="kbd">Space</kbd> or tap to show the answer</p>
            )}
            {kit && stamped && <kit.Mark rating={stamped} />}
          </motion.section>

          {/* a card that keeps being forgotten: said under the answer, before the grades, where a phone still shows it */}
          {revealed && isLeech(item) && (
            <p className="review-leech" role="note">
              <Lightbulb size={16} aria-hidden="true" />
              <span>Forgotten {item.lapses} times.</span>
              {item.document?.session_id && <Link href={ROUTES.studyAsk(item.document.session_id, leechQuestion(item))} className="review-leech__ask">Ask your tutor to explain it another way</Link>}
            </p>
          )}

          {revealed && kit ? <kit.Stamps item={item} busy={busy} used={stamped} onStamp={(r) => void grade(r)} /> : revealed ? (
            <div className="review-grades" role="group" aria-label="How well did you know it?">
              {RATINGS.map((r) => (
                <Button key={r.rating} variant={r.rating === 3 ? "primary" : r.rating === 1 ? "danger" : "secondary"}
                        className="review-grade" data-rating={r.rating} disabled={busy} aria-keyshortcuts={r.key}
                        title={r.hint} onClick={() => void grade(r.rating)}>
                  <span className="review-grade__label">{r.label}</span>
                  <span className="review-grade__when">{item.intervals ? formatInterval(item.intervals[String(r.rating)] ?? 0) : r.hint}</span>
                  <kbd className="kbd review-grade__key" aria-hidden="true">{r.key}</kbd>
                </Button>
              ))}
            </div>
          ) : (
            <Button variant="primary" className="mt-6" onClick={() => { kit?.deskSound("paper"); reveal(); }} aria-keyshortcuts="Space">Show answer</Button>
          )}

          <div className="mt-5 flex items-center gap-3 text-xs text-fg-muted">
            <CalendarClock size={14} aria-hidden="true" />
            <span>{revealed ? "1-4 grade, swipe → Good, ← Again" : "Space shows the answer"}</span>
            <Button size="sm" variant="ghost" onClick={remove} disabled={busy} title="Remove this card from your review queue (you can undo it)">
              <Trash2 size={14} aria-hidden="true" />Remove
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
