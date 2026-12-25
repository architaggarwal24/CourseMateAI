"use client";

import { useEffect, useState } from "react";
import { useCourses } from "@/hooks/useCourses";
import { fetchInvasion, fetchSeason } from "@/lib/arena/api";
import type { InvasionInfo, SeasonInfo } from "@/lib/arena/types";

/** What the Hero world has on for a document: fetched once per document, null until it is known (or when it failed). */
function useEvent<T>(fetchIt: (sessionId: string | null) => Promise<T>, sessionId: string | null): T | null {
  const [info, setInfo] = useState<T | null>(null);
  useEffect(() => {
    let alive = true;
    fetchIt(sessionId).then((r) => { if (alive) setInfo(r); }).catch(() => {});
    return () => { alive = false; };
  }, [fetchIt, sessionId]);
  return info;
}

/** The season on now (null until known, or when none is on). */
export const useSeason = (sessionId: string | null): SeasonInfo | null => useEvent(fetchSeason, sessionId);

/** This week's invasion on a document (null until it's known). */
export const useInvasion = (sessionId: string | null): InvasionInfo | null => useEvent(fetchInvasion, sessionId);

/** The document (or course) the bridges between the two worlds look at: your latest course. */
export function useBridgeDocument(): string | null {
  const { courses, loaded, load } = useCourses();
  useEffect(() => { if (!loaded) void load(); }, [loaded, load]);
  return courses[0]?.id ?? null;
}
