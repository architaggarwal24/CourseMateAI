// Data from a model: ask for JSON, dig it out of whatever came back, and check it.
import * as log from "../log";
import type { RequestContext } from "../context";
import type { Job } from "./models";
import { generate, type Caller, type CallOptions, type ChatMessage } from "./run";

/** Thrown by a `parse` function for an answer that cannot be used; `generateData` then asks once more. */
export class BadAnswer extends Error {}

const FENCE = /```[ \t]*(?:json|JSON)?[ \t]*\r?\n?([\s\S]*?)```/g;
const TRAILING_COMMA = /,\s*([}\]])/g;

function loads(text: string): unknown {
  try { return JSON.parse(text); } catch { return JSON.parse(text.replace(TRAILING_COMMA, "$1")); }
}

/** The first complete JSON value at the start of `text`, or throws. */
function rawDecode(text: string): unknown {
  let depth = 0, inString = false, escaped = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === "{" || ch === "[") depth++;
    else if (ch === "}" || ch === "]") {
      depth--;
      if (depth === 0) return JSON.parse(text.slice(0, i + 1));
      if (depth < 0) break;
    }
  }
  throw new Error("incomplete");
}

/** A response cut off mid-way: drop the unfinished tail and close what is still open. Null when nothing is left. */
function closeOpenStructures(text: string): string | null {
  const stack: string[] = [];
  let inString = false, escaped = false;
  let lastSafe: [number, string] | null = null;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === "{" || ch === "[") stack.push(ch === "{" ? "}" : "]");
    else if (ch === "}" || ch === "]") {
      if (!stack.length) return null;
      stack.pop();
      if (stack.length) lastSafe = [i + 1, stack.toReversed().join("")];
    } else if (ch === "," && stack.length) lastSafe = [i, stack.toReversed().join("")];
  }
  if (!stack.length) return text;
  if (!lastSafe) return null;
  return text.slice(0, lastSafe[0]) + lastSafe[1];
}

/**
 * The first JSON object/array in a model's answer, or null. Handles a bare document, ```json fences, prose around
 * it, trailing commas, and an answer cut off part-way (the complete items before the cut are kept).
 */
export function extractJson(text: string): unknown {
  const t = (text ?? "").trim();
  if (!t) return null;
  const candidates = [t, ...[...t.matchAll(FENCE)].map((m) => m[1].trim())];
  for (const c of candidates) {
    try { return loads(c); } catch { /* next */ }
  }
  for (const c of candidates) {
    for (const m of c.matchAll(/[{[]/g)) {
      const snippet = c.slice(m.index).replace(TRAILING_COMMA, "$1");
      try { return rawDecode(snippet); } catch { /* repair */ }
      const repaired = closeOpenStructures(snippet);
      if (repaired) {
        try { return JSON.parse(repaired); } catch { /* next */ }
      }
    }
  }
  return null;
}

/**
 * Ask for JSON and check it with `parse` (which throws BadAnswer for an unusable answer). An unusable answer is
 * asked for once more; a quota or plan error passes straight through.
 */
export async function generateData<T>(
  ctx: RequestContext, caller: Caller, job: Job, messages: ChatMessage[], parse: (data: unknown) => T,
  opts: CallOptions & { attempts?: number } = {},
): Promise<T> {
  const attempts = opts.attempts ?? 2;
  let last: unknown;
  for (let i = 0; i < attempts; i++) {
    const { text } = await generate(ctx, caller, job, messages, { ...opts, json: true });
    try {
      return parse(extractJson(text));
    } catch (e) {
      if (!(e instanceof BadAnswer)) throw e;
      last = e;
      log.warn(`[coursemate-ai] unusable structured answer (${i + 1}/${attempts}): ${e.message}`);
    }
  }
  throw last instanceof Error ? last : new BadAnswer("unusable answer");
}
