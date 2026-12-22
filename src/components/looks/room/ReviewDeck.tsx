"use client";

import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import Link from "next/link";
import { reducedMotion } from "@/components/fx/motion";
import { useReview } from "@/hooks/useReview";
import { useReviewSession } from "@/hooks/useReviewSession";
import { shortcutBlocked } from "@/lib/keys";
import { ROUTES } from "@/lib/routes";
import { deskSound } from "@/lib/sound/desk";
import { nextDueText, RATINGS, spellInterval, type Rating } from "@/lib/study/review";
import { Stamp } from "./art";
import { Paper } from "./Room";

/** Each grade's ink, by rating. */
const INK: Record<Rating, string> = { 1: "var(--lamp-red-ink)", 2: "var(--lamp-ochre)", 3: "var(--lamp-green)", 4: "var(--lamp-blue)" };
const plural = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;

/** The browser's own animation, or nothing under reduced motion. Resolves when it ends. */
function move(el: Element | null | undefined, frames: Keyframe[], opts: KeyframeAnimationOptions): Promise<unknown> {
  if (!el || typeof el.animate !== "function" || reducedMotion()) return Promise.resolve();
  return el.animate(frames, { easing: "cubic-bezier(.4,0,.3,1)", ...opts }).finished.catch(() => {});
}
const pause = (ms: number) => new Promise((r) => setTimeout(r, reducedMotion() ? 0 : ms));

function Card({ title, under = 0, busy, children }: { title: string; under?: number; busy?: boolean; children: ReactNode }) {
  return (
    <div className="room-deck">
      {under > 1 && <span className="room-deck__under room-deck__under--2" aria-hidden="true" />}
      {under > 0 && <span className="room-deck__under" aria-hidden="true" />}
      <Paper className="room-card" sheet="room-card__sheet" tilt={-1} aria-labelledby="room-review" aria-busy={busy || undefined} data-lamp-rest="">
        <h2 id="room-review" className="room-meta">{title}</h2>
        {children}
      </Paper>
    </div>
  );
}

const Waiting = () => (
  <Card title="Review" busy>
    <span className="sr-only" role="status">Loading your review</span>
    <span className="room-lines" aria-hidden="true"><i /><i /><i /></span>
  </Card>
);

/**
 * The day's review, on the desk: the first due card, turned over and stamped right here (the same queue, grades and
 * rewards as the Review screen: useReviewSession). Whole sittings, removing a card and one document's cards stay there.
 */
export default function ReviewDeck() {
  const stats = useReview((s) => s.stats);
  const [live, setLive] = useState(false);
  const [late, setLate] = useState(false);
  const due = stats && !stats.locked ? stats.due : 0;
  // once dealt, the deck stays until its last card is done (the count reaches zero before the last card has left)
  useEffect(() => { if (due > 0) setLive(true); }, [due]);
  useEffect(() => { if (stats) { setLate(false); return; } const t = setTimeout(() => setLate(true), 8000); return () => clearTimeout(t); }, [stats]);

  if (live || due > 0) return <Dealt />;
  if (!stats) {
    if (!late) return <Waiting />;
    return (
      <Card title="Review">
        <p className="room-q">Your review didn&apos;t load</p>
        <p className="room-p">Check your connection, then try again.</p>
        <div className="room-row room-card__foot"><button type="button" className="room-btn" onClick={() => { setLate(false); void useReview.getState().load(); }}>Try again</button></div>
      </Card>
    );
  }
  if (stats.locked) {
    return (
      <Card title="Review">
        <p className="room-q">Remember it on exam day</p>
        <p className="room-p">Spaced review brings back what you got wrong, just before you forget it.</p>
        <div className="room-row room-card__foot"><Link href={ROUTES.accountUsage} className="room-btn">See plans</Link></div>
      </Card>
    );
  }
  return <Finished reviewed={stats.reviewed_today ?? 0} next={stats.next_due_at} total={stats.total ?? 0} />;
}

function Finished({ reviewed, next, total, tally }: { reviewed: number; next?: string | null; total: number; tally?: string }) {
  const when = nextDueText(next);
  const empty = !total && !reviewed;
  return (
    <Card title="Review">
      <p className="room-q">{empty ? "Nothing to review yet" : "You're done for today"}</p>
      <p className="room-p">
        {empty ? "Cards join on their own: flashcards you grade, and every quiz, exam or arena question you miss."
          : `${tally ?? (reviewed ? `${plural(reviewed, "card")} reviewed.` : "Nothing is due.")}${when ? (when === "now" ? " Another one is ready." : ` The next one comes back ${when}.`) : ""}`}
      </p>
      <div className="room-row room-card__foot">
        <Link href={empty ? ROUTES.studyTab("flashcards") : ROUTES.study} className="room-btn">{empty ? "Make flashcards" : "Study something new"}</Link>
      </div>
    </Card>
  );
}

