// The landing page (logged-out visitors at "/"): what CourseMateAI is, then a scroll story of one PDF page becoming
// an answer, a quiz, flashcards and finally a boss fight, the game, the rest of the tools, the plans and the common
// questions, then a way in. Server-rendered; the story's step tracking and the pixel sprites are small client islands.
import Link from "next/link";
import dynamic from "next/dynamic";
import {
  BookMarked, CheckCircle2, FileText, GraduationCap, Layers, Map as MapIcon, MessageSquare, ShieldCheck, Sparkles, Swords, Trophy,
} from "@/components/ui/icons";
import ThemeScope from "@/components/ui/ThemeScope";
import ButtonLink from "@/components/ui/ButtonLink";
import { ROUTES } from "@/lib/routes";
import { SiteFooter, SiteHeader } from "./SiteChrome";
import Story from "./Story";
import "./landing.css";

const LandingDuel = dynamic(() => import("./LandingDuel"));
const HeroTile = dynamic(() => import("./HeroTile"));

export interface LandingPlan {
  tier: string; name: string; tagline: string; price_month: number;
  limits: { documents: number; ai_calls_day: number; courses: number; pdf_mb: number };
  highlights: string[];
}

const FEATURES = [
  { icon: <MessageSquare size={20} />, title: "A tutor that knows your notes", text: "Ask anything about your PDFs and get a clear answer with the page it came from. If the answer isn't in your material, it says so." },
  { icon: <CheckCircle2 size={20} />, title: "Quizzes from your own material", text: "Multiple choice, true/false or a mix, each with an explanation and the page to read again." },
  { icon: <Layers size={20} />, title: "Flashcards that come back on time", text: "A daily review that brings each card back just before you'd forget it (spaced repetition)." },
  { icon: <FileText size={20} />, title: "Notes in seconds", text: "Summaries, outlines and key terms for a topic or a whole chapter, linked to the pages." },
  { icon: <MapIcon size={20} />, title: "See how it all connects", text: "A concept map of your course: open any idea to quiz yourself on it." },
  { icon: <GraduationCap size={20} />, title: "Mock exams", text: "A timed exam across your course, with a report of what to revise." },
];

const FAQ = [
  { q: "Is it free?", a: "Yes. The Apprentice plan is free for good and has every core tool. Paid plans add more PDFs, more AI answers a day and exam tools." },
  { q: "Does the AI make things up?", a: "It answers from your PDFs and shows the page for each point. When your material doesn't cover something, it tells you instead of guessing." },
  { q: "Who can see my PDFs?", a: "Only you. Your files are private to your account, and you can delete any of them (or your whole account) at any time." },
  { q: "What files work?", a: "PDFs with real text: lecture slides, book chapters, notes exported to PDF. Scanned pages without text can't be read yet." },
  { q: "Does it work on my phone?", a: "Yes. It runs in the browser and can be installed like an app on Android and iPhone." },
];

const inr = (n: number) => `₹${n.toLocaleString("en-IN")}`;

