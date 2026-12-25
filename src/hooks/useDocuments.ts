import { useCallback, useEffect, useMemo } from "react";
import { create } from "zustand";
import { useAuth } from "@/contexts/AuthContext";
import { deleteDocument, fetchDocument, fetchDocuments, type DocumentInfo } from "@/lib/study/documents";
import { isInFlight, POLL_INTERVAL_MS, SLOW_POLL_AFTER, SLOW_POLL_INTERVAL_MS } from "@/lib/study/documents";
import { sendUpload, startUpload } from "@/lib/study/upload";
import { restoreItem } from "@/lib/study/trash";
import { useCourses } from "@/hooks/useCourses";

interface DocumentStore {
  // ── Documents: the SERVER is the source of truth (status, filename, expiry). This is only a cache of
  // what it last said; nothing about a document is remembered client-side on its own.
  documents: Record<string, DocumentInfo>;      // keyed by session id (= document id)
  documentsOwner: string | null;                // whose documents these are; reset when the account changes
  documentsLoaded: boolean;
  /** Why the list didn't load; null once it is in. */
  documentsError: unknown;
  loadDocuments: (owner: string) => Promise<void>;
  refreshDocument: (sessionId: string) => Promise<DocumentInfo | null>;
  /** Upload a PDF. With an id it replaces (or re-creates) that document; without one the server picks the id.
   *  With a course id the PDF joins that course. */
  uploadDocument: (sessionId: string | undefined, file: File, courseId?: string) => Promise<DocumentInfo>;
  /** Move a PDF to the Trash, on the server and here, and out of its courses. */
  removeDocument: (sessionId: string) => Promise<void>;
  /** Take a PDF (or a whole course) out of the Trash: it is back in the lists. */
  restore: (id: string) => Promise<void>;
  clearDocuments: () => void;
}

// ── Polling: one timer per document that is still being processed ───────────────
interface Poller { timer?: ReturnType<typeof setTimeout>; polls: number; failures: number }
const pollers = new Map<string, Poller>();
const MAX_POLL_FAILURES = 5;

/** Stop following one document, or all of them (logout, tests). */
export function stopDocumentPolling(sessionId?: string) {
  const ids = sessionId ? [sessionId] : Array.from(pollers.keys());
  for (const id of ids) {
    clearTimeout(pollers.get(id)?.timer);
    pollers.delete(id);
  }
}

/** A course shows its PDFs: whatever changes a PDF here has the courses read again. */
function coursesChanged(documentId?: string) {
  const courses = useCourses.getState();
  if (!documentId || courses.courses.some((c) => c.documents.some((d) => d.id === documentId))) void courses.load(true);
}

function startPolling(sessionId: string, get: () => DocumentStore) {
  if (pollers.has(sessionId)) return;                 // already being followed (any number of components)
  const poller: Poller = { polls: 0, failures: 0 };
  pollers.set(sessionId, poller);

  const tick = async () => {
    if (pollers.get(sessionId) !== poller) return;    // stopped meanwhile
    poller.polls++;
    let doc: DocumentInfo | null | undefined;
    try {
      doc = await get().refreshDocument(sessionId);
      poller.failures = 0;
    } catch {
      if (++poller.failures >= MAX_POLL_FAILURES) { pollers.delete(sessionId); return; }
      doc = get().documents[sessionId];               // keep the last known state, try again
    }
    if (pollers.get(sessionId) !== poller) return;
    if (doc && isInFlight(doc.status)) {
      poller.timer = setTimeout(tick, poller.polls > SLOW_POLL_AFTER ? SLOW_POLL_INTERVAL_MS : POLL_INTERVAL_MS);
    } else {
      pollers.delete(sessionId);                      // ready / failed / gone: nothing left to wait for
      coursesChanged(sessionId);
    }
  };
  poller.timer = setTimeout(tick, POLL_INTERVAL_MS);
}

