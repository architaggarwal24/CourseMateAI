// Small text helpers the study tools share:
// comparison keys and answer matching.
import { HttpError } from "../http";
import { TOPIC_CHARS } from "@/lib/study/limits";


/** Normalised text: lower case, every run of non-word characters one space. Duplicate checks and keys. */
export const questionKey = (text: string) => String(text ?? "").toLowerCase().replace(/[^\p{L}\p{N}_]+/gu, " ").trim();

const norm = (text: unknown) => [...String(text ?? "").normalize("NFKC").toLowerCase()].filter((c) => /[\p{L}\p{N}]/u.test(c)).join("");

/** Same answer, ignoring case, spacing and punctuation (any script). */
export function sameAnswer(a: unknown, b: unknown): boolean {
  const na = norm(a), nb = norm(b);
  if (na || nb) return na === nb;
  return String(a ?? "").trim().toLowerCase() === String(b ?? "").trim().toLowerCase();
}

export function validateTopic(topic: unknown, field = "topic"): string {
  const t = typeof topic === "string" ? topic.trim() : "";
  if (!t) throw new HttpError(400, "invalid_input", "Topic is required", null, { field });
  if (t.length > TOPIC_CHARS) throw new HttpError(400, "invalid_input", `Topic is too long (max ${TOPIC_CHARS} characters)`, null, { field });
  return t;
}

export function cleanText(v: unknown, limit: number, squash = false): string {
  const s = String(v ?? "");
  return (squash ? s.split(/\s+/).filter(Boolean).join(" ") : s.trim()).slice(0, limit);
}

// ── answer options ───────────────────────────────────────────────────────────────────────────────────────────
// "A. ", "B) ", "(C) ", "D: " or "A - ": the separator AND whitespace, so "B-cell" or "A deterministic…" aren't labels.
const LABEL = /^\s*\(?([A-Da-d])(?:[.):]\s+|\s+[-–—]\s+)/;

/** Remove "A. " style labels, only when the options are labelled A, B, C, D… in order. */
export function stripOptionPrefixes(options: unknown[]): string[] {
  const opts = options.map((o) => String(o));
  const letters: string[] = [];
  for (const o of opts) {
    const m = LABEL.exec(o);
    if (!m) return opts.map((x) => x.trim());
    letters.push(m[1].toUpperCase());
  }
  if (letters.join() !== opts.map((_, i) => String.fromCharCode(65 + i)).join()) return opts.map((x) => x.trim());
  return opts.map((o) => o.replace(LABEL, "").trim());
}

/** The option `answer` stands for ("B", "B. text", the text itself, …), or null when it can't be told. */
export function normalizeCorrectAnswer(answer: unknown, options: string[], questionType = "MCQ"): string | null {
  const a = String(answer ?? "").trim();
  if (!a || !options.length) return null;
  if (questionType === "True/False" || (options.length === 2 && options[0] === "True" && options[1] === "False")) {
    const low = a.toLowerCase().replace(/^[ .!]+|[ .!]+$/g, "");
    if (["true", "t", "yes", "a", "1"].includes(low) || low.startsWith("true")) return "True";
    if (["false", "f", "no", "b", "2"].includes(low) || low.startsWith("false")) return "False";
    return null;
  }
  if (options.includes(a)) return a;
  if (a.length === 1 && "ABCD".includes(a.toUpperCase())) return options[a.toUpperCase().charCodeAt(0) - 65] ?? null;
  const m = LABEL.exec(a);
  if (m) return options[m[1].toUpperCase().charCodeAt(0) - 65] ?? null;
  const stripped = stripOptionPrefixes(options);
  const body = stripOptionPrefixes([a])[0].toLowerCase().trim();
  if (body) {
    const exact = options.find((_, i) => stripped[i].toLowerCase().trim() === body);
    if (exact) return exact;
    const hits = options.filter((_, i) => {
      const s = stripped[i].toLowerCase();
      return s.trim() && (s.includes(body) || body.includes(s));
    });
    if (hits.length === 1) return hits[0];
  }
  return null;
}

export const newId = () => crypto.randomUUID().replace(/-/g, "");
