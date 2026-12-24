// The landing page (logged-out visitors at "/"): Lamplight's night desk (DESIGN.md, section 10) with the product standing
// on it. The name is on the wall edge to edge, a lamp hangs over the phone, specs sit in the corners and one dock holds
// the controls; then a one-sentence thesis on a taped sheet, a sticky dissection of the product, one full-bleed close-up,
// two prints that each carry one number from the code, a printed spec sheet with footnoted measurements, the one review
// (only when a real one is set) and the price on a sticky note above the wordmark.
import { MEASURED } from "@/lib/landing/measured";
import { REVIEW } from "@/lib/landing/review";
import { HEROES } from "@/lib/pixel/heroes";
import { Dial, Plant, Radio } from "@/components/looks/room/art";
import { SiteFooter, SiteHeader } from "./SiteChrome";
import HeroStage from "./HeroStage";
import Dissection from "./Dissection";
import ConversionStrip from "./ConversionStrip";
import "./landing.css";

export interface LandingPlan {
  tier: string; name: string; tagline: string; price_month: number;
  limits: { documents: number; ai_calls_day: number; courses: number; pdf_mb: number };
  highlights: string[];
}

/** Facts about the game the page quotes, counted from the game's own data (src/app/page.tsx). */
export interface GameFacts { creatures: number; myths: number; tiers: number }

const inr = (n: number) => `₹${n.toLocaleString("en-IN")}`;
const count = (n: number) => n.toLocaleString("en-US");

