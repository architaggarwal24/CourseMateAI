"use client";

// The landing page's dissection: the product stays pinned on one side while three short chapters scroll past on the
// other; the chapter being read outlines its part of the product with a line and a leader across to its text
// (--r: how far the part's right edge sits from the phone's, which sets the leader's length in landing.css). Only the
// chapter number changes on
// scroll (an IntersectionObserver); the outline simply appears, so reduced motion and Lite mode need nothing special.
import type React from "react";
import { useEffect, useRef, useState } from "react";
import { PhoneCutout } from "./HeroStage";

export interface Chapter { title: string; text: string }

/** Where each chapter's part sits on the phone picture, in percent of the phone (the 390 x 844 screen). */
export const PARTS = [
  { label: "the answer's sources", left: 3, top: 50.3, width: 70, height: 11.2 },
  { label: "the Quiz me mode", left: 61.5, top: 75.9, width: 27.4, height: 5.2 },
  { label: "the champion", left: 58, top: -21, width: 38, height: 21 },
] as const;

export default function Dissection({ chapters }: { chapters: Chapter[] }) {
  const root = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);

  useEffect(() => {
    const el = root.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    // the reading line: the middle of a wide screen; on a phone, below the pinned product (two thirds down)
    const phone = window.matchMedia("(max-width: 899.98px)").matches;
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) if (e.isIntersecting) setActive(Number((e.target as HTMLElement).dataset.chapter));
    }, { rootMargin: phone ? "-66% 0px -30% 0px" : "-45% 0px -45% 0px" });
    el.querySelectorAll<HTMLElement>("[data-chapter]").forEach((c) => io.observe(c));
    return () => io.disconnect();
  }, []);

  return (
    <div ref={root} className="lp-dissect" data-active={active}>
      <div className="lp-dissect__product" aria-hidden="true">
        <div className="lp-dissect__frame">
          <PhoneCutout champion={0} />
          {PARTS.map((p, i) => (
            <span key={p.label} className="lp-dissect__part" data-on={i === active || undefined}
              style={{ left: `${p.left}%`, top: `${p.top}%`, width: `${p.width}%`, height: `${p.height}%`, "--r": 100 - p.left - p.width } as React.CSSProperties} />
          ))}
        </div>
      </div>
      <ol className="lp-dissect__chapters">
        {chapters.map((c, i) => (
          <li key={c.title} className="lp-dissect__chapter" data-chapter={i} aria-current={i === active ? "step" : undefined}>
            <div className="lp-dissect__card sheet">
              <h3 className="lp-dissect__title">{c.title}</h3>
              <p className="lp-dissect__text">{c.text}</p>
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}
