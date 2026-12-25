// Undo instead of "Are you sure?" (Gmail): the change shows at once, an Undo toast stays for UNDO_MS, and only then
// is the request sent (a DELETE: lib/api/client.ts keeps those alive while the page closes). Undo puts it back and nothing is sent. Leaving or hiding the page sends whatever is pending
// (so nothing is lost), and a change the server refuses is put back with the error.
import { toast } from "@/lib/toast";

export const UNDO_MS = 8000;

/** "Done", for a change that has already happened: the toast offers to take it back. */
export const doneWithUndo = (message: string, onUndo: () => void): number => toast.success(message, { duration: UNDO_MS, onUndo });

interface Pending { run: () => void }
const pending = new Set<Pending>();

export interface UndoableOptions {
  /** What the toast says, e.g. "biology.pdf deleted". */
  message: string;
  /** Send the change (after the undo window). */
  commit: () => Promise<unknown>;
  /** Put it back on screen (Undo, or the change failed). */
  undo: () => void;
}

export function undoable({ message, commit, undo }: UndoableOptions): void {
  let toastId = 0;                                                     // the page is going away: the toast goes too
  const entry: Pending = {
    run: () => {
      pending.delete(entry);
      clearTimeout(timer);
      toast.dismiss(toastId);
      void commit().catch((e) => {
        undo();
        toast.apiError(e);
      });
    },
  };
  const timer = setTimeout(entry.run, UNDO_MS);
  pending.add(entry);
  toastId = doneWithUndo(message, () => {
    if (!pending.delete(entry)) return;                                // already sent
    clearTimeout(timer);
    undo();
  });
  ensureFlushOnLeave();
}

/** Send every change still waiting for its undo window (the page is going away). */
export function flushUndoables(): void {
  for (const entry of [...pending]) entry.run();
}

let listening = false;
function ensureFlushOnLeave() {
  if (listening || typeof window === "undefined") return;
  listening = true;
  window.addEventListener("pagehide", flushUndoables);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") flushUndoables(); });
}
