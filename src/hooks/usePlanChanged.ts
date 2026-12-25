"use client";
import { useEffect, useRef } from "react";
import { PLAN_CHANGED_EVENT, type PlanNotice } from "@/lib/account/plan-notice";
import { rawApi } from "@/lib/api";
import { toast } from "@/lib/toast";
import { useHUDStore } from "./useHUD";

/**
 * Run `fn` when the user's plan just went up (the "you've been upgraded" window opened). A screen showing a locked
 * feature passes its reload, so the feature appears without a page refresh.
 */
export function usePlanChanged(fn: () => void, enabled = true): void {
  const latest = useRef(fn);
  useEffect(() => { latest.current = fn; });
  useEffect(() => {
    if (!enabled) return;
    const run = () => latest.current();
    window.addEventListener(PLAN_CHANGED_EVENT, run);
    return () => window.removeEventListener(PLAN_CHANGED_EVENT, run);
  }, [enabled]);
}

/**
 * After an invite code or a payment on this screen: show the "you've been upgraded" window now. If there's nothing to
 * celebrate (the plan didn't change), a toast says what happened instead.
 */
export async function showUpgradeNow(fallback: string): Promise<void> {
  try {
    const { data } = await rawApi.GET("/account/plan-notice");
    const notice = (data?.plan_notice ?? null) as PlanNotice | null;
    if (notice) { useHUDStore.getState().patch({ planNotice: notice }); return; }
  } catch { /* offline: the toast below, and the window next time the app asks */ }
  if (fallback) toast.success(fallback);
}
