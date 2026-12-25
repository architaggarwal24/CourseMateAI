// Asking a question: the streaming endpoint (POST /chat/stream, Server-Sent Events) with incremental text, and the
// plain endpoint (POST /chat) as the fallback when the stream cannot be used.
//
// Frames: `token` {text} ... then `sources` {sources, citations, coverage, needs_clarification, rewards}; a failure after the first
// token is an `error` event in the unified error shape, a failure before it is an ordinary HTTP error.
import { api, apiResponse, throwForResponse } from "../api/client";
import { ApiError } from "../api/errors";
import type { Citation } from "../study/citations";
import type { AttachmentPayload } from "./attachments";

export interface ChatAnswer {
  content: string;
  sources: string[];
  /** The passages the answer can cite as [n]: document, page and text (opens the PDF viewer). */
  citations: Citation[];
  /** The document doesn't contain what was asked ("I couldn't find that in your document"). */
  /** How well the course material covers it: "none" is an honest answer from outside the PDFs. */
  coverage?: "strong" | "weak" | "none" | "conversation";
  rewards?: any;
  /** "limited": today's AI budget sent it to a lighter model; "mana": the user's Mana paid for it (ai/budget.ts). */
  budget?: "limited" | "mana" | null;
  /** This user can buy Mana (a paid plan). */
  canTopUp?: boolean;
}

/** How the tutor teaches (server/chat/prompts.ts). */
export type TutorMode = "explain" | "socratic" | "quiz" | "simplify";

export interface AskOptions {
  question: string;
  sessionId: string;
  history: { role: string; content: string }[];
  /** How the tutor teaches (default: explain). */
  mode?: TutorMode;
  /** Called with each piece of the answer as it arrives. */
  onToken?: (text: string) => void;
  /** Called when the stream is abandoned for the plain endpoint: drop what was shown so far, the full answer follows. */
  onFallback?: () => void;
  /** Files attached to this question only (lib/chat/attachments.ts). */
  attachments?: AttachmentPayload[];
}

class StreamUnavailableError extends Error {
  constructor(message = "The answer stream ended before it was finished") {
    super(message);
    this.name = "StreamUnavailableError";
  }
}

// ── Server-Sent Events ──────────────────────────────────────────────────────────

export interface SseFrame { event: string; data: any }

/** The frames of an SSE body, in order, however the network happened to chunk them. */
export async function* readSse(body: ReadableStream<Uint8Array>): AsyncGenerator<SseFrame> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      buffer += decoder.decode(value, { stream: !done }).replace(/\r\n/g, "\n");
      let end: number;
      while ((end = buffer.indexOf("\n\n")) !== -1) {
        const frame = parseFrame(buffer.slice(0, end));
        buffer = buffer.slice(end + 2);
        if (frame) yield frame;
      }
      if (done) break;
    }
    const rest = parseFrame(buffer);                      // a final frame with no blank line after it
    if (rest) yield rest;
  } finally {
    reader.cancel().catch(() => {});                      // leaving early closes the connection
  }
}

function parseFrame(raw: string): SseFrame | null {
  let event = "message";
  const data: string[] = [];
  for (const line of raw.split("\n")) {
    if (line.startsWith(":") || !line) continue;          // comment / keep-alive
    if (line.startsWith("event:")) event = line.slice(6).trim();
    else if (line.startsWith("data:")) data.push(line.slice(5).replace(/^ /, ""));
  }
  if (data.length === 0) return null;
  try {
    return { event, data: JSON.parse(data.join("\n")) };
  } catch {
    return null;                                          // a malformed frame is skipped, not fatal
  }
}

// ── Streaming ───────────────────────────────────────────────────────────────────

/** Errors the server answered definitively: asking again another way would only repeat them. */
const isDefinite = (err: unknown): boolean => err instanceof ApiError && err.status >= 400 && err.status < 500;

const askBody = (opts: AskOptions) => ({
  question: opts.question, session_id: opts.sessionId, history: opts.history, top_k: 5, mode: opts.mode ?? "explain",
  ...(opts.attachments?.length ? { attachments: opts.attachments } : {}),
});

/** The server's last word on an answer (the stream's `sources` frame, or the plain endpoint's body). */
const answerFrom = (content: string, d: any): ChatAnswer => ({
  content,
  sources: Array.isArray(d?.sources) ? d.sources.map(String) : [],
  citations: Array.isArray(d?.citations) ? d.citations : [],
  coverage: d?.coverage,
  rewards: d?.rewards ?? undefined,
  budget: d?.budget === "limited" || d?.budget === "mana" ? d.budget : null,
  canTopUp: !!d?.can_top_up,
});

export async function streamChat(opts: AskOptions): Promise<ChatAnswer> {
  const response = await apiResponse("POST", "/chat/stream", { body: askBody(opts), headers: { accept: "text/event-stream" } });
  if (!response.body) throw new StreamUnavailableError("This browser can't read the answer as it streams");

  let content = "";
  let final: any = null;
  for await (const { event, data } of readSse(response.body)) {
    if (event === "token" && typeof data?.text === "string") {
      content += data.text;
      opts.onToken?.(data.text);
    } else if (event === "sources") {
      final = data;
    } else if (event === "error") {
      await throwForResponse(new Response(JSON.stringify(data), { status: 502, headers: { "Content-Type": "application/json" } }));
    }
  }
  if (!final) throw new StreamUnavailableError();
  return answerFrom(content, final);
}

/**
 * Stream the answer; if the stream can't be used (network trouble, a server error, a broken or empty stream) ask the
 * plain endpoint instead, unless the server gave its answer on purpose (not logged in, quota used up, document gone ...).
 */
export async function askChat(opts: AskOptions): Promise<ChatAnswer> {
  try {
    return await streamChat(opts);
  } catch (err) {
    if (isDefinite(err)) throw err;
    opts.onFallback?.();
    const data = await api.POST("/chat", { body: askBody(opts) });
    return answerFrom(String(data?.content ?? ""), data);
  }
}
