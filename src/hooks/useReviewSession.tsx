"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Button, toast } from "@/components/ui";
import { usePlanChanged } from "@/hooks/usePlanChanged";
import { useHUDStore } from "@/hooks/useHUD";
import { useReview } from "@/hooks/useReview";
import { ApiError } from "@/lib/api";
import { rewardText } from "@/lib/game/reward-text";
import { UNDO_MS } from "@/lib/undo";
import {
  fetchReviewQueue, gradeReview, removeFromReview, restoreToReview, type Rating, type ReviewItem, type ReviewStats,
} from "@/lib/study/review";

export type ReviewPhase = "loading" | "reviewing" | "done" | "empty" | "locked" | "error";

/**
 * One sitting of the review queue: loads it, shows a card, reveals it, grades it, removes it (with undo). What it looks
 * like is the screen's business: the Review screen and the card on Lamplight's desk both run on this.
 */
export function useReviewSession({ scope, onAdvance }: { scope?: string; /** After a card leaves (to move the focus). */ onAdvance?: () => void } = {}) {
  const setStats = useReview((s) => s.setStats);
  const refreshIfStale = useHUDStore((s) => s.refreshIfStale);
  const [phase, setPhase] = useState<ReviewPhase>("loading");
  const [items, setItems] = useState<ReviewItem[]>([]);
  const [revealed, setRevealed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(0);
  const [lockInfo, setLockInfo] = useState<{ plan: string } | null>(null);
  const shownAt = useRef(Date.now());
  const removing = useRef(new Set<ReviewItem["id"]>());               // removed, still inside the undo window

  const load = useCallback(async () => {
    setPhase((p) => (p === "reviewing" ? p : "loading"));
    try {
      const q = await fetchReviewQueue({ sessionId: scope, limit: 20 });
      setStats(q.stats as ReviewStats);
      setItems(q.items.filter((i) => !removing.current.has(i.id)));       // (a card waiting out its undo window)
      setRevealed(false);
      shownAt.current = Date.now();
      const left = q.items.filter((i) => !removing.current.has(i.id)).length;
      setPhase(left ? "reviewing" : q.stats.total ? "done" : "empty");
    } catch (e) {
      if (e instanceof ApiError && e.code === "feature_locked") {
        setLockInfo({ plan: String(e.details?.required_tier_name ?? "Scholar") });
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

  const advance = () => {
    setRevealed(false);
    shownAt.current = Date.now();
    setItems((list) => {
      const rest = list.slice(1);
      if (!rest.length) void load();                  // the next batch (learning cards come back within minutes)
      return rest;
    });
    onAdvance?.();
  };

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
      if (r.rewards?.ok) {
        toast.success("Today's reviews are done", { description: rewardText(Number(r.rewards.xp_gained), Number(r.rewards.coins_gained)) });
      }
      void refreshIfStale(5_000);                     // streak + quest counters
      advance();
      return true;
    } catch (e) {
      await hold;                                     // a quick "no" must not leave the animation running behind the card
      if (e instanceof ApiError && e.code === "review_stale") { advance(); return true; }      // graded elsewhere: move on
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
    advance();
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
    let id = 0;
    id = toast.success("Card removed. It comes back only if you miss that question again.", {
      duration: UNDO_MS,
      action: (
        <Button size="sm" variant="secondary" onClick={async () => {
          toast.dismiss(id);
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
        }}>Undo</Button>
      ),
    });
  };

  return { phase, items, item, revealed, busy, done, lockInfo, load, reveal, grade, remove };
}
