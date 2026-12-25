// What a search found, made ready for a prompt and for the citations shown under an answer.
import { formatOf, pageLabel, type DocFormat } from "@/lib/study/formats";
import { HttpError } from "../http";
import type { Passage } from ".";

const SNIPPET_CHARS = 220;
const QUOTE_CHARS = 1200;

/** `doc_format`: what kind of file the document is, from the server's own record of it (the PDF viewer opens a PDF
 *  and shows any other kind as its text); a file's name doesn't say. */
interface Citation { n: number; doc_id: string; doc_name: string | null; doc_format: DocFormat | null; page: number | null; label: string; snippet: string; text: string }

export interface Retrieval { passages: Passage[]; citations: Citation[]; sources: string[]; best: number | null }

const norm = (t: string) => t.toLowerCase().split(/\s+/).filter(Boolean).join(" ");

/** Drop passages another (more relevant) one already contains, and number the rest as citations. */
export function toRetrieval(found: Passage[]): Retrieval {
  const kept: Passage[] = [];
  const seen: string[] = [];
  for (const p of found) {
    const text = norm(p.text);
    if (!text || seen.some((s) => s.includes(text))) continue;
    for (let i = seen.length - 1; i >= 0; i--) if (text.includes(seen[i])) { kept.splice(i, 1); seen.splice(i, 1); }
    kept.push(p);
    seen.push(text);
  }
  const citations = kept.map((p, i) => {
    const text = p.text.split(/\s+/).join(" ");
    const label = pageLabel(p.documentName, p.page);
    return {
      n: i + 1, doc_id: p.documentId, doc_name: p.documentName || null, doc_format: formatOf(p.documentName), page: p.page || null, label,
      snippet: text.slice(0, SNIPPET_CHARS) + (text.length > SNIPPET_CHARS ? "…" : ""), text: text.slice(0, QUOTE_CHARS),
    };
  });
  return {
    passages: kept, citations, sources: [...new Set(citations.map((c) => c.label).filter(Boolean))],
    best: kept.length ? Math.max(...kept.map((p) => p.score)) : null,
  };
}

/** The passages as the prompts expect them: "[n] (label)" then the text, so an answer can cite [n]. */
export function numberedContext(r: Retrieval): string {
  return r.citations.map((c) => `[${c.n}] (${c.label})\n${r.passages[c.n - 1].text}`).join("\n\n");
}

/** How many passages a request asks for (`top_k`): 1 to 20, five when it does not say. */
export function topKFrom(v: unknown): number {
  if (v === undefined || v === null) return 5;
  if (typeof v !== "number" || !Number.isInteger(v) || v < 1 || v > 20) throw new HttpError(400, "invalid_input", "top_k must be between 1 and 20");
  return v;
}
