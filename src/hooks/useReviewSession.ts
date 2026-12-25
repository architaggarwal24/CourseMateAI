"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "@/lib/toast";
import { usePlanChanged } from "@/hooks/usePlanChanged";
import { useReview } from "@/hooks/useReview";
import { ApiError, lockedPlan } from "@/lib/api";
import { doneWithUndo } from "@/lib/undo";
import {
  fetchReviewQueue, gradeReview, removeFromReview, restoreToReview, type Rating, type ReviewItem, type ReviewStats,
} from "@/lib/study/review";
import { useRewards } from "@/hooks/useRewards";

export type ReviewPhase = "loading" | "reviewing" | "done" | "empty" | "locked" | "error";

/**
 * One sitting of the review queue: loads it, shows a card, reveals it, grades it, removes it (with undo). What it looks
 * like is the screen's business: the Review screen and the card on Lamplight's desk both run on this.
 */
export function useReviewSession({ scope, onAdvance }: { scope?: string; /** After a card leaves (to move the focus). */ onAdvance?: () => void } = {}) {
  const setStats = useReview((s) => s.setStats);
  const celebrate = useRewards();
  const [phase, setPhase] = useState<ReviewPhase>("loading");
  const [items, setItems] = useState<ReviewItem[]>([]);
  const [revealed, setRevealed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(0);
  const [plan, setPlan] = useState("");
  const shownAt = useRef(Date.now());
  const removing = useRef(new Set<ReviewItem["id"]>());               // removed, still inside the undo window

  const load = useCallback(async () => {
    setPhase((p) => (p === "reviewing" ? p : "loading"));
    try {
      const q = await fetchReviewQueue({ sessionId: scope });
      setStats(q.stats as ReviewStats);
      setItems(q.items.filter((i) => !removing.current.has(i.id)));       // (a card waiting out its undo window)
      setRevealed(false);
      shownAt.current = Date.now();
      const left = q.items.filter((i) => !removing.current.has(i.id)).length;
      setPhase(left ? "reviewing" : q.stats.total ? "done" : "empty");
    } catch (e) {
      const needed = lockedPlan(e);
      if (needed) {
        setPlan(needed);
        setPhase("locked");
      } else {
        setPhase("error");
        toast.apiError(e, { onRetry: () => { void load(); } });
      }
    }
  }, [scope, setStats]);
  useEffect(() => { void load(); }, [load]);
  usePlanChanged(() => { void load(); }, phase === "locked");   // upgraded while looking at the lock

  const item: ReviewItem | undefined = items[0];
  const reveal = () => { if (item && !revealed) setRevealed(true); };

  /** The card is done with (by its id: an undo can have put another one in front meanwhile). */
  const advance = (id: ReviewItem["id"]) => {
    setRevealed(false);
    shownAt.current = Date.now();
    setItems((list) => list.filter((i) => i.id !== id));
    onAdvance?.();
  };
  // that was the last of this batch: the next one (learning cards come back within minutes)
  const spent = phase === "reviewing" && !items.length;
  useEffect(() => { if (spent) void load(); }, [spent, load]);

  /**
   * Grade the card. The answer goes to the server at once; the next card comes when it is saved and `hold` (an
   * animation) is over. False when it wasn't saved: the card stays.
   */
  const grade = async (rating: Rating, hold?: Promise<unknown>): Promise<boolean> => {
    if (!item || !revealed || busy) return false;
    setBusy(true);
    try {
      const [r] = await Promise.all([gradeReview(item, rating, Date.now() - shownAt.current), hold]);
      setStats(r.stats as ReviewStats);
      setDone((n) => n + 1);
      celebrate(r.rewards, "Today's reviews are done");
      advance(item.id);
      return true;
    } catch (e) {
      await hold;                                     // a quick "no" must not leave the animation running behind the card
      if (e instanceof ApiError && e.code === "review_stale") { advance(item.id); return true; }      // graded elsewhere: move on
      toast.apiError(e);
      return false;
    } finally {
      setBusy(false);
    }
  };

  // Remove: out of the queue at once (until its question is missed again), with an Undo toast that puts it back.
  // The request goes straight away, so leaving the page or reloading can't lose it.
  const remove = () => {
    if (!item || busy) return;
    const card = item;
    removing.current.add(card.id);
    advance(card.id);
    const bump = (d: number) => {                         // the counts and the nav badge follow at once
      const now = useReview.getState().stats;
      if (now) setStats({ ...now, total: Math.max(0, now.total + d), due: Math.max(0, now.due + d) });
    };
    bump(-1);
    const sent = removeFromReview(card.id).then(() => true, (e) => {
      removing.current.delete(card.id);
      setItems((list) => [card, ...list.filter((i) => i.id !== card.id)]);
      setPhase("reviewing");
      bump(1);
      toast.apiError(e);
      return false;
    });
    doneWithUndo("Card removed. It comes back only if you miss that question again.", () => {
      void (async () => {
        if (!(await sent)) return;
        try {
          await restoreToReview(card.id);
          removing.current.delete(card.id);
          setItems((list) => [card, ...list.filter((i) => i.id !== card.id)]);
          setRevealed(false);
          shownAt.current = Date.now();
          setPhase("reviewing");
          bump(1);
        } catch (e) { toast.apiError(e); }
      })();
    });
  };

  return { phase: spent ? "loading" as const : phase, items, item, revealed, busy, done, plan, load, reveal, grade, remove };
}
