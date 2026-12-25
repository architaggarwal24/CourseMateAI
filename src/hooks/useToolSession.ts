"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { NothingMade, clearJob, startJob, useJob } from "@/lib/study/background";
import { forgetSession, keepSession, rememberSession } from "@/lib/study/memory";
import { loadSession, type StudyTool } from "@/lib/study/sessions";
import { toast } from "@/lib/toast";

/** What a tool made, to be kept as a new session: its line in History, and its data. */
export interface Made<T> { preview: string; topic: string; data: T }

/**
 * A study tool whose work is a saved session (a quiz, a set of notes, a deck): which one is open, reopening one, and
 * making a new one. Making carries on when you leave the screen (lib/study/background.ts): the new session goes to
 * History and becomes the tool's open one, and the screen shows it when it finishes (now, or when you come back).
 * `show` puts a saved session on screen (false: there is nothing to show in it).
 */
export function useToolSession<T>(tool: StudyTool, documentId: string | undefined, restoreSessionId: string | undefined, show: (saved: T) => boolean) {
  const [id, setId] = useState(() => restoreSessionId || crypto.randomUUID());
  const latest = useRef(show);
  useEffect(() => { latest.current = show; });

  const put = useCallback((session: string, data: T | null) => {
    if (!data || !latest.current(data)) return;
    setId(session);
    rememberSession(tool, documentId, session);
  }, [tool, documentId]);
  const open = useCallback((session: string) => put(session, loadSession<T>(session)), [put]);
  useEffect(() => {
    if (restoreSessionId) open(restoreSessionId);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the session to start on; later ones come through open()
  }, []);

  const save = useCallback((made: Made<T>) => keepSession(tool, documentId, id, made), [tool, documentId, id]);
  /** The next work is a new entry in History, not this one overwritten. */
  const startNew = useCallback(() => { forgetSession(tool, documentId); setId(crypto.randomUUID()); }, [tool, documentId]);

  const job = useJob(tool, documentId);
  useEffect(() => {
    if (job?.status === "done" && job.sessionId) put(job.sessionId, job.made as T);
    if (job && job.status !== "running") clearJob(tool, documentId);
  }, [job, tool, documentId, put]);

  /** `make` answers null when the server made nothing; `texts` say so, and that it is ready (when nobody is watching). */
  const generate = (label: string, make: () => Promise<Made<T> | null>, texts: { nothing: string; ready: string; retry: () => void; meta?: string }) => {
    startJob(tool, documentId, label, async () => {
      const made = await make();
      if (!made) throw new NothingMade(texts.nothing);
      const fresh = crypto.randomUUID();
      keepSession(tool, documentId, fresh, made);
      return { sessionId: fresh, made: made.data };
    }, {
      onError: (e) => { if (e instanceof NothingMade) toast.error(e.line); else toast.apiError(e, { onRetry: texts.retry }); },
      ready: () => toast.success(texts.ready),
      meta: texts.meta,
    });
  };

  return { id, open, save, startNew, job, generating: job?.status === "running", generate };
}
