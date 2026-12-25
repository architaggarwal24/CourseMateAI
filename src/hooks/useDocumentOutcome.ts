"use client";

import { useEffect, useRef } from "react";
import { toast } from "@/lib/toast";
import type { DocumentInfo, DocumentStatus } from "@/lib/study/documents";
import { isInFlight } from "@/lib/study/documents";

/** Says how a document we watched being processed turned out (not one that was already finished on load). */
export function useDocumentOutcome(doc: Pick<DocumentInfo, "status" | "filename" | "error"> | null | undefined) {
  const previousStatus = useRef<DocumentStatus | undefined>(undefined);
  useEffect(() => {
    const previous = previousStatus.current;
    previousStatus.current = doc?.status;
    if (!doc || !previous || !isInFlight(previous)) return;
    if (doc.status === "ready") toast.success(`${doc.filename} is ready to study`);
    else if (doc.status === "failed") toast.error(doc.error || `${doc.filename} could not be processed`);
  }, [doc?.status]); // eslint-disable-line react-hooks/exhaustive-deps
}