export default function Landing({ plans, game }: { plans: LandingPlan[]; game: GameFacts }) {
  const free = plans.find((p) => p.price_month === 0) ?? plans[0];
  const paid = plans.filter((p) => p.price_month > 0);
  const cheapest = paid.reduce((a, b) => (b.price_month < a.price_month ? b : a), paid[0]);
  const top = plans[plans.length - 1];
  const price = cheapest ? `Free, or ${inr(cheapest.price_month)} a month` : "Free";

  const chapters = [
    { title: "The answer shows its page",
      text: "Ask about your PDF and each point comes back with the page it came from, so you can check it against your own notes." },
    { title: "Then it asks you",
      text: "Quiz me turns the same pages into questions, and Review brings each card back on the day you are about to forget it." },
    { title: "Then the chapter fights back",
      text: `In the Hero area, the topics you miss become a creature to beat. There are ${count(HEROES.length)} champions to fight with and ${count(game.creatures)} creatures to hunt.` },
  ];

  const specs: { label: string; value: React.ReactNode }[] = [
    { label: "price", value: <>Free on {free.name}. {paid.map((p) => `${p.name} ${inr(p.price_month)}`).join(", ")} a month.</> },
    { label: "documents", value: <>{count(free.limits.documents)} PDFs on {free.name}, up to {count(top.limits.documents)} on {top.name}</> },
    { label: "file size", value: <>PDFs up to {free.limits.pdf_mb} MB on {free.name}, {top.limits.pdf_mb} MB on {top.name}</> },
    { label: "ai answers", value: <>{count(free.limits.ai_calls_day)} a day on {free.name}, up to {count(top.limits.ai_calls_day)} a day on {top.name}</> },
    { label: "reads", value: "PDF, Word, PowerPoint, Excel, plain text and photos of pages" },
    { label: "runs on", value: "Any current browser, and installs as an app on Android and iPhone" },
    { label: "trash", value: "Deleted PDFs and courses wait 30 days before they are gone" },
    { label: "slow phone", value: <>{MEASURED.usable.value}<sup>1</sup> until the page answers, first paint done in {MEASURED.lcp.value}<sup>2</sup></> },
  ];

  return (
    <div className="lp night">
      <SiteHeader links={[
        { href: "#how", label: "How it works" }, { href: "#game", label: "The game" }, { href: "/features", label: "Features" },
        { href: "/tools", label: "Free tools" }, { href: "#plans", label: "Plans" },
      ]} />

      <main id="main-content" tabIndex={-1} className="outline-none">
        <section className="lp-hero" aria-labelledby="landing-title">
          <div className="lp-hero__room" aria-hidden="true"><i /><span className="lp-hero__pool" /></div>
          <div className="lp-hero__thing lp-hero__thing--plant" aria-hidden="true"><Plant bloom /></div>
          <div className="lp-hero__thing lp-hero__thing--dial" aria-hidden="true"><Dial minutes={25} /></div>
          <div className="lp-hero__thing lp-hero__thing--radio" aria-hidden="true"><Radio station={0} /></div>
          <h1 id="landing-title" className="lp-hero__name">CourseMateAI</h1>
          <div className="lp-hero__corners">
            <p className="lp-corner lp-corner--tl">Your PDFs, turned into a tutor that shows the page it read.</p>
            <p className="lp-corner lp-corner--tr">{count(free.limits.documents)} PDFs and {count(free.limits.ai_calls_day)} answers a day on the free plan</p>
            <p className="lp-corner lp-corner--bl">Quizzes, flashcards, notes and a review that comes back on time</p>
            <p className="lp-corner lp-corner--br">{count(game.creatures)} creatures to beat with what you studied</p>
          </div>
          <HeroStage price={price} />
        </section>

        <section className="lp-thesis" aria-label="What it does">
          <p className="lp-thesis__text sheet sheet--taped">
            Upload a chapter, and CourseMateAI turns it into <span className="lp-mark">answers that cite their page</span>, questions from your own notes,
            and a creature made of what you got wrong.
          </p>
        </section>

        <section id="how" className="lp-section" aria-labelledby="how-title">
          <h2 id="how-title" className="sr-only">How it works</h2>
          <Dissection chapters={chapters} />
        </section>

        <figure className="lp-macro">
          {/* eslint-disable-next-line @next/next/no-img-element -- a fixed picture from /public */}
          <img src="/landing/macro-answer.webp" width={2301} height={308} loading="lazy" decoding="async" className="lp-macro__img"
            alt="A tutor answer, enlarged: mitochondria turn glucose into ATP, with the page it came from marked 1, and muscle cells carry the most mitochondria, marked 2." />
          <figcaption className="lp-macro__caption">A tutor answer about Cell Biology.pdf, citing pages 12 and 14, at three times screen size.</figcaption>
        </figure>

        <section className="lp-section lp-split lp-split--7-5" aria-labelledby="review-title">
          {/* eslint-disable-next-line @next/next/no-img-element -- a fixed picture from /public */}
          <div className="lp-split__print sheet"><img src="/landing/review-card.webp" width={1580} height={790} loading="lazy" decoding="async" className="lp-split__img"
            alt="A review card: which organelle makes most of the cell's ATP, answered Mitochondria, with four rubber stamps below it: Again in 1 minute, Hard in 6 minutes, Good in 10 minutes, Easy in 8 days." /></div>
          <div className="lp-split__text">
            <p className="lp-metric">4</p>
            <h2 id="review-title" className="lp-split__title">stamps for every review card</h2>
            <p className="lp-split__body">Each stamp sets when the card comes back. Again brings it back in a minute; Easy, days later.</p>
          </div>
        </section>

        <section id="game" className="lp-section lp-split lp-split--4-8" aria-labelledby="game-title">
          <div className="lp-split__text">
            <p className="lp-metric">{count(game.creatures)}</p>
            <h2 id="game-title" className="lp-split__title">creatures to hunt, from {count(game.myths)} mythologies</h2>
            <p className="lp-split__body">The Bestiary opens tier by tier, {count(game.tiers)} in all, as you beat what is already on its pages.</p>
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element -- a fixed picture from /public */}
          <div className="lp-split__print sheet"><img src="/landing/bestiary.webp" width={1492} height={960} loading="lazy" decoding="async" className="lp-split__img"
            alt="The Bestiary, an old book open at its contents: tier one, beasts of the wilds, with the Minotaur, Cyclops, Oni and Kitsune; the other tiers still sealed." /></div>
        </section>

        <section id="plans" className="lp-section lp-specs" aria-labelledby="specs-title">
          <div className="lp-specs__sheet sheet">
          <h2 id="specs-title" className="lp-specs__title">Specifications</h2>
          <table className="lp-specs__table">
            <tbody>
              {specs.map((s) => (
                <tr key={s.label}><th scope="row">{s.label}</th><td>{s.value}</td></tr>
              ))}
            </tbody>
          </table>
          <ol className="lp-specs__notes">
            <li>{MEASURED.usable.how}</li>
            <li>{MEASURED.lcp.how}</li>
          </ol>
          </div>
        </section>

        {REVIEW && (
          <section className="lp-section lp-review" aria-label="What a student said">
            <div className="lp-review__sheet sheet sheet--note sheet--taped">
            <blockquote className="lp-review__quote">
              <p><span className="lp-review__mark" aria-hidden="true">“</span>{REVIEW.quote}</p>
            </blockquote>
            <p className="lp-review__by">{REVIEW.name}{REVIEW.detail ? `, ${REVIEW.detail}` : ""}</p>
            </div>
          </section>
        )}

        <section id="start" className="lp-section lp-close" aria-labelledby="start-title">
          <h2 id="start-title" className="sr-only">Start</h2>
          <ConversionStrip plans={plans.map((p) => ({ tier: p.tier, name: p.name, price_month: p.price_month, tagline: p.tagline }))} />
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
