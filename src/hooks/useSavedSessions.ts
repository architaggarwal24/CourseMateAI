"use client";

import { useCallback, useEffect, useState } from "react";
import { deleteSession, loadMetadata } from "@/lib/study/sessions";
import { undoable } from "@/lib/undo";
import type { SessionMeta } from "@/types";

export type SavedSession = [id: string, meta: SessionMeta & { title?: string }];

/**
 * The study sessions this browser remembers, newest first (History's drawer and its page). Removing one hides it at
 * once, with Undo; it leaves storage when the undo window closes.
 */
export function useSavedSessions() {
  const [all, setAll] = useState<SavedSession[]>([]);
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set());     // deleted, inside the undo window

  const reload = useCallback(() => {
    const entries = (Object.entries(loadMetadata()) as SavedSession[]).filter(([, m]) => m.type !== "arena" && m.type !== "battle");
    setAll(entries.sort((a, b) => new Date(b[1].updated).getTime() - new Date(a[1].updated).getTime()));
  }, []);
  useEffect(() => { reload(); }, [reload]);

  const hide = (id: string, on: boolean) =>
    setHidden((h) => { const next = new Set(h); if (on) next.add(id); else next.delete(id); return next; });
  const remove = (id: string) => {
    hide(id, true);
    undoable({
      message: "Session deleted",
      undo: () => hide(id, false),
      commit: async () => { deleteSession(id); reload(); hide(id, false); },
    });
  };

  return { sessions: all.filter(([id]) => !hidden.has(id)), remove, reload };
}
