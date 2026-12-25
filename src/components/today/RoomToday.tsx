"use client";

import ErrorState from "@/components/ui/ErrorState";
import dynamic from "next/dynamic";
import type { CSSProperties } from "react";
import Link from "next/link";
import Logo from "@/components/brand/Logo";
import ChampionAvatar from "@/components/champion/ChampionAvatar";
import DropOverlay from "@/components/ui/DropOverlay";
import InsightMeter from "@/components/common/InsightMeter";
import { portalClick, usePortalHref } from "@/components/common/PortalLink";
import { Coins, Upload } from "@/components/ui/icons";
import Meter from "@/components/ui/Meter";
import { useFocusMode } from "@/hooks/useFocusMode";
import { useToday } from "@/hooks/useToday";
import { ROUTES } from "@/lib/routes";
import { examDays, examLabel } from "@/lib/study/courses";
import { isInFlight } from "@/lib/study/documents";
import { DOCUMENT_ACCEPT, DOCUMENT_KINDS } from "@/lib/study/formats";
import { greeting, todaySummary } from "@/lib/study/today";
import { Clip, cloth, Tick, Window } from "../looks/room/art";
import Decor from "../looks/room/Decor";
import ReviewDeck from "../looks/room/ReviewDeck";
import Room, { Paper } from "../looks/room/Room";
import { CatThing, ChampionThing, DialThing, MugThing, PlantThing, RadioThing } from "../looks/room/Things";
import { useStudio } from "../looks/room/studio-store";
import { useRoom, useSky } from "../looks/room/useRoom";
import { STUDY_TOOLS } from "@/lib/study/sessions";

// news from the Hero world: after the day's own work, and its code (the pixel engine) after the page
const InvasionTeaser = dynamic(() => import("@/components/today/HeroTeasers").then((m) => m.InvasionTeaser), { ssr: false });
const SeasonTeaser = dynamic(() => import("@/components/today/HeroTeasers").then((m) => m.SeasonTeaser), { ssr: false });

const stem = (name: string) => name.replace(/\.[a-z0-9]{2,5}$/i, "");
const pdfs = (n: number) => `${n} PDF${n === 1 ? "" : "s"}`;

/**
 * Today in a room (DESIGN.md), Lamplight's or the student's own: the same day as TodayView, from the same data and handlers (useToday), laid out as a
 * desk. The review card is in the light; where you left off and the quests lie beside it; the timer, radio, streak and
 * champion stand along the back; your PDFs are books. Further down: courses, adding files, your hero, and news.
 */
