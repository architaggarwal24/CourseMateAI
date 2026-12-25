"use client";

import { useEffect, useState } from "react";
import { rawApi } from "@/lib/api";
import { usernameProblem } from "@/lib/auth/rules";

/** What is known about a username being typed: whether it can be had, or what is wrong with it. */
export interface UsernameCheck { status: "idle" | "checking" | "available" | "taken"; problem: string | null }

/** Asks the server about a username as it is typed (after a pause; only about one that is well formed, and never about
 *  `mine`, the one you have). Nothing is known while offline: the server still decides when the form is sent. */
export function useUsernameCheck(typed: string, mine?: string): UsernameCheck {
  const name = typed.trim();
  const problem = name === "" || name === mine ? null : usernameProblem(name);
  const ask = name !== "" && name !== mine && !problem;
  const [answer, setAnswer] = useState<{ name: string; status: UsernameCheck["status"]; problem: string | null } | null>(null);
  useEffect(() => {
    if (!ask) return;
    let current = true;
    const timer = setTimeout(async () => {
      const { data } = await rawApi.GET("/auth/check-username", { query: { username: name } }).catch(() => ({ data: undefined }));
      if (!current) return;                                              // a later name is being asked about
      setAnswer({ name, status: !data ? "idle" : data.available ? "available" : data.reason ? "idle" : "taken", problem: data?.reason ?? null });
    }, 400);
    return () => { current = false; clearTimeout(timer); };
  }, [name, ask]);
  if (!ask) return { status: "idle", problem };
  return answer?.name === name ? { status: answer.status, problem: answer.problem } : { status: "checking", problem: null };
}
