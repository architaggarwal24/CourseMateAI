"use client";

// The landing page's scroll story ("How it works"): one page of a PDF becomes an answer with its page, a quiz, a set
// of flashcards, and then, through a portal, a boss fight in the Hero area's pixel world. The steps are ordinary text
// that scrolls; the picture beside them (on phones, above them) stays put and changes to match the step being read.
// Only the step number changes on scroll (an IntersectionObserver, no work per frame); CSS moves the pieces, and
// under reduced motion or Lite mode they swap without moving. The picture is decorative: the steps carry the words.
import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { CheckCircle2, Layers, MessageSquare, Sparkles, Swords } from "@/components/ui/icons";
import ThemeScope from "@/components/ui/ThemeScope";
import { useLiteMode } from "@/hooks/useLiteMode";
import { useReducedMotion } from "@/hooks/useReducedMotion";

// The pixel fighters (canvas and sprite data) load only once the story nears its last step.
const StoryFight = dynamic(() => import("./StoryFight"), { ssr: false });

export const STORY_STEPS = [
  { key: "read", label: "Read", icon: <Sparkles size={14} />, title: "Drop in a chapter",
    text: "Lecture slides, a textbook chapter, last year's paper. CourseMateAI reads every page and marks what matters." },
  { key: "ask", label: "Ask", icon: <MessageSquare size={14} />, title: "Ask it anything",
    text: "Answers come from your PDF, with the page beside each point. If your notes don't cover it, it tells you instead of guessing." },
  { key: "quiz", label: "Quiz", icon: <CheckCircle2 size={14} />, title: "Then it asks you",
    text: "Quizzes built from your own material. Every answer is explained, with the page to read again." },
  { key: "remember", label: "Remember", icon: <Layers size={14} />, title: "Cards come back on time",
    text: "Flashcards return just before you'd forget them. Ten minutes a day keeps a whole course fresh." },
  { key: "fight", label: "Fight", icon: <Swords size={14} />, title: "Then step through the portal",
    text: "In the Hero area every right answer is a hit on a creature from myth. Your study streak becomes a pixel adventure." },
] as const;

/**
 * The step whose text crosses the reading line is the current one: a band just below the middle of the screen, or on
 * phones (where the picture covers the top half) a band near the bottom, so a step is current while its words show.
 */
export const READING_LINE = { wide: "-50% 0px -40% 0px", phone: "-80% 0px -10% 0px" };
const PHONE = "(max-width: 899.98px)";

export default function Story() {
  const root = useRef<HTMLDivElement>(null);
  const [step, setStep] = useState(1);
  const [near, setNear] = useState(false);      // close to the fight: time to fetch the sprites
  const lite = useLiteMode();
  const reduced = useReducedMotion();
  const quiet = lite || reduced;

  useEffect(() => {
    const el = root.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const steps = [...el.querySelectorAll<HTMLElement>("[data-story-step]")];
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        const n = Number((e.target as HTMLElement).dataset.storyStep);
        setStep(n);
        if (n >= STORY_STEPS.length - 1) setNear(true);
      }
    }, { rootMargin: window.matchMedia?.(PHONE).matches ? READING_LINE.phone : READING_LINE.wide });
    steps.forEach((s) => io.observe(s));
    return () => io.disconnect();
  }, []);

  // In the fight the champion strikes and the creature reels, now and then (still under reduced motion and Lite).
  const [beat, setBeat] = useState(0);
  const fighting = step === STORY_STEPS.length;
  useEffect(() => {
    if (!fighting || quiet) { setBeat(0); return; }
    const t = setInterval(() => setBeat((b) => (b + 1) % 4), 900);
    return () => clearInterval(t);
  }, [fighting, quiet]);
  const heroAnim = !fighting ? "idle" : beat === 1 ? "attack" : beat === 2 ? "cast" : "idle";
  const bossAnim = fighting && (beat === 1 || beat === 2) ? "hit" : "idle";

  return (
    <div ref={root} className="story" data-step={step}>
      <ol className="story-steps">
        {STORY_STEPS.map((s, i) => (
          <li key={s.key} className="story-step" data-story-step={i + 1} aria-current={step === i + 1 ? "step" : undefined}>
            <p className="story-step__label"><span className="story-step__icon" aria-hidden="true">{s.icon}</span>{i + 1} · {s.label}</p>
            <h3 className="story-step__title">{s.title}</h3>
            <p className="story-step__text">{s.text}</p>
          </li>
        ))}
      </ol>

      <div className="story-stage" aria-hidden="true">
        <ol className="story-rail">
          {STORY_STEPS.map((s, i) => <li key={s.key} className={i + 1 <= step ? "is-done" : undefined}>{s.label}</li>)}
        </ol>
        <div className="story-window">
          {/* 1. the page */}
          <div className="sv sv-paper">
            <p className="sv-paper__head"><span>Biology · Chapter 4</span><span>p. 12</span></p>
            <p className="sv-paper__h">Cellular respiration</p>
            <p className="sv-paper__line"><mark className="sv-mark">Mitochondria turn glucose into ATP,</mark> the energy a cell spends on almost everything it does.</p>
            <span className="sv-bar" /><span className="sv-bar sv-bar--short" />
            <p className="sv-paper__line">Muscle cells, which work hardest, <mark className="sv-mark sv-mark--2">carry the most mitochondria.</mark></p>
            <span className="sv-bar" /><span className="sv-bar" /><span className="sv-bar sv-bar--mid" />
          </div>

          {/* 2. the answer, with its pages */}
          <div className="sv sv-chat">
            <p className="sv-chat__you">Why do muscle cells have so many mitochondria?</p>
            <div className="sv-chat__ai">
              <p>Mitochondria make <strong>ATP</strong>, a cell&apos;s energy <span className="sv-cite">p. 12</span>.</p>
              <p>Muscle burns the most, so it carries the most <span className="sv-cite">p. 12</span>.</p>
            </div>
          </div>

          {/* 3. the quiz */}
          <div className="sv sv-quiz">
            <p className="sv-quiz__n">Question 3 of 5</p>
            <p className="sv-quiz__q">Which organelle makes most of a cell&apos;s ATP?</p>
            <span className="sv-opt">Golgi apparatus</span>
            <span className="sv-opt sv-opt--ok"><CheckCircle2 size={14} />Mitochondria</span>
            <span className="sv-opt">Ribosome</span>
            <p className="sv-quiz__why">Right: see page 12.</p>
          </div>

          {/* 4. the flashcards */}
          <div className="sv sv-cards">
            <span className="sv-card sv-card--3">Glycolysis</span>
            <span className="sv-card sv-card--2">Krebs cycle</span>
            <span className="sv-card sv-card--1"><em>What does ATP stand for?</em></span>
            <p className="sv-cards__due"><strong className="tabular-nums">12</strong> cards back tomorrow</p>
          </div>

          {/* 5. through the portal: the Hero area's pixel world */}
          <ThemeScope theme="play">
            <div className="sv sv-portal">
              <span className="sv-portal__sky" />
              <p className="sv-portal__q">Q: Which organelle makes ATP?</p>
              <div className="sv-portal__hp"><span>Minotaur</span><i><b /></i></div>
              {near && <StoryFight hero={heroAnim} boss={bossAnim} still={quiet} />}
              <span className="sv-portal__dmg" data-beat={beat}>−25</span>
              <span className="sv-portal__ground" />
            </div>
          </ThemeScope>
        </div>
      </div>
    </div>
  );
}
