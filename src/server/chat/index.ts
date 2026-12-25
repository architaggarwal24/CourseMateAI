// Chat on the Worker: a tutor over the student's course (a teacher, not a FAQ bot).
//   A greeting or a question about the tutor is answered as conversation (no search, a fast job). Otherwise a
//   follow-up is rewritten into a standalone query (a small job), the document (or course) is searched, the
//   passages become numbered citations, and their best similarity says how well the material covers it:
//   below RELEVANCE_BLOCK_BELOW (0.30) not covered (the tutor says so honestly and still helps), below
//   RELEVANCE_CLARIFY_BELOW (0.45) loosely (it may ask what the student means), else a normal answer (a strong job).
//   The student picks how it teaches: explain, socratic, quiz me, simplify.
import type { CurrentUser, RequestContext } from "../context";
import { studyDocs } from "../study/documents";
import { HttpError } from "../http";
import { canBuyMana } from "../plans";
import { requireSearch, searchPassages } from "../search";
import { numberedContext, topKFrom, toRetrieval, type Retrieval } from "../search/retrieval";
import { callerFor, generate, type Caller } from "../ai/run";
import { logActivity } from "../study/core";
import { onChatAnswered } from "../game/hooks";
import { buildChatMessages, isConversation, isQuizRequest, isTutorMode, subjectLine, type Coverage, type TutorMode } from "./prompts";
import { standaloneQuestion, type Rewrite, type Turn } from "./rewrite";
import { attachmentNames, hasAttachments, readAttachments, type Attached } from "./attachments";

const MAX_QUESTION_CHARS = 2000;

type Env = Record<string, string | undefined>;
const num = (v: string | undefined, d: number) => (v && Number.isFinite(Number(v)) ? Number(v) : d);

function validateQuestion(q: unknown): string {
  const question = typeof q === "string" ? q.trim() : "";
  // ("hi", "ok", "no" are fine: it's a conversation)
  if (!question) throw new HttpError(400, "invalid_input", "Question cannot be empty", null, { field: "question" });
  if (question.length > MAX_QUESTION_CHARS) throw new HttpError(400, "invalid_input", `Question is too long (max ${MAX_QUESTION_CHARS} characters)`, null, { field: "question" });
  return question;
}


/** Only well-formed user/assistant turns, the last 20, each at most 4000 characters. */
export function sanitizeHistory(raw: unknown): Turn[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(-20).flatMap((t) => {
    if (!t || typeof t !== "object") return [];
    const { role, content } = t as { role?: unknown; content?: unknown };
    if ((role !== "user" && role !== "assistant") || typeof content !== "string") return [];
    return [{ role, content: content.slice(0, 4000) }];
  });
}

/** How well the passages found cover the question. */
function assessRelevance(r: Retrieval, env: Env = process.env): "none" | "weak" | "strong" {
  const block = num(env.RELEVANCE_BLOCK_BELOW, 0.3);
  const clarify = num(env.RELEVANCE_CLARIFY_BELOW, 0.45);
  if (!r.passages.length || r.best === null || r.best < block) return "none";
  return r.best < clarify ? "weak" : "strong";
}

export interface ChatPlan {
  question: string;
  history: Turn[];
  found: Retrieval;
  /** Covered only loosely: the tutor may ask what the student means. */
  unsure: boolean;
  rewrite: Rewrite;
  caller: Caller;
  sessionId: string;
  tz: string | null;
  mode: TutorMode;
  coverage: Coverage;
  /** "Biology 101 (lecture.pdf, lab.pdf)": what the student is studying. */
  subject: string;
  /** Files attached to this question only (chat/attachments.ts). */
  attached: Attached;
}

const EMPTY: Retrieval = { passages: [], citations: [], sources: [], best: null };
/** What to search for when the student asks to be quizzed without naming a topic: the last thing discussed. */
function quizQuery(history: Turn[]): string {
  const lastUser = history.findLast((t) => t.role === "user" && !isQuizRequest(t.content) && t.content.length > 12);
  return lastUser ? lastUser.content.slice(0, 300) : "key concepts definitions main ideas";
}