export default function Landing({ plans }: { plans: LandingPlan[] }) {
  return (
    <div className="landing">
      <SiteHeader links={[
        { href: "#how", label: "How it works" }, { href: "#play", label: "The game" }, { href: "/features", label: "Features" },
        { href: "/tools", label: "Free tools" }, { href: "#plans", label: "Plans" }, { href: "#faq", label: "FAQ" },
      ]} />

      <main id="main-content" tabIndex={-1} className="outline-none">
        <section className="landing-hero" aria-labelledby="landing-title">
          <div className="landing-hero__copy">
            <p className="landing-eyebrow fx-rise"><Sparkles size={13} aria-hidden="true" />Free to start · no card needed</p>
            <h1 id="landing-title" className="landing-hero__title fx-rise fx-rise--1">
              Your PDFs, turned into a <span className="landing-hero__mark">tutor</span>.
            </h1>
            <p className="landing-hero__lede fx-rise fx-rise--2">
              Upload your course notes. Ask questions and get answers that show the page. Make quizzes, flashcards and
              notes from your own material, and watch a pixel hero level up while you learn.
            </p>
            <div className="landing-hero__cta fx-rise fx-rise--3">
              <ButtonLink href={ROUTES.signup} variant="primary">Start studying free</ButtonLink>
              <ButtonLink href="#how" variant="secondary">See how it works</ButtonLink>
            </div>
            <ul className="landing-hero__trust" aria-label="Why students like it">
              <li><ShieldCheck size={15} aria-hidden="true" />Answers show their page</li>
              <li><Layers size={15} aria-hidden="true" />Spaced-repetition review</li>
              <li><Trophy size={15} aria-hidden="true" />Streaks, quests and boss fights</li>
            </ul>
          </div>

          {/* the desk: a marked-up page, the answer it gave, and a window into the Hero area (decorative) */}
          <div className="landing-desk" aria-hidden="true">
            <div className="landing-desk__page fx-rise fx-rise--shot">
              <p className="landing-desk__head"><span>Biology · Chapter 4</span><span>p. 12</span></p>
              <p className="landing-desk__h">Cellular respiration</p>
              <p className="landing-desk__line"><mark className="landing-desk__mark">Mitochondria turn glucose into ATP,</mark> the energy a cell spends on almost everything it does.</p>
              <span className="sv-bar" /><span className="sv-bar sv-bar--short" />
              <p className="landing-desk__line">In the <mark className="landing-desk__mark landing-desk__mark--2">Krebs cycle</mark>, each turn releases two molecules of CO₂.</p>
              <span className="sv-bar" /><span className="sv-bar sv-bar--mid" />
            </div>
            <div className="landing-desk__answer fx-rise fx-rise--4">
              <p className="landing-desk__label"><MessageSquare size={12} />Tutor</p>
              <p>They make <strong>ATP</strong>, the energy a cell spends <span className="landing-cite">p. 12</span></p>
            </div>
            <ThemeScope theme="play">
              <div className="landing-desk__tile fx-rise fx-rise--5">
                <HeroTile />
                <p className="landing-desk__lv"><span>Lv 7</span><span className="tabular-nums">+25 XP</span></p>
              </div>
            </ThemeScope>
          </div>
        </section>

        <section id="how" className="landing-section landing-story" aria-labelledby="how-title">
          <div className="landing-section__head">
            <p className="landing-kicker">How it works</p>
            <h2 id="how-title" className="landing-h2">Follow one page from your PDF</h2>
            <p className="landing-section__lede">Scroll on: the same page becomes an answer, a quiz, a set of flashcards and a boss fight.</p>
          </div>
          <Story />
        </section>

        <ThemeScope theme="play">
        <section id="play" className="landing-play" aria-labelledby="play-title">
          <div className="landing-play__inner">
            <div className="landing-play__copy">
              <p className="landing-kicker landing-kicker--play">The Hero area</p>
              <h2 id="play-title" className="landing-h2 landing-h2--play">Beat bosses with what you learned</h2>
              <p>Pick a champion and battle creatures from myth. Every question is from your course, so a right answer is a hit and a wrong one is a lesson.</p>
              <ul className="landing-play__list">
                <li><Swords size={15} aria-hidden="true" />Boss fights built from your PDFs</li>
                <li><Trophy size={15} aria-hidden="true" />Daily quests, streaks and a daily chest</li>
                <li><BookMarked size={15} aria-hidden="true" />A Bestiary that fills in as you win</li>
              </ul>
            </div>
            <LandingDuel />
          </div>
        </section>
        </ThemeScope>

        <section id="features" className="landing-section" aria-labelledby="features-title">
          <div className="landing-section__head">
            <p className="landing-kicker">The whole kit</p>
            <h2 id="features-title" className="landing-h2">Everything you need before the exam</h2>
            <p className="landing-section__lede">Built on your own material, so you revise what your teacher actually covered.</p>
          </div>
          <ul className="landing-features">
            {FEATURES.map((f) => (
              <li key={f.title} className="landing-feature">
                <span className="landing-feature__icon" aria-hidden="true">{f.icon}</span>
                <h3 className="landing-h3">{f.title}</h3>
                <p>{f.text}</p>
              </li>
            ))}
          </ul>
          <p className="landing-center"><Link href="/features" className="landing-more">See what each feature does, and which plan has it →</Link></p>
        </section>


        <section id="plans" className="landing-section" aria-labelledby="plans-title">
          <div className="landing-section__head">
            <p className="landing-kicker">Plans</p>
            <h2 id="plans-title" className="landing-h2">Start free. Upgrade when the exams get serious.</h2>
          </div>
          <ul className="landing-plans">
            {plans.map((p) => (
              <li key={p.tier} className="landing-plan" data-tier={p.tier}>
                <h3 className="landing-h3">{p.name}</h3>
                <p className="landing-plan__price">{p.price_month ? <>{inr(p.price_month)}<span>/month</span></> : "Free"}</p>
                <p className="landing-plan__tag">{p.tagline}</p>
                <ul className="landing-plan__list">
                  <li>{p.limits.courses} {p.limits.courses === 1 ? "course" : "courses"} · {p.limits.documents} PDFs</li>
                  <li>{p.limits.ai_calls_day} AI answers a day</li>
                  {p.highlights.map((h) => <li key={h}>{h}</li>)}
                </ul>
              </li>
            ))}
          </ul>
          <div className="landing-center">
            <ButtonLink href={ROUTES.signup} variant="primary">Create your free account</ButtonLink>
          </div>
        </section>

        <section id="faq" className="landing-section landing-section--narrow" aria-labelledby="faq-title">
          <div className="landing-section__head">
            <p className="landing-kicker">Questions</p>
            <h2 id="faq-title" className="landing-h2">Good to know</h2>
          </div>
          <div className="landing-faq">
            {FAQ.map((f) => (
              <details key={f.q} className="landing-faq__item">
                <summary>{f.q}</summary>
                <p>{f.a}</p>
              </details>
            ))}
          </div>
        </section>

        <section className="landing-final" aria-labelledby="final-title">
          <h2 id="final-title" className="landing-h2">Your next exam, sorted.</h2>
          <p>Make a course, add a PDF and ask your first question in under a minute.</p>
          <div className="landing-hero__cta">
            <ButtonLink href={ROUTES.signup} variant="primary">Start studying free</ButtonLink>
            <ButtonLink href={ROUTES.login} variant="ghost">I have an account</ButtonLink>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