export default function RoomToday() {
  const { name, now, review, hud, quests, questsDone, questsLeft, xpPct, courses, coursesLoaded, coursesError, retryCourses, latest, upload, addFiles, dragging, session, continueHref, exam } = useToday();
  const { level, coins, streakDays, streakFreezes } = hud;
  const config = useRoom(), sky = useSky(config.time), { things } = config;
  const rain = useFocusMode((s) => s.sound === "rain");
  const toHero = usePortalHref("hero"), studio = useStudio((st) => st.open);
  const ready = hud._lastRefresh > 0 || quests.length > 0;

  // the shelf: the latest PDFs, whichever course they are in
  const books = courses.flatMap((c) => c.documents).filter((d, i, all) => all.findIndex((x) => x.id === d.id) === i).slice(0, 3);
  const title = session ? session.title ?? "Your document" : latest?.name;

  // along the desk's back edge, in this order; the cat sleeps on the shelf (on the window sill where the shelf doesn't fit, room.css), or beside them
  const row = [
    things.includes("plant") && <PlantThing key="plant" streak={streakDays} freezes={streakFreezes} bloom={quests.length > 0 && questsLeft === 0} />,
    things.includes("radio") && <RadioThing key="radio" />,
    things.includes("timer") && <DialThing key="timer" />,
    things.includes("champion") && <ChampionThing key="champion" level={level} />,
    things.includes("mug") && <MugThing key="mug" />,
    things.includes("cat") && config.window === "none" && !things.includes("shelf") && <CatThing key="cat" />,
  ].filter(Boolean);

  return (
    <Room config={config} sky={sky} behind={
      <>
        {config.window !== "none" && (
          <div className="room-window"><Window view={config.window} sky={sky} rain={rain} />{things.includes("cat") && <CatThing sill />}</div>
        )}
        {things.includes("shelf") && <div className="room-shelf">
          {books.map((d) => (
            <Link key={d.id} href={ROUTES.studyTab("chat", undefined, d.id)} className="room-book" title={d.filename} data-state={d.status === "failed" ? "failed" : isInFlight(d.status as never) ? "reading" : undefined}
              style={{ "--cloth": cloth(d.id) } as CSSProperties} aria-label={`Open ${d.filename}${isInFlight(d.status as never) ? ", still being read" : d.status === "failed" ? ", couldn't be read" : ""}`}>
              <span>{stem(d.filename)}</span>
            </Link>
          ))}
          {latest
            ? <button type="button" className="room-book room-book--add" onClick={upload.pick} disabled={upload.uploading}><span>{upload.uploading ? "Uploading" : "Add a PDF"}</span></button>
            : coursesLoaded && <Link href={ROUTES.study} className="room-book room-book--add"><span>New course</span></Link>}
          {things.includes("cat") && <CatThing sill />}
        </div>}
        {(config.stickers.length > 0 || config.chalk.length > 0 || studio) && <Decor stickers={config.stickers} chalk={config.chalk} />}
      </>
    }>
      <DropOverlay show={dragging && !!latest} title={latest ? `Drop files into ${latest.name}` : "Drop files"} hint={`${DOCUMENT_KINDS}. Release to upload`} />
      <header className="room-hello">
        <Logo size={22} />
        <h1><span>{greeting(now)},</span> <span>{name}</span></h1>
        <p>{todaySummary({ due: review.locked ? 0 : review.due, questsLeft, exam })}</p>
      </header>

      <div className="room-today">
        <ReviewDeck />

        <div className="room-side">
          <Paper className="room-page" tilt={1.4} aria-labelledby="room-continue">
            <Clip />
            {continueHref ? (
              <>
                <p className="room-meta">{session ? `Continue, ${STUDY_TOOLS[session.type]}` : "Start here"}</p>
                <h2 id="room-continue"><Link href={continueHref} className="room-page__link">{title}</Link></h2>
                <p className="room-page__text">{session ? <mark>{session.preview || "Pick up where you stopped."}</mark> : "Ask it anything, or make a quiz from it."}</p>
              </>
            ) : coursesLoaded ? (
              <>
                <p className="room-meta">Start here</p>
                <h2 id="room-continue"><Link href={ROUTES.study} className="room-page__link">Create a course</Link></h2>
                <p className="room-page__text">One for each subject. Add its PDFs, then chat with them, quiz yourself and make flashcards.</p>
              </>
            ) : coursesError ? <h2 id="room-continue" className="room-meta">Your courses didn&apos;t load</h2>
              : <><h2 id="room-continue" className="room-meta">Continue</h2><span className="room-lines" aria-hidden="true"><i /><i /><i /></span></>}
          </Paper>

          <Paper className="room-note" tilt={-1.2} aria-labelledby="room-quests">
            <h2 id="room-quests">Today&apos;s quests</h2>
            {quests.length ? (
              <ul>
                {quests.map((q, i) => (
                  <li key={q.quest_type ?? i} data-done={q.done || undefined}>
                    <Tick done={q.done} />
                    <span>{q.description ?? "Quest"}{q.done ? <span className="sr-only">, done</span> : (q.target_count ?? 1) > 1 && <span className="room-note__count num"> {q.current_count ?? 0}/{q.target_count}</span>}</span>
                  </li>
                ))}
              </ul>
            ) : ready ? <p className="room-page__text">New ones come every day.</p> : <span className="room-lines" aria-hidden="true"><i /><i /><i /></span>}
            <Link href={ROUTES.heroQuests} className="room-link">See quests</Link>
          </Paper>
        </div>
      </div>

      <div className="room-things" style={{ "--n": Math.max(4, row.length) } as CSSProperties}>{row}</div>

      <div className="room-lower">
        <section className="room-courses" aria-labelledby="room-courses">
          <h2 id="room-courses">Your courses</h2>
          {courses.length ? (
            <ul className="room-stack">
              {courses.slice(0, 4).map((c, i) => (
                <li key={c.id}>
                  <Link href={ROUTES.studyTab("overview", undefined, c.id)} className="room-tome" style={{ "--cloth": cloth(c.id), "--thick": Math.min(4, c.documents.length), "--shift": i % 3 } as CSSProperties}>
                    <span className="room-tome__name">{c.name}</span><span className="room-tome__count num">{examLabel(examDays(c.exam_date, now)) ?? pdfs(c.documents.length)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : coursesError ? <ErrorState error={coursesError} onRetry={retryCourses} /> : coursesLoaded ? <p>They stack up here, one book for each subject.</p> : <ul className="room-stack" aria-hidden="true"><li className="room-tome room-tome--wait" /><li className="room-tome room-tome--wait" /></ul>}
          <div className="room-row">
            {latest
              ? <button type="button" className="room-btn room-btn--paper" onClick={upload.pick} disabled={upload.uploading} aria-busy={upload.uploading || undefined}><Upload size={18} aria-hidden="true" />{upload.uploading ? "Uploading…" : `Add files to ${latest.name}`}</button>
              : coursesLoaded && <Link href={ROUTES.study} className="room-btn room-btn--paper">Create a course</Link>}
            {courses.length > 0 && <Link href={ROUTES.study} className="room-link">{courses.length > 4 ? `All ${courses.length} courses` : "All courses"}</Link>}
          </div>
          {latest && <p className="room-courses__hint">PDF, Word, PowerPoint, Excel, text or photos. You can also drop files anywhere here, or paste one.</p>}
          <input ref={upload.inputRef} type="file" accept={DOCUMENT_ACCEPT} className="hidden" aria-label="Choose files" multiple
            onChange={(e) => void addFiles(Array.from(e.currentTarget.files ?? []))} />
        </section>

        <Paper className="room-pass" tilt={0.8} aria-labelledby="room-hero">
          <div className="room-pass__top">
            <ChampionAvatar size={64} withPet />
            <div>
              <h2 id="room-hero">Level <span className="num">{level}</span> hero</h2>
              <p className="room-pass__coins num"><Coins size={16} aria-hidden="true" /> {coins.toLocaleString("en-IN")} coins, {questsDone} of {quests.length} quests done</p>
            </div>
          </div>
          <Meter label="XP to the next level" value={xpPct} size="md" />
          <InsightMeter />
          <Link href={toHero} onClick={portalClick("hero", toHero)} className="room-btn">Step into the Hero world</Link>
        </Paper>
      </div>

      <div className="room-news">
        <InvasionTeaser />
        <SeasonTeaser sessionId={latest?.id ?? null} />
      </div>
    </Room>
  );
}
