// The logged-in user's documents: the server's list of them, and their processing stages as labels and steps. (The
// server is the only source of truth for a document and its status.)
import { ApiError, api, at } from "@/lib/api";
import type { DocumentOut } from "@/lib/api/types";

export type DocumentInfo = DocumentOut;
export type DocumentStatus = DocumentInfo["status"];

/** All of them, most recently used first. */
export const fetchDocuments = async () => (await api.GET<{ documents: DocumentInfo[] }>("/documents")).documents;

/** One document, or null when the server no longer has it (expired, deleted, never uploaded). */
export async function fetchDocument(documentId: string): Promise<DocumentInfo | null> {
  try {
    return await api.GET<DocumentInfo>(at`/documents/${documentId}`);
  } catch (err) {
    if (err instanceof ApiError && err.code === "document_not_found") return null;
    throw err;
  }
}

/** Move a document to the Trash. */
export async function deleteDocument(documentId: string): Promise<void> {
  await api.DELETE(at`/documents/${documentId}`);
}

/** The happy path, in order. `failed` and `needs_reindex` are side exits, not steps. */
export const STAGES: { status: DocumentStatus; label: string }[] = [
  { status: "queued", label: "Queued" },
  { status: "reading", label: "Reading PDF" },
  { status: "indexing", label: "Indexing" },
  { status: "ready", label: "Ready" },
];

export const POLL_INTERVAL_MS = 1000;
export const SLOW_POLL_INTERVAL_MS = 3000;   // after a while, big PDFs don't need a request every second
export const SLOW_POLL_AFTER = 30;           // polls

/** Still being processed - keep polling. */
export function isInFlight(status: DocumentStatus | undefined): boolean {
  return status === "queued" || status === "reading" || status === "indexing";
}

export function stageIndex(status: DocumentStatus): number {
  return STAGES.findIndex((s) => s.status === status);
}

export function stageLabel(status: DocumentStatus): string {
  switch (status) {
    case "failed":
      return "Failed";
    default:
      return STAGES.find((s) => s.status === status)?.label ?? status;
  }
}

/** One short line for the current state, e.g. for a tooltip or a screen reader. */
export function describeDocument(doc: DocumentInfo): string {
  switch (doc.status) {
    case "ready":
      return `${doc.filename} is ready`;
    case "failed":
      return doc.error || `${doc.filename} could not be processed`;
    default:
      return `${doc.filename}: ${stageLabel(doc.status).toLowerCase()}…`;
  }
}