export async function planChat(ctx: RequestContext, user: CurrentUser, body: Record<string, unknown>): Promise<ChatPlan> {
  const question = validateQuestion(body.question);
  const topK = topKFrom(body.top_k);
  const history = sanitizeHistory(body.history);
  const sessionId = typeof body.session_id === "string" ? body.session_id : "";
  const mode: TutorMode = isTutorMode(body.mode) ? body.mode : "explain";
  const attached = readAttachments(body.attachments);                 // checked before anything is logged
  const withFiles = hasAttachments(attached);
  const study = await studyDocs(ctx, user, sessionId);
  const subject = subjectLine(study.name, study.docs.map((d) => d.name));
  // logged first, so the history reads question -> answer and keeps the question even if the answer fails
  await logActivity(ctx, user.id, study.id, "chat", "query", { question, mode, ...(withFiles ? { attached: attachmentNames(attached) } : {}) });
  const caller = await callerFor(ctx, user);
  const base = { question, history, caller, sessionId: study.id, tz: user.row.timezone ?? null, mode, subject, attached };
  // "hi", "thanks", "what can you do": a conversation, not a search (in Quiz me, a short reply may be an answer)
  if (isConversation(question) && !(mode === "quiz" && history.length) && !withFiles) {
    return { ...base, found: EMPTY, unsure: false, rewrite: { query: question, method: "skipped" }, coverage: "conversation" };
  }
  const deps = requireSearch(ctx.env);
  const rewrite: Rewrite = mode === "quiz" && isQuizRequest(question)
    ? { query: quizQuery(history), method: "skipped" }
    : await standaloneQuestion(question, history,
      async (messages) => (await generate(ctx, caller, "small", messages, { maxOutputTokens: 120, temperature: 0 })).text,
      { enabled: (process.env.QUERY_REWRITE ?? "true") !== "false", maxMessages: num(process.env.QUERY_REWRITE_TURNS, 6) });
  const found = toRetrieval(await searchPassages(ctx.db, deps, study.docs, rewrite.query, topK, { keywords: question }));
  const covered = assessRelevance(found);
  // Not covered: the tutor still answers (honestly) instead of a canned line. In Quiz me, the student's answer to the
  // tutor's question is judged against the passages found for it, whatever their score.
  // With files attached, a question the course doesn't cover is about them: answered from them first.
  const coverage: Coverage = covered === "strong" ? "strong" : withFiles ? "attached"
    : covered === "none" && !(mode === "quiz" && found.passages.length) ? "none" : "weak";
  return { ...base, found, unsure: covered === "weak", rewrite, coverage };
}

/** A little warmer than before (a person, not a lookup); a quiz judges a bit more steadily. */
export const answerTemperature = (plan: ChatPlan) => (plan.mode === "quiz" ? 0.4 : plan.coverage === "conversation" ? 0.7 : 0.55);

export function answerMessages(plan: ChatPlan) {
  return buildChatMessages(numberedContext(plan.found), plan.question, plan.history, { mode: plan.mode, coverage: plan.coverage, subject: plan.subject, attached: plan.attached });
}

/** The answer joins the history. */
async function logAnswer(ctx: RequestContext, plan: ChatPlan, answer: string) {
  const content = plan.unsure ? { answer, needs_clarification: true, mode: plan.mode } : { answer, sources: plan.found.sources.length, mode: plan.mode };
  await logActivity(ctx, plan.caller.id, plan.sessionId, "chat", "response", content);
}

/**
 * `budget` (ai/budget.ts): "limited" when the day's AI budget sent the answer to a lighter model, "mana" when the
 * user's Mana paid for it, null otherwise; `can_top_up` says whether this user can buy Mana (paid plans).
 */
export function finalPayload(plan: ChatPlan, rewards: unknown = null, spent: { limited?: boolean; mana?: boolean } = {}) {
  // a "not covered" answer has nothing from the material to cite
  const cite = plan.coverage !== "none" && plan.coverage !== "conversation";
  return {
    mode: "chat", tutor_mode: plan.mode, coverage: plan.coverage,
    sources: cite ? plan.found.sources : [], citations: cite ? plan.found.citations : [],
    needs_clarification: plan.unsure, rewards,
    budget: spent.mana ? "mana" : spent.limited ? "limited" : null, can_top_up: canBuyMana(plan.caller.tier),
  };
}

/** The answer joins the history, and a real question counts for quests and the chat bundle (its rewards). */
export async function afterAnswer(ctx: RequestContext, plan: ChatPlan, answer: string) {
  await logAnswer(ctx, plan, answer);
  if (plan.coverage === "conversation") return null;           // "hi" and "thanks" don't count as study
  return onChatAnswered(ctx, { id: plan.caller.id, tz: plan.tz }, plan.question, plan.unsure);
}
