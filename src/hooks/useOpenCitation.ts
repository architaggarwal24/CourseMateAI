"use client";

import { useCallback, useRef, useState } from "react";
import type { Citation } from "@/lib/study/citations";

/** The passage open in the PDF viewer beside Chat or Notes. Closing it puts focus back on the [n] that opened it. */
export function useOpenCitation() {
  const [open, setOpen] = useState<Citation | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const setOpenCitation = useCallback((c: Citation | null) => {
    if (c) opener.current = document.activeElement as HTMLElement | null;
    setOpen(c);
  }, []);
  const closeCitation = useCallback(() => {
    setOpen(null);
    requestAnimationFrame(() => opener.current?.focus?.({ preventScroll: true }));
  }, []);
  return { openCitation: open, setOpenCitation, closeCitation };
}
