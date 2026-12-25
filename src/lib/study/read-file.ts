// Reading a study file in the browser, so the Worker never parses one (that would not fit its CPU limit): a PDF's text
// page by page through pdf.js; Word, PowerPoint, Excel and text through convert.ts; a photo is one page with no text.
import { loadPdfJs } from "@/lib/study/pdf";
import { ApiError } from "@/lib/api";
import { formatOf } from "./formats";

const NO_TEXT_MESSAGE =
  "No readable text was found in this PDF. It may be a scanned or image-only document: try a text-based PDF (or run OCR on it first).";
/** A page with fewer letters than this has no real text layer. */
const SCANNED_PAGE_CHARS = 20;

export interface ReadPdf {
  pageCount: number;
  pages: { page: number; text: string }[];
  /** SHA-256 of the file, hex. */
  hash: string;
  textChars: number;
  /** Pages with no text layer, for the AI to read from a picture of the page (a scan, a photo). */
  ocr?: number[];
}

async function sha256Hex(data: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", data);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Each page's text, in reading order. A scanned PDF (most pages without a text layer) lists those pages in `ocr`, to
 * be read by the AI; a normal PDF's few blank pages are just blank (no AI reading spent on them).
 */
export async function readPdf(file: File): Promise<ReadPdf> {
  const buf = await file.arrayBuffer();
  const hash = await sha256Hex(buf);
  const pdfjs = await loadPdfJs();
  let pdf;
  try {
    pdf = await pdfjs.getDocument({ data: new Uint8Array(buf.slice(0)), isEvalSupported: false }).promise;
  } catch {
    throw new ApiError(400, { code: "invalid_file", message: "That file doesn't look like a valid PDF.", action: "reupload", details: null });
  }
  const pages: ReadPdf["pages"] = [];
  let textChars = 0;
  try {
    for (let n = 1; n <= pdf.numPages; n++) {
      const page = await pdf.getPage(n);
      const content = await page.getTextContent();
      const text = content.items
        .map((it) => ("str" in it ? it.str + (it.hasEOL ? "\n" : " ") : ""))
        .join("").replace(/[ \t]+\n/g, "\n").trim();
      textChars += text.replace(/\s+/g, "").length;
      pages.push({ page: n, text });
      page.cleanup();
    }
  } finally {
    void pdf.destroy();
  }
  const bare = pages.filter((p) => p.text.replace(/\s+/g, "").length < SCANNED_PAGE_CHARS).map((p) => p.page);
  if (bare.length * 2 > pages.length) return { pageCount: pages.length, pages, hash, textChars, ocr: bare };
  if (textChars < 20) {
    throw new ApiError(400, { code: "no_text", message: NO_TEXT_MESSAGE, action: "reupload", details: null });
  }
  return { pageCount: pages.length, pages, hash, textChars };
}

/** Any file a course can hold, as pages of text with its fingerprint (a PDF through pdf.js, the rest in convert.ts). */
export async function readDocument(file: File): Promise<ReadPdf> {
  if (formatOf(file.name) === "pdf" || (!formatOf(file.name) && file.type === "application/pdf")) return readPdf(file);
  const buf = await file.arrayBuffer();
  const hash = await sha256Hex(buf);
  if (formatOf(file.name) === "image") return { pageCount: 1, pages: [{ page: 1, text: "" }], hash, textChars: 0, ocr: [1] };
  const { readOtherDocument } = await import("./convert");          // loaded only when such a file is added
  return { ...(await readOtherDocument(file, buf)), hash };
}
