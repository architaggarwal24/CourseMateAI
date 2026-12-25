"use client";

// The desk's tools on the working screens (DESIGN.md): rubber stamps to grade with, the bell to ask with, and the
// highlighters. The screens get them through useRoomKit() (components/looks/kit.ts) and carry on without them in Current.
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type KeyboardEvent, type RefObject } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";
import { ROUTES } from "@/lib/routes";
import { deskSound } from "@/lib/sound/desk";
import { saveDraft } from "@/lib/study/memory";
import { RATINGS, spellInterval, type Rating, type ReviewItem } from "@/lib/study/review";
import { Bell, Pen, Stamp } from "./art";
import { INK, stampCard, unstamp } from "./stamping";

export { deskSound, stampCard, unstamp };

/** The four stamps in a row, each with the day its card would come back. */
export function Stamps({ item, busy, used, onStamp, className }: { item: ReviewItem; busy: boolean; used: Rating | null; onStamp(r: Rating): void; className?: string }) {
  // the stamps are a row: the arrow keys walk along it
  const walk = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    const all = [...e.currentTarget.querySelectorAll("button")], i = all.indexOf(document.activeElement as HTMLButtonElement);
    if (!step || i < 0) return;
    e.preventDefault();
    all[(i + step + all.length) % all.length].focus();
  };
  return (
    <div className={cn("room-stamps", className)} role="group" aria-label="How well did you know it?" onKeyDown={walk}>
      {RATINGS.map((r) => (
        <button key={r.rating} type="button" className="room-stamp" data-rating={r.rating} data-used={used === r.rating || undefined} aria-keyshortcuts={r.key} aria-disabled={busy || undefined} title={r.hint} onClick={() => { if (!busy) onStamp(r.rating); }}>
          <Stamp color={INK[r.rating]} />
          <span className="room-stamp__name">{r.label}</span>
          <span className="room-stamp__when">{item.intervals ? spellInterval(item.intervals[String(r.rating)] ?? 0) : r.hint}</span>
        </button>
      ))}
    </div>
  );
}

/** What a stamp leaves on the card. */
export const Mark = ({ rating }: { rating: Rating }) => <span className="room-mark" style={{ color: INK[rating] }} aria-hidden="true">{RATINGS.find((r) => r.rating === rating)!.label}</span>;

/** The Send button's face in a room. */
export const BellFace = () => <span className="room-bell"><Bell /></span>;

const PENS = [
  { id: "explain", label: "Explain it", color: "var(--lamp-marker)" },
  { id: "quiz", label: "Quiz me on it", color: "#8fe39c" },
  { id: "card", label: "Make cards", color: "#ff9ec4" },
] as const;
const MIN = 3, MAX = 400;

/**
 * Highlighters: select words in an answer, your notes or a cited passage and three pens appear. Yellow explains them,
 * green makes a quiz of them, pink makes flashcards. `within`: where words can be highlighted. `onExplain`: ask here
 * (Chat); without it the question goes into Chat's box.
 */
export function Pens({ root, within, documentId, onExplain }: { root: RefObject<HTMLElement | null>; within: string; documentId?: string; onExplain?: (question: string) => void }) {
  const router = useRouter();
  const [at, setAt] = useState<{ text: string; x: number; y: number; below: boolean } | null>(null);
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let t = 0;
    const read = () => {
      const s = window.getSelection(), text = s?.toString().replace(/\s+/g, " ").trim() ?? "";
      if (!s || s.isCollapsed || !s.rangeCount || text.length < MIN || text.length > MAX) { if (!bar.current?.contains(document.activeElement)) setAt(null); return; }
      const range = s.getRangeAt(0), el = range.commonAncestorContainer instanceof Element ? range.commonAncestorContainer : range.commonAncestorContainer.parentElement;
      if (!el?.closest(within) || !root.current?.contains(el)) { setAt(null); return; }
      const r = range.getBoundingClientRect(), touch = window.matchMedia?.("(hover: none)")?.matches ?? false;
      const below = touch || r.top < 90;                                   // a phone shows its own menu above the words
      setAt({ text, x: Math.max(170, Math.min(window.innerWidth - 170, r.left + r.width / 2)), y: below ? r.bottom + 12 : r.top - 12, below });
    };
    const later = () => { clearTimeout(t); t = window.setTimeout(read, 180); };
    const gone = (e: Event) => { if (!(e.target instanceof Node && bar.current?.contains(e.target))) setAt(null); };
    document.addEventListener("selectionchange", later);
    window.addEventListener("scroll", gone, { capture: true, passive: true });
    return () => { clearTimeout(t); document.removeEventListener("selectionchange", later); window.removeEventListener("scroll", gone, { capture: true }); };
  }, [root, within]);

  const use = (id: (typeof PENS)[number]["id"]) => {
    if (!at) return;
    const { text } = at;
    deskSound("pen");
    window.getSelection()?.removeAllRanges();
    setAt(null);
    if (id === "explain") {
      const q = `Explain this: "${text}"`;
      if (onExplain) onExplain(q); else { saveDraft("chat", documentId, q); router.push(ROUTES.studyTab("chat", undefined, documentId)); }
    } else if (documentId) router.push(ROUTES.studyTopic(id === "quiz" ? "quiz" : "flashcards", documentId, text.length > 120 ? `${text.slice(0, 117).trimEnd()}…` : text));
  };
  if (!at) return null;
  return createPortal(
    <div ref={bar} className="room-pens" role="toolbar" aria-label="Highlighters" data-below={at.below || undefined} style={{ left: at.x, top: at.y }} onPointerDown={(e) => e.preventDefault()}>
      {PENS.map((p) => <button key={p.id} type="button" className="room-pen" onClick={() => use(p.id)}><Pen color={p.color} />{p.label}</button>)}
    </div>, document.body);
}
