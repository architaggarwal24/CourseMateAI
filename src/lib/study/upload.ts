// Uploading a file to the Worker, once it has been read here (read-file.ts):
//   POST /upload (startUpload)  ->  PUT /documents/{id}/file  ->  POST /documents/{id}/pages, in batches.
// Only a PDF's file is stored, so for the other kinds the PUT is skipped and the pages go straight up.
// Scanned PDFs and photos: pages with no text layer are listed in `ocr`; after the text pages, each is
// drawn to a JPEG here and sent alone to POST /documents/{id}/ocr, where a model that can see writes out its text.
import { loadPdfJs } from "@/lib/study/pdf";
import { ApiError, api, at } from "@/lib/api";
import type { UploadResponse } from "@/lib/api/types";
import type { DocumentInfo } from "./documents";
import { formatOf } from "./formats";
import { canvasJpeg, IMAGE_MAX_PX, shrinkImage } from "./images";
import { readDocument, type ReadPdf } from "./read-file";

export const PAGES_PER_BATCH = 20;

/**
 * Start an upload (with a document id: replace that document). The browser reads the file first (its pages and
 * fingerprint); the server checks the plan and answers with the document (queued), or with the document already there
 * (`reused`). Then `sendUpload` sends the file and the pages.
 */
export async function startUpload(file: File, sessionId?: string, courseId?: string): Promise<UploadResponse & { read: ReadPdf }> {
  const read = await readDocument(file);
  const started = await api.POST<UploadResponse>("/upload", {
    body: { filename: file.name, size: file.size, pages: read.pageCount, file_hash: read.hash, session_id: sessionId, course_id: courseId,
      ...(read.ocr?.length ? { ocr_pages: read.ocr.length } : {}) },
  });
  return { ...started, read };
}

/** Busy or offline (worth another try), as opposed to a refusal (a plan limit, a bad file). */
const transient = (e: unknown) => !(e instanceof ApiError) || e.status === 503 || (e.status === 429 && e.code === "rate_limited");

async function withRetries<T>(send: () => Promise<T>): Promise<T> {
  for (let tries = 1; ; tries++) {
    try {
      return await send();
    } catch (e) {
      if (tries >= 3 || !transient(e)) throw e;
      await new Promise((r) => setTimeout(r, 1500 * tries));
    }
  }
}

/** A page of a PDF drawn as a JPEG at most IMAGE_MAX_PX on its long side (for the AI to read). */
async function pdfPageImage(pdf: { getPage: (n: number) => Promise<any> }, n: number): Promise<{ mime: string; data: string }> {
  const page = await pdf.getPage(n);
  const base = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: Math.min(3, IMAGE_MAX_PX / Math.max(base.width, base.height)) });
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(viewport.width); canvas.height = Math.ceil(viewport.height);
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: ctx, viewport }).promise;
  page.cleanup();
  const { mime, data } = canvasJpeg(canvas);
  return { mime, data };
}

/** Tests replace how a page becomes a picture (jsdom has no canvas). */
let pageImageForTests: ((file: File, page: number) => Promise<{ mime: string; data: string }>) | null = null;
export function setPageImageForTests(f: typeof pageImageForTests) { pageImageForTests = f; }

/** After POST /upload: the file (PDFs), the text pages in batches, then each page for the AI to read (scans, photos). */
export async function sendUpload(
  documentId: string, file: File, read: ReadPdf, onDocument: (doc: DocumentInfo) => void,
): Promise<DocumentInfo> {
  let doc: DocumentInfo | null = null;
  if (formatOf(file.name) === "pdf") {                                  // only a PDF's file is kept (for the viewer)
    doc = await api.PUT<DocumentInfo>(at`/documents/${documentId}/file`, { headers: { "content-type": "application/pdf" }, body: file });
    onDocument(doc);
  }
  const ocr = new Set(read.ocr ?? []);
  const textPages = read.pages.filter((p) => !ocr.has(p.page));
  for (let i = 0; i < textPages.length; i += PAGES_PER_BATCH) {
    const batch = textPages.slice(i, i + PAGES_PER_BATCH);
    const done = !ocr.size && i + PAGES_PER_BATCH >= textPages.length;
    doc = await withRetries(() => api.POST<DocumentInfo>(at`/documents/${documentId}/pages`, { body: { pages: batch, done } }));
    onDocument(doc);
  }
  if (ocr.size) {
    const order = [...ocr].sort((a, b) => a - b);
    type Pdf = { getPage: (n: number) => Promise<any>; destroy: () => Promise<void> };
    let pdf: Pdf | null = null as Pdf | null;
    try {
      for (const [i, page] of order.entries()) {
        let image: { mime: string; data: string };
        if (pageImageForTests) image = await pageImageForTests(file, page);
        else if (formatOf(file.name) === "image") image = await shrinkImage(file);
        else {
          if (!pdf) {
            const pdfjs = await loadPdfJs();
            pdf = (await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false }).promise) as unknown as Pdf;
          }
          image = await pdfPageImage(pdf!, page);
        }
        doc = await withRetries(() => api.POST<DocumentInfo>(at`/documents/${documentId}/ocr`, { body: { page, ...image, done: i === order.length - 1 } }));
        onDocument(doc);
      }
    } finally {
      if (pdf) void pdf.destroy().catch(() => {});
    }
  }
  return doc!;
}