export const useDocumentStore = create<DocumentStore>()((set, get) => ({
  documents: {},
  documentsOwner: null,
  documentsLoaded: false,
  documentsError: null,

  loadDocuments: async (owner: string) => {
    if (get().documentsOwner !== owner) {             // a different account: forget the previous one's documents
      stopDocumentPolling();
      set({ documents: {}, documentsOwner: owner, documentsLoaded: false, documentsError: null });
    }
    if (get().documentsLoaded) return;
    let list: DocumentInfo[];
    try { list = await fetchDocuments(); } catch (e) {
      if (get().documentsOwner === owner && !get().documentsLoaded) set({ documentsError: e });
      return;
    }
    if (get().documentsOwner !== owner) return;       // the account changed while we were waiting
    set({ documents: Object.fromEntries(list.map((d) => [d.id, d])), documentsLoaded: true, documentsError: null });
    list.filter((d) => isInFlight(d.status)).forEach((d) => startPolling(d.id, get));
  },

  refreshDocument: async (sessionId: string) => {
    const doc = await fetchDocument(sessionId);
    const documents = { ...get().documents };
    if (doc) documents[sessionId] = doc;
    else delete documents[sessionId];                 // the server dropped it (expired): so do we
    set({ documents });
    return doc;
  },

  uploadDocument: async (sessionId: string | undefined, file: File, courseId?: string) => {
    // The browser reads the PDF and the server accepts it (queued); then the file and the pages go up in the
    // background, each answer moving the document on (reading -> indexing -> ready). Polling covers a reload.
    const { document, reused, read } = await startUpload(file, sessionId, courseId);
    const put = (doc: DocumentInfo) => set({ documents: { ...get().documents, [doc.id]: doc } });
    put(document);
    if (!reused) {
      void sendUpload(document.id, file, read, put).catch((e: unknown) => {
        const current = get().documents[document.id];
        if (current && isInFlight(current.status)) {
          put({ ...current, status: "failed", error: e instanceof Error ? e.message : "The upload stopped. Please try again." });
          stopDocumentPolling(document.id);
          coursesChanged(document.id);
        }
      });
    }
    if (isInFlight(document.status)) startPolling(document.id, get);
    if (courseId) coursesChanged();
    return document;
  },

  removeDocument: async (sessionId: string) => {
    await deleteDocument(sessionId);
    stopDocumentPolling(sessionId);
    const documents = { ...get().documents };
    delete documents[sessionId];
    set({ documents });
    coursesChanged(sessionId);
  },

  restore: async (id: string) => {
    await restoreItem(id);
    coursesChanged();
    if (!get().documentsLoaded) return;                             // read when a screen first shows them
    const owner = get().documentsOwner;
    const list = await fetchDocuments().catch(() => null);          // offline since: the list catches up on a reload
    if (list && get().documentsOwner === owner) set({ documents: Object.fromEntries(list.map((d) => [d.id, d])) });
  },

  clearDocuments: () => {
    stopDocumentPolling();
    set({ documents: {}, documentsOwner: null, documentsLoaded: false, documentsError: null });
  },
}));

const NO_DOCUMENTS: Record<string, DocumentInfo> = {};

/**
 * The logged-in user's documents as the server lists them (most recently used first). Loads the list once,
 * follows any document that is still being processed, and forgets everything when the account changes.
 */
export function useDocuments() {
  const { user } = useAuth();
  const owner = user ? String(user.user_id) : null;
  const loadDocuments = useDocumentStore((s) => s.loadDocuments);
  const clearDocuments = useDocumentStore((s) => s.clearDocuments);
  const documents = useDocumentStore((s) => (s.documentsOwner === owner ? s.documents : NO_DOCUMENTS));
  const loaded = useDocumentStore((s) => s.documentsOwner === owner && s.documentsLoaded);

  const error = useDocumentStore((s) => (s.documentsOwner === owner ? s.documentsError : null));
  const retry = useCallback(() => { if (owner) void loadDocuments(owner); }, [owner, loadDocuments]);

  useEffect(() => {
    if (owner) void loadDocuments(owner);
    else clearDocuments();                            // logged out: forget the last account's documents, stop polling
  }, [owner, loadDocuments, clearDocuments]);

  const list = useMemo(
    () => Object.values(documents).filter((d) => d.kind !== "course").sort((a, b) => (a.last_used_at < b.last_used_at ? 1 : a.last_used_at > b.last_used_at ? -1 : 0)),
    [documents],
  );
  return { documents, list, loaded, error, retry };
}

/** The server's view of one document (null when it has none with that id). */
export function useDocument(documentId: string | undefined) {
  const { documents, loaded, error, retry } = useDocuments();
  return { document: documentId ? documents[documentId] ?? null : null, loaded, error, retry };
}