function Dealt() {
  const stats = useReview((s) => s.stats);
  const box = useRef<HTMLDivElement>(null);
  const card = () => box.current?.querySelector<HTMLElement>(".room-card") ?? null;
  const { phase, item, revealed, busy, done, load, reveal, grade } = useReviewSession();
  const [stamped, setStamped] = useState<Rating | null>(null);
  const [tally, setTally] = useState<Record<Rating, number>>({ 1: 0, 2: 0, 3: 0, 4: 0 });
  const turning = useRef(false), moveFocus = useRef(false);

  // the next card arrives, and takes the focus if the last one had it
  useLayoutEffect(() => {
    if (!item || !done) return;
    void move(card(), [{ transform: "translateY(22px) scale(.97)" }, { transform: "none" }], { duration: 240, easing: "cubic-bezier(.3,1.5,.5,1)" });
  }, [item, done]);
  useEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    box.current?.querySelector<HTMLElement>(".room-card__foot button, .room-card__foot a")?.focus({ preventScroll: true });
  }, [item, phase]);

  const turn = async () => {
    if (revealed || turning.current || !item) return;
    turning.current = true;
    deskSound("paper");
    await move(card(), [{ transform: "perspective(1300px) rotateY(0)" }, { transform: "perspective(1300px) rotateY(-88deg)" }], { duration: 150, easing: "ease-in", fill: "forwards" });
    reveal();
    turning.current = false;
  };
  useLayoutEffect(() => {
    if (!revealed) return;
    const el = card();
    el?.getAnimations?.().forEach((a) => a.cancel());
    void move(el, [{ transform: "perspective(1300px) rotateY(88deg)" }, { transform: "perspective(1300px) rotateY(0)" }], { duration: 240, easing: "cubic-bezier(.2,.8,.2,1)" });
    box.current?.querySelector<HTMLElement>('[data-rating="3"]')?.focus({ preventScroll: true });
    // on a phone the stamps can lie under the dock: bring them up (the scroller keeps clear of it)
    box.current?.querySelector(".room-stamps")?.scrollIntoView?.({ block: "nearest", behavior: reducedMotion() ? "auto" : "smooth" });
  }, [revealed]);

  /** The stamp flies to the card's corner and lands, you read the mark, the card slides away. */
  const stamp = async (r: Rating) => {
    const el = card(), handle = box.current?.querySelector(`[data-rating="${r}"] svg`);
    let dx = 0, dy = 0;
    if (el && handle) {
      const a = handle.getBoundingClientRect(), b = el.getBoundingClientRect();
      dx = b.right - b.width * 0.2 - a.left - a.width / 2; dy = b.top + b.height * 0.24 - a.top;
      await move(handle, [
        { transform: "none", easing: "cubic-bezier(.3,0,.6,1)" },
        { transform: `translate(${dx * 0.62}px,${dy - 40}px) scale(1.25)`, offset: 0.7, easing: "cubic-bezier(.6,0,1,.6)" },
        { transform: `translate(${dx}px,${dy}px) scale(1.12)` },
      ], { duration: 250, fill: "forwards" });
    }
    deskSound("stamp");
    setStamped(r);
    void move(el, [{ transform: "none" }, { transform: "translateY(5px) scale(.992)" }, { transform: "none" }], { duration: 110 });
    void move(handle, [{ transform: `translate(${dx}px,${dy}px) scale(1.12)` }, { transform: `translate(${dx * 0.9}px,${dy - 46}px) scale(1.15)`, opacity: 0 }], { duration: 110, fill: "forwards" });
    await pause(310);
    deskSound("paper");
    const way = { 1: -1, 2: -0.6, 3: 0.6, 4: 1 }[r];
    await move(el, [{ transform: "none", opacity: 1 }, { transform: `translate(${way * 520}px,${r < 3 ? 150 : -170}px) rotate(${way * 16}deg)`, opacity: 0 }], { duration: 240, easing: "cubic-bezier(.7,0,.84,0)", fill: "forwards" });
  };
  const choose = async (r: Rating) => {
    if (!revealed || busy || stamped) return;
    moveFocus.current = !!box.current?.contains(document.activeElement);
    const last = (stats?.due ?? 0) <= 1;
    const saved = await grade(r, stamp(r));
    setStamped(null);
    if (saved) { setTally((t) => ({ ...t, [r]: t[r] + 1 })); if (last) deskSound("done"); return; }
    // not saved: the card comes back as it was (the reason is in the toast)
    box.current?.querySelectorAll(".room-card, .room-stamps svg").forEach((el) => el.getAnimations().forEach((a) => a.cancel()));
    void move(card(), [{ transform: "translateX(40px)", opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 240, easing: "cubic-bezier(.2,.8,.2,1)" });
  };

  // 1 to 4 stamp the card once its answer shows, wherever the focus is on the page (never while typing)
  const live = useRef(choose);
  live.current = choose;
  useEffect(() => {
    if (!revealed) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      const r = RATINGS.find((x) => x.key === e.key);
      if (r && !shortcutBlocked(e)) { e.preventDefault(); void live.current(r.rating); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [revealed]);
  // the stamps are a row: the arrow keys walk along it
  const walk = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    const all = [...e.currentTarget.querySelectorAll("button")], i = all.indexOf(document.activeElement as HTMLButtonElement);
    if (!step || i < 0) return;
    e.preventDefault();
    all[(i + step + all.length) % all.length].focus();
  };

  if (phase === "error") {
    return (
      <Card title="Review">
        <p className="room-q">Your cards didn&apos;t load</p>
        <p className="room-p">Check your connection, then try again.</p>
        <div className="room-row room-card__foot"><button type="button" className="room-btn" onClick={() => void load()}>Try again</button></div>
      </Card>
    );
  }
  if (phase === "done" || phase === "empty" || phase === "locked") {
    const parts = RATINGS.filter((r) => tally[r.rating]).map((r) => `${tally[r.rating]} ${r.label}`);
    return (
      <div ref={box}>
        <Finished reviewed={stats?.reviewed_today ?? done} next={stats?.next_due_at} total={stats?.total ?? 0} tally={parts.length ? `${plural(done, "card")} stamped: ${parts.join(", ")}.` : undefined} />
      </div>
    );
  }
  if (!item) return <Waiting />;

  const left = Math.max(1, stats?.due ?? 1);
  const size = item.front.length > 220 ? "long" : item.front.length > 90 ? "mid" : undefined;
  return (
    <div ref={box} data-testid="desk-review">
      <Card key={`${item.id}-${item.reps}`} title={`Review, ${plural(left, "card")} due`} under={left - 1}>
        {item.document?.name && <p className="room-card__from" title={item.document.name}>From {item.document.name}</p>}
        <p className="room-q" data-size={size}>{item.front}</p>
        {revealed ? (
          <>
            <div className="room-card__answer" role="status">
              <p className="room-a">{item.back}</p>
              {item.explanation && <p className="room-p">{item.explanation}</p>}
            </div>
            <div className="room-stamps room-card__foot" role="group" aria-label="How well did you know it?" onKeyDown={walk}>
              {RATINGS.map((r) => (
                <button key={r.rating} type="button" className="room-stamp" data-rating={r.rating} data-used={stamped === r.rating || undefined} aria-keyshortcuts={r.key}
                  aria-disabled={busy || undefined} title={r.hint} onClick={() => void choose(r.rating)}>
                  <Stamp color={INK[r.rating]} />
                  <span className="room-stamp__name">{r.label}</span>
                  <span className="room-stamp__when">{item.intervals ? spellInterval(item.intervals[String(r.rating)] ?? 0) : r.hint}</span>
                </button>
              ))}
            </div>
          </>
        ) : (
          <div className="room-row room-card__foot">
            <button type="button" className="room-btn" onClick={() => void turn()}>Show answer</button>
            <Link href={ROUTES.studyTab("review")} className="room-link">Open Review</Link>
          </div>
        )}
        {/* the same as Show answer, for a hand that takes the corner */}
        {!revealed && <button type="button" className="room-peel" onClick={() => void turn()} tabIndex={-1} aria-hidden="true" />}
        {stamped && <span className="room-mark" style={{ color: INK[stamped] }} aria-hidden="true">{RATINGS.find((r) => r.rating === stamped)!.label}</span>}
      </Card>
    </div>
  );
}
