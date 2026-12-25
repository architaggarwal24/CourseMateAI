"use client";

import { AlertCircle, CheckCircle, FileText, Loader2, RefreshCw, Upload } from "@/components/ui/icons";
import { Button } from "@/components/ui";
import DropOverlay from "@/components/ui/DropOverlay";
import { useDocument } from "@/hooks/useDocuments";
import { useDocumentOutcome } from "@/hooks/useDocumentOutcome";
import { useDocumentUpload } from "@/hooks/useDocumentUpload";
import { useFileDrop } from "@/hooks/useFileDrop";
import { describeDocument, isInFlight, STAGES, stageIndex, stageLabel, type DocumentStatus } from "@/lib/study/documents";
import { DOCUMENT_ACCEPT, DOCUMENT_KINDS } from "@/lib/study/formats";

/**
 * The Arena's uploader: a file for the arena's own session (the Study workspace has workspace/DocumentHeader). It
 * follows the server's record of the document through its stages (queued, reading, indexing, ready), so it survives
 * reloads and notices when the server has dropped the document. A file dropped anywhere on the page, or pasted
 * outside a text box, uploads too.
 */
export default function FileUploader({ sessionId }: { sessionId: string }) {
  const { document: doc, loaded, error, retry } = useDocument(sessionId);
  const { inputRef, uploading, uploadMany, pick, signedIn } = useDocumentUpload(sessionId);
  useDocumentOutcome(doc);
  const { dragging } = useFileDrop((files) => void uploadMany(files), { enabled: signedIn });

  return (
    <div className="relative">
      <DropOverlay show={dragging} title="Drop your file anywhere" hint={`${DOCUMENT_KINDS}. Release to upload`} />
      <input ref={inputRef} type="file" accept={DOCUMENT_ACCEPT} className="hidden" aria-label="Choose a file" disabled={uploading || !signedIn || !loaded}
        onChange={(e) => { const files = Array.from(e.target.files ?? []); if (files.length) void uploadMany(files); }} />
      {doc ? (
        <DocumentChip filename={doc.filename} status={doc.status} message={describeDocument(doc)} onPickFile={uploading || doc.kind === "course" ? undefined : pick} />
      ) : error && signedIn ? (
        <Button onClick={retry} title="Your documents didn't load"><RefreshCw size={16} aria-hidden="true" />Load my documents again</Button>
      ) : (
        <Button onClick={pick} disabled={!signedIn || !loaded} loading={uploading} title={signedIn ? "Click, or drop a file anywhere on the page" : "Log in to upload"}>
          {!uploading && <Upload size={16} aria-hidden="true" />}
          {!signedIn ? "Log in to upload" : uploading ? "Uploading…" : !loaded ? "Checking…" : "Upload PDF"}
        </Button>
      )}
    </div>
  );
}

/** The document as the server reports it: a stage tracker while it is processed, then ready or failed. */
function DocumentChip({ filename, status, message, onPickFile }: {
  filename: string; status: DocumentStatus; message: string; onPickFile?: () => void;
}) {
  const step = stageIndex(status);
  const label = stageLabel(status);

  if (isInFlight(status)) {
    return (
      <div className="flex flex-col gap-1.5 px-3 py-2 rounded-lg bg-panel border border-line text-fg text-sm min-w-[190px]"
           role="status" aria-live="polite" aria-label={message}>
        <div className="flex items-center gap-2">
          <Loader2 size={14} className="shrink-0 animate-spin text-ink-blue" aria-hidden="true" />
          <span className="max-w-[120px] truncate text-xs font-medium" title={filename}>{filename}</span>
          <span className="ml-auto text-xs font-medium whitespace-nowrap text-fg-2">{label}…</span>
        </div>
        <div className="flex gap-1" aria-hidden="true">
          {STAGES.map((stage, i) => (
            <div
              key={stage.status}
              title={stage.label}
              className={`h-1 flex-1 rounded-full ${i < step ? "bg-accent-blue" : i === step ? "bg-accent-blue animate-pulse" : "bg-line"}`}
            />
          ))}
        </div>
      </div>
    );
  }

  if (status === "failed") {
    return (
      <div className="flex items-center gap-2 px-3 py-2 rounded-lg border border-ink-red bg-panel text-sm max-w-[320px] text-fg" role="alert">
        <AlertCircle size={15} aria-hidden="true" className="shrink-0 text-ink-red" />
        <span className="text-xs min-w-0">
          <span className="block font-medium truncate" title={filename}>{filename}: {label.toLowerCase()}</span>
          <span className="block text-fg-2 line-clamp-2" title={message}>{message}</span>
        </span>
        {onPickFile && <Button size="sm" onClick={onPickFile} className="ml-1 shrink-0">Try again</Button>}
      </div>
    );
  }

  return (
    <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-panel border border-line text-fg text-sm">
      <CheckCircle size={15} className="shrink-0 text-ink-green" aria-hidden="true" />
      <FileText size={14} className="shrink-0 text-fg-muted" aria-hidden="true" />
      <span className="max-w-[140px] truncate text-xs font-medium" title={filename}>{filename}</span>
      {onPickFile && (
        <Button size="sm" variant="ghost" icon onClick={onPickFile} title="Replace PDF" aria-label="Replace PDF"><RefreshCw size={13} /></Button>
      )}
    </div>
  );
}
