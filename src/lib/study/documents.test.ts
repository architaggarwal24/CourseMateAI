import { describe, expect, it } from "vitest";
import { describeDocument, isInFlight } from "@/lib/study/documents";
import type { DocumentInfo } from "@/lib/study/documents";

const doc = (status: DocumentInfo["status"], extra: Partial<DocumentInfo> = {}): DocumentInfo => ({
  id: "s1", filename: "notes.pdf", file_hash: "h", status, error: null, chunks: null,
  embedding_model: null, created_at: "t", last_used_at: "t", ...extra,
});

describe("document stages", () => {
  it("only queued, reading and indexing are in flight", () => {
    expect((["queued", "reading", "indexing"] as const).every(isInFlight)).toBe(true);
    expect((["ready", "failed"] as const).some(isInFlight)).toBe(false);
    expect(isInFlight(undefined)).toBe(false);
  });

  it("describes a document in one line, using the server's error text for failures", () => {
    expect(describeDocument(doc("indexing"))).toBe("notes.pdf: indexing…");
    expect(describeDocument(doc("ready"))).toBe("notes.pdf is ready");
    expect(describeDocument(doc("failed", { error: "No readable text was found." }))).toBe("No readable text was found.");
  });
});
