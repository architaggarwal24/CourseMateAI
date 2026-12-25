// Page-linked citations in chat answers (server/study/core.ts makes them).
import type * as Api from "@/lib/api/types";
import { pageSpelled, type DocFormat } from "./formats";

/** A citation as the server sends it; `doc_format` is missing from answers saved before it was added. */
export type Citation = Api.Citation & { doc_format?: DocFormat | null };

const CITE_HREF = "#cite-";
/** A marker is [n]; [text](url) is a link. */
const MARKER = /\[(\d{1,2})\](?!\()/g;

/**
 * Turn the answer's [n] markers into links the markdown renderer shows as citation buttons - only numbers the
 * answer actually has a passage for, never inside code, and never a real markdown link like [text](url).
 */
export function linkCitations(markdown: string, count: number): string {
  if (!count) return markdown;
  return markdown.split(/(```[\s\S]*?```|`[^`\n]*`)/g).map((part, i) => {
    if (i % 2 === 1) return part;                                   // code: left exactly as it is
    return part.replace(MARKER, (m, d) => {
      const n = Number(d);
      return n >= 1 && n <= count ? `[\\[${n}\\]](${CITE_HREF}${n})` : m;
    });
  }).join("");
}

export function citationNumber(href: string | undefined): number | null {
  if (!href?.startsWith(CITE_HREF)) return null;
  const n = Number(href.slice(CITE_HREF.length));
  return Number.isInteger(n) && n > 0 ? n : null;
}

/** "biology.pdf, page 4" ("cells.pptx, slide 4") for screen readers and titles. */
export function citationText(c: Citation): string {
  return [c.doc_name, c.page ? pageSpelled(c.doc_name ?? "", c.page) : null].filter(Boolean).join(", ") || `source ${c.n}`;
}

/** The passages an answer cites with [n], in the order they are first cited. */
export function citedIn(markdown: string, citations: Citation[]): Citation[] {
  const numbers = new Set([...markdown.matchAll(MARKER)].map((m) => Number(m[1])));
  return [...numbers].flatMap((n) => citations.find((c) => c.n === n) ?? []);
}

/** The same, then the passages it was given and does not cite. */
export function citedFirst(markdown: string, citations: Citation[]): Citation[] {
  const cited = citedIn(markdown, citations);
  return [...cited, ...citations.filter((c) => !cited.includes(c))];
}
