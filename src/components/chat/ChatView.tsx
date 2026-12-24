"use client";

import DeskObject from "@/components/study/DeskObject";
import { rewardText } from "@/lib/game/reward-text";
import { announceAchievements } from "@/lib/fx/celebrate";
import { useState, useRef, useEffect, useLayoutEffect, useCallback } from "react";
import { ArrowDown, ArrowUp, Check, Copy, FileText, HelpCircle, History, Lightbulb, ListChecks, MessageSquare, Paperclip, Plus, Trash2, Feather, GraduationCap } from "@/components/ui/icons";
import { motion } from "motion/react";
import { POP, REVEAL, SPRING } from "@/components/fx/motion";
import { useEnter } from "@/components/fx/useEnter";
import { useRoomKit } from "@/components/looks/kit";
import HistoryPanel from "../history/HistoryPanel";
import ChatMarkdown from "./ChatMarkdown";
import AiLabel from "@/components/study/AiLabel";
import NotFoundCard from "./NotFoundCard";
import SourceChips from "./SourceChips";
import CitationList from "./CitationList";
import { citedFirst, type Citation } from "@/lib/study/citations";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useChatAttachments } from "@/hooks/useChatAttachments";
import { useFileDrop } from "@/hooks/useFileDrop";
import { useDocumentUpload } from "@/hooks/useDocumentUpload";
import DropOverlay from "@/components/shell/DropOverlay";
import { AttachmentTray, SentAttachments } from "./AttachmentTray";
import { ATTACH_ACCEPT, PASTE_CARD_CHARS, toPayload, type Attachment } from "@/lib/chat/attachments";
import { Button, ErrorState, Textarea, type Feedback } from "@/components/ui";
import { askChat, isAbortError, type TutorMode } from "@/lib/chat/chat-stream";
import { useDocument } from "@/hooks/useSessions";
import { useHUDStore } from "@/hooks/useHUD";
import { useStickToBottom } from "@/hooks/useStickToBottom";
import { saveSession, loadSession } from "@/lib/study/sessions";
import { forgetSession, rememberSession, useDraft } from "@/lib/study/memory";
import { chatWatched, liveChat, setLiveChat, useLiveChat } from "@/lib/study/background";
import { toast } from "@/components/ui/Toast";

interface Message {
  role: "user" | "assistant";
  content: string;
  /** Where the answer came from ("file.pdf · p.4"). */
  sources?: string[];
  /** The passages it can cite as [n] (document + page + text): open the PDF beside the chat. */
  citations?: Citation[];
  /** The document doesn't cover the question this answers: shown as the calm "couldn't find that" state. */
  notFound?: { question: string };
  /** The tutor answered from outside the course material (it said so): a small label over the answer. */
  outside?: boolean;
  /** The day's AI budget changed who answered (a lighter model, or the user's Mana): a calm note under it. */
  budget?: { state: "limited" | "mana"; canTopUp: boolean };
  /** A question's attachments (names only: the files aren't kept in the conversation). */
  attachments?: { name: string; kind: "image" | "text" }[];
  /** An answer to a question with documents attached: "Add to course" can keep them (while this page is open). */
  addId?: string;
}

/** When the day's AI budgets come back: midnight UTC, in the reader's own time ("5:30 am"). */
export function budgetResetText(now = new Date()): string {
  const next = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));
  return next.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
}

/** The note under an answer that a budget changed. Plain text with one link; never an error. */
export function BudgetNote({ budget }: { budget: NonNullable<Message["budget"]> }) {
  if (budget.state === "mana") return <p className="chat-ai__budget">Answered with your Mana.</p>;
  return (
    <p className="chat-ai__budget">
      Today&apos;s AI budget is used up, so a lighter model answered. The full model is back at {budgetResetText()}.{" "}
      {budget.canTopUp
        ? <Link href="/account/usage#mana">Top up Mana</Link>
        : <Link href="/account/usage#plans">See plans</Link>}
    </p>
  );
}

/**
 * The tutor ends with a rule ("---", also "***" / "___") and 2-3 short next questions as a list ("- ", "* ", "• ",
 * "1."), sometimes under a small heading. Those become chips under the answer, not part of it. A rule followed by
 * anything else stays in the answer.
 */
export function parseFollowUps(content: string): { main: string; followUps: string[] } {
  const text = content.replace(/\r\n?/g, "\n");
  const rules = [...text.matchAll(/^[ \t]*(?:-{3,}|\*{3,}|_{3,})[ \t]*$/gm)];
  const rule = rules[rules.length - 1];
  if (!rule || rule.index === undefined) return { main: content, followUps: [] };
  const tail = text.slice(rule.index + rule[0].length).split("\n").map((l) => l.trim()).filter(Boolean);
  const bullet = /^(?:[-*•]|\d+[.)])\s+(.+)$/;
  const heading = /^(?:#{1,4}\s*)?\**[^*]{0,40}(?:question|ask|next|explore|follow)[^*]{0,40}\**:?$/i;
  const items = tail.filter((l) => !heading.test(l) || bullet.test(l));
  if (!items.length || items.length > 5 || !items.every((l) => bullet.test(l))) return { main: content, followUps: [] };
  const followUps = items.map((l) => l.match(bullet)![1].replace(/^\[|\]$/g, "").replace(/^\*\*(.*)\*\*$/, "$1").trim()).filter((q) => q.length > 5);
  return { main: text.slice(0, rule.index).trim(), followUps };
}

/** How the tutor teaches (round 7). The student switches any time; the next answer follows it. */
const MODES: { id: TutorMode; label: string; hint: string; Icon: typeof Lightbulb; placeholder: string; intro: string; prompts: string[] }[] = [
  { id: "explain", label: "Explain", hint: "Clear explanations with examples", Icon: Lightbulb,
    placeholder: "Ask your tutor anything about this course…", intro: "Ask anything. Your tutor explains it from your material and shows the page.",
    prompts: ["Summarize the key ideas", "What's most likely to come up in the exam?", "Explain the hardest concept here", "Make me a study plan for this"] },
  { id: "socratic", label: "Guide me", hint: "Leads you to the answer with questions and hints", Icon: HelpCircle,
    placeholder: "What do you want to work out?", intro: "Your tutor won't just hand you answers: it asks questions and gives hints until it clicks.",
    prompts: ["Help me understand the main idea", "Walk me through a tricky concept", "Check if I really understand this topic", "I'm stuck, help me think it through"] },
  { id: "quiz", label: "Quiz me", hint: "One question at a time, then feedback", Icon: ListChecks,
    placeholder: "Type your answer, or say \"quiz me\"…", intro: "Your tutor asks one question at a time from your material and tells you how you did.",
    prompts: ["Quiz me", "Quiz me on the key definitions", "Ask me exam-style questions", "Give me a hard one"] },
  { id: "simplify", label: "Simplify", hint: "Plain words and everyday analogies", Icon: Feather,
    placeholder: "What should be explained more simply?", intro: "Plain words, short sentences and an everyday analogy, then the one-line exam version.",
    prompts: ["Explain the main topic like I'm 12", "What's the big picture here?", "Give me an everyday analogy for this", "Which words do I need to know?"] },
];
const MODE_KEY = "cmai_tutor_mode";
function savedMode(): TutorMode {
  try { const m = localStorage.getItem(MODE_KEY); return MODES.some((x) => x.id === m) ? (m as TutorMode) : "explain"; } catch { return "explain"; }
}

const MAX_INPUT_PX = 160;

/** `documentId` is the workspace's active document (what the questions are about); `chatId` is just this saved chat. */
// pdf.js is heavy: the viewer (and pdf.js with it) loads only when a citation is first opened
const PdfViewer = dynamic(() => import("../pdf/PdfViewer"), { ssr: false });

type Failure = { error: unknown; question: string; attachments?: Attachment[] };
type LiveChatState = { messages: Message[]; followUps: string[]; failure: Failure | null; loading: boolean };
/** Documents attached to answered questions, by the answer's addId, for "Add to course" (this page view only). */
const attachedFiles = new Map<string, File[]>();
function rememberAttached(files: File[]): string {
  const id = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : String(Date.now());
  attachedFiles.set(id, files);
  return id;
}

export default function ChatView({ documentId, restoreSessionId }: { documentId?: string; restoreSessionId?: string }) {
  const enter = useEnter();
  const [chatId, setChatId] = useState(() => restoreSessionId || crypto.randomUUID());
  const sessionId = documentId ?? chatId;
  const [messages, setMessages] = useState<Message[]>(() => {
    const live = restoreSessionId ? liveChat<Message>(restoreSessionId) : undefined;   // an answer still being written
    if (live) return live.messages;
    if (restoreSessionId) {
      try {
        const saved = loadSession(restoreSessionId);
        const msgs = Array.isArray(saved) ? saved : [];
        return msgs.filter((m: any) => m.role === "user" || m.role === "assistant") as Message[];
      } catch { return []; }
    }
    return [];
  });
  const { document: pdf } = useDocument(documentId);
  const uploadedFile = pdf?.status === "ready" ? pdf.filename : null;   // what the server says is usable
  const [input, setInput] = useDraft("chat", documentId);          // typed but not sent: kept (lib/study/memory.ts)
  const [loading, setLoading] = useState(() => !!(restoreSessionId && liveChat(restoreSessionId)?.loading));
  const [copied, setCopied] = useState<{ index: number; kind: Feedback } | null>(null);
  const [followUps, setFollowUps] = useState<string[]>(() => (restoreSessionId && liveChat(restoreSessionId)?.followUps) || []);
  const [mode, setModeState] = useState<TutorMode>("explain");
  useEffect(() => { setModeState(savedMode()); }, []);
  const setMode = (m: TutorMode) => { setModeState(m); try { localStorage.setItem(MODE_KEY, m); } catch { /* private mode */ } };
  const modeInfo = MODES.find((m) => m.id === mode)!;
  const [showHistory, setShowHistory] = useState(false);
  // the citation open in the PDF viewer beside the chat
  const [openCitation, setOpenCitationState] = useState<Citation | null>(null);
  const citeOpener = useRef<HTMLElement | null>(null);
  const setOpenCitation = useCallback((c: Citation | null) => {
    if (c) citeOpener.current = document.activeElement as HTMLElement | null;      // focus goes back there on close
    setOpenCitationState(c);
  }, []);
  const closeCitation = useCallback(() => {
    setOpenCitationState(null);
    requestAnimationFrame(() => citeOpener.current?.focus?.({ preventScroll: true }));
  }, []);
  /** The last question failed: shown under the conversation (not part of it, never saved) with the button its code calls for. */
  /** What a screen reader hears about the answer: one short line when it starts and when it is complete (not every token). */
  const [announcement, setAnnouncement] = useState("");
  const [failure, setFailure] = useState<Failure | null>(null);
  // Files stage 3: files attached to the next question (cards above the box), dropped anywhere on the Chat tab
  // (over the Study page's own upload), pasted, or picked with the paperclip
  const attach = useChatAttachments();
  const { dragging } = useFileDrop((files) => void attach.add(files), { priority: 1 });
  const attachInput = useRef<HTMLInputElement>(null);
  const courseId = pdf?.kind === "course" ? pdf.id : undefined;
  const keep = useDocumentUpload(undefined, courseId, { multiple: true });
  const [added, setAdded] = useState<ReadonlySet<string>>(new Set());
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const requestRef = useRef<AbortController | null>(null);
  const refreshIfStale = useHUDStore((s) => s.refreshIfStale);
  const scroll = useStickToBottom<HTMLDivElement>();

  // An answer keeps being written when you leave the screen (lib/study/background.ts): this view follows the
  // conversation's live copy while it is open. (New chat / Clear stop it.)
  useLiveChat<Message>(chatId, (c) => {
    setMessages(c.messages); setFollowUps(c.followUps); setFailure(c.failure); setLoading(c.loading);
  });

  // Keep the newest text in view - only while the reader is at the bottom.
  // an empty chat stays at the top (its heading and starter questions); once there is a conversation, follow it
  useLayoutEffect(() => { if (messages.length) scroll.follow(); }, [messages, followUps, loading]); // eslint-disable-line react-hooks/exhaustive-deps

  // Auto-save whenever messages change
  useEffect(() => {
    if (messages.length > 0 && !loading) {
      const withType = messages.map((m) => ({ ...m, type: "chat" }));
      saveSession(chatId, withType as any);
      rememberSession("chat", documentId, chatId);         // this conversation reopens here next time
    }
  }, [messages, chatId, loading, documentId]);

  // The input grows with what is typed, up to a few lines, then scrolls.
  useLayoutEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, MAX_INPUT_PX)}px`;
  }, [input]);

  /** Leave the conversation on screen (New chat, Clear, another from History). An answer still being written for it
   * carries on in the background and is saved to History when done. */
  const cancelRequest = useCallback(() => {
    requestRef.current = null;
    setLoading(false);
  }, []);

  const startNewSession = useCallback(() => {
    cancelRequest();
    setChatId(crypto.randomUUID());
    setMessages([]);
    setFollowUps([]);
    setFailure(null);
    setInput("");
    forgetSession("chat", documentId);
  }, [cancelRequest, setInput, documentId]);

  const loadHistorySession = useCallback((id: string, _type: string) => {
    cancelRequest();
    const loaded = loadSession(id);
    // loadSession may return an object (saved via saveSessionData) or an array — handle both
    const raw = Array.isArray(loaded) ? loaded : [];
    const msgs = raw.filter((m) => m.role === "user" || m.role === "assistant") as Message[];
    setChatId(id);
    rememberSession("chat", documentId, id);
    setMessages(msgs);
    setFollowUps([]);
    setFailure(null);
    setShowHistory(false);
  }, [cancelRequest, documentId]);

  /** `base` is the conversation the question is added to (a retry passes the one without the failed question). */
  const sendMessage = useCallback(async (question: string, base: Message[] = messages, files: Attachment[] = []) => {
    if (!question.trim() || loading) return;
    const sent = files.length ? { attachments: files.map((a) => ({ name: a.name, kind: a.kind })) } : {};
    const docs = files.filter((a) => a.kind === "text").map((a) => a.file);
    const id = chatId, scope = documentId;
    setAnnouncement("The assistant is answering.");
    scroll.jump();                                          // sending is asking to see the answer

    const history = base.map((m) => ({ role: m.role, content: m.content }));
    // The conversation lives outside this view while the answer is written, so leaving the screen doesn't stop it.
    // The question is saved at once: coming back reopens this conversation (lib/study/memory.ts).
    let live: LiveChatState = { messages: [...base, { role: "user", content: question, ...sent }, { role: "assistant", content: "" }], followUps: [], failure: null, loading: true };
    const put = (patch: Partial<LiveChatState>) => { live = { ...live, ...patch }; setLiveChat(id, live); };
    put({});
    saveSession(id, [...base, { role: "user", content: question, ...sent }].map((m) => ({ ...m, type: "chat" })) as any);
    rememberSession("chat", scope, id);
    const patchAnswer = (patch: (m: Message) => Message) =>
      put({ messages: live.messages.length ? [...live.messages.slice(0, -1), patch(live.messages[live.messages.length - 1])] : live.messages });

    const controller = new AbortController();
    requestRef.current = controller;
    let answered = false;
    try {
      const answer = await askChat({
        question, sessionId, history, signal: controller.signal, mode, attachments: toPayload(files),
        onToken: (text) => patchAnswer((m) => ({ ...m, content: m.content + text })),
        onFallback: () => patchAnswer((m) => ({ ...m, content: "" })),     // the stream failed: the full answer follows
      });
      const { main, followUps: parsed } = parseFollowUps(answer.content || "No response received");
      patchAnswer(() => answer.blocked
        ? { role: "assistant", content: answer.content, notFound: { question } }
        : { role: "assistant", content: main, sources: answer.sources, citations: answer.citations, ...(answer.coverage === "none" ? { outside: true } : {}),
            ...(answer.budget ? { budget: { state: answer.budget, canTopUp: !!answer.canTopUp } } : {}),
            ...(docs.length ? { addId: rememberAttached(docs) } : {}) });
      if (parsed.length > 0 && !answer.blocked) put({ followUps: parsed });
      answered = true;
      setAnnouncement(answer.blocked ? "The document doesn't cover that question." : "Answer complete.");
      refreshIfStale(5_000);
      if (answer.rewards?.ok) {
        toast.success(rewardText(answer.rewards.xp_gained, answer.rewards.coins_gained));
        announceAchievements(answer.rewards.new_achievements);
      }
    } catch (e) {
      if (isAbortError(e) || controller.signal.aborted) { setLiveChat(id, undefined); return; }   // New chat / Clear: dropped
      put({ messages: live.messages.slice(0, -1), failure: { error: e, question, attachments: files } });   // the half-written answer goes; the question (and its files) stay
      setAnnouncement("");                                        // the error below announces itself (role="alert")
    } finally {
      if (requestRef.current === controller) requestRef.current = null;
      if (!controller.signal.aborted) {
        if (answered) {
          saveSession(id, live.messages.map((m) => ({ ...m, type: "chat" })) as any);
          if (!chatWatched(id)) toast.success("Your tutor answered. Open Chat to read it.");
        }
        put({ loading: false });
        setLiveChat(id, undefined);
      }
    }
  }, [loading, messages, sessionId, refreshIfStale, scroll, mode, chatId, documentId]);

  /** Ask the failed question again (the conversation without it, so it isn't in the history twice). */
  const retryFailed = () => {
    if (!failure) return;
    const base = messages[messages.length - 1]?.role === "user" ? messages.slice(0, -1) : messages;
    void sendMessage(failure.question, base, failure.attachments ?? []);
  };

  const kit = useRoomKit(), screen = useRef<HTMLDivElement>(null);        // a room look's bell and highlighters
  const handleSend = () => {
    if (attach.reading) { toast.info("Still reading your files: send in a moment."); return; }
    const q = input.trim() || (attach.items.length ? "Please look at what I attached." : "");
    if (!q || loading) return;
    const files = attach.items;
    setInput("");
    attach.clear();
    kit?.deskSound("bell");
    void sendMessage(q, messages, files);
  };

  /** Pasting into the box: files become cards, and so does a long block of text (like Claude); short text pastes as usual. */
  const onPaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const files = Array.from(e.clipboardData?.files ?? []);
    if (files.length) { e.preventDefault(); void attach.add(files); return; }
    const text = e.clipboardData?.getData("text/plain") ?? "";
    if (text.length > PASTE_CARD_CHARS && attach.addText(text)) e.preventDefault();
  };

  /** Keep an answered question's documents in the course (or the library, outside a course). */
  const addToCourse = async (addId: string) => {
    const files = attachedFiles.get(addId);
    if (!files?.length) return;
    const docs = await keep.uploadMany(files);
    if (docs.length) {
      setAdded((s) => new Set(s).add(addId));
      toast.success(courseId ? `Added to ${pdf?.filename ?? "the course"}` : "Added to your library");
    }
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    // Enter sends, Shift+Enter makes a new line. (Enter that confirms an IME composition is not a send.)
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      handleSend();
    }
  };

  // Copy confirms on the button itself (a check, or a cross when the browser refuses the clipboard).
  const copyTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(copyTimer.current), []);
  const copyToClipboard = async (text: string, index: number) => {
    let kind: Feedback = "success";
    try { await navigator.clipboard.writeText(text); } catch { kind = "error"; }
    setCopied({ index, kind });
    clearTimeout(copyTimer.current);
    copyTimer.current = setTimeout(() => setCopied(null), 2000);
  };

  const clearChat = () => {
    startNewSession();                                    // the cleared chat stays in History; this one starts empty
    toast.info("Chat cleared");
  };

  const last = messages[messages.length - 1];
  const waitingForFirstToken = loading && last?.role === "assistant" && last.content === "";

  return (
    <div ref={screen} className="flex h-full overflow-hidden">
      {/* History panel */}
      {showHistory && (
        <HistoryPanel
          activeMode="chat"
          onSelect={loadHistorySession}
          onNew={() => { startNewSession(); setShowHistory(false); }}
          onClose={() => setShowHistory(false)}
        />
      )}

      <div className="ws-pane flex flex-col flex-1 min-w-0 overflow-hidden">
        {/* Toolbar */}
        <div className="ws-toolbar">
          <div className="min-w-0">
            <h2>Chat</h2>
            <p>
              {messages.length > 0
                ? `${Math.floor(messages.length / 2)} exchanges, memory active`
                : uploadedFile ? `Ask anything about ${uploadedFile}` : "Ask questions about your document"}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button size="sm" icon pressed={showHistory} onClick={() => setShowHistory((v) => !v)} aria-label="Session history" title="Session history">
              <History size={16} />
            </Button>
            <Button size="sm" icon onClick={startNewSession} aria-label="New chat" title="New chat">
              <Plus size={16} />
            </Button>
            {messages.length > 0 && (
              <Button size="sm" icon variant="danger" onClick={clearChat} aria-label="Clear chat" title="Clear chat">
                <Trash2 size={16} />
              </Button>
            )}
          </div>
        </div>

        {/* Messages */}
        <div className="relative flex-1 min-h-0">
          <div ref={scroll.ref} onScroll={scroll.onScroll} data-testid="chat-scroll"
               className="h-full overflow-y-auto chat-scroll px-4 py-4 sm:px-6 sm:py-6">
            <div className="mx-auto w-full max-w-[72ch] space-y-6" role="log" aria-live="polite" aria-busy={loading || undefined} aria-label="Conversation">
              {messages.length === 0 && (
                // phones (Stage 11): a smaller header, so the suggested questions sit above the composer
                <div className="py-2 sm:py-10 text-center">
                  <DeskObject kind="chat" className="mx-auto mb-3 h-12 w-12 sm:mb-5 sm:h-[72px] sm:w-[72px]" />
                  <h3 className="block text-xl sm:text-2xl font-bold tracking-tight text-fg mb-2">{uploadedFile ? `Ask about ${uploadedFile}` : "Your tutor reads your PDFs"}</h3>
                  <p className="text-fg-muted mb-5 sm:mb-8">
                    {uploadedFile ? `${modeInfo.intro} Studying ${uploadedFile}.` : "Add a PDF to this course, then ask anything: answers come from your own material."}
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-left" key={mode}>
                    {modeInfo.prompts.map((p, i) => {
                      const PromptIcon = [Lightbulb, ListChecks, FileText, MessageSquare][i % 4];
                      return (
                      <motion.div key={p} {...enter(REVEAL, i, 0.12)}>
                        <div className="rounded-[var(--radius-lg)]">
                          <button onClick={() => void sendMessage(p)} className="study-prompt">
                            <PromptIcon size={16} aria-hidden="true" />{p}
                          </button>
                        </div>
                      </motion.div>
                      );
                    })}
                  </div>
                </div>
              )}

              {messages.map((msg, idx) => {
                if (msg.role === "user") {
                  return (
                    <motion.article key={idx} aria-label="You" className="flex justify-end origin-bottom-right"
                      {...enter({ ...POP, initial: { ...POP.initial, y: 8 }, animate: { ...POP.animate, y: 0 }, transition: SPRING.snappy })}>
                      <div className="flex max-w-[85%] flex-col items-end gap-1">
                        {msg.attachments?.length ? <SentAttachments items={msg.attachments} /> : null}
                        <p className="chat-user whitespace-pre-wrap break-words">
                          {msg.content}
                        </p>
                      </div>
                    </motion.article>
                  );
                }
                const isStreaming = loading && idx === messages.length - 1;
                if (waitingForFirstToken && idx === messages.length - 1) {
                  return (
                    <div key={idx} className="chat-ai" aria-busy="true">
                      <span className="chat-ai__avatar" aria-hidden="true"><GraduationCap size={15} /></span>
                      <div role="status" aria-label="Waiting for the answer" className="chat-typing w-fit">
                        <span className="loading-dot" /><span className="loading-dot" /><span className="loading-dot" />
                      </div>
                    </div>
                  );
                }
                if (msg.notFound) {
                  return <NotFoundCard key={idx} question={msg.notFound.question} onAsk={(q) => void sendMessage(q)} />;
                }
                const shown = parseFollowUps(msg.content).main;     // the "explore further" block is not part of the answer
                return (
                  <motion.article key={idx} aria-label="Assistant" aria-busy={isStreaming || undefined} className="chat-ai"
                    {...enter(REVEAL)}>
                    <span className="chat-ai__avatar" aria-hidden="true"><GraduationCap size={15} /></span>
                    <div className="chat-ai__body">
                      {msg.outside && !isStreaming && <p className="chat-ai__outside">Not in your PDFs: a general explanation</p>}
                      <ChatMarkdown citations={isStreaming ? 0 : msg.citations?.length ?? 0}
                                    onCite={msg.citations?.length ? (n) => setOpenCitation(msg.citations!.find((c) => c.n === n) ?? null) : undefined}>
                        {shown}
                      </ChatMarkdown>
                      {!isStreaming && (msg.citations?.length
                        ? <CitationList citations={citedFirst(shown, msg.citations)} onOpen={setOpenCitation} />
                        : <SourceChips sources={msg.sources} />)}
                      {!isStreaming && msg.budget && <BudgetNote budget={msg.budget} />}
                      {!isStreaming && msg.addId && attachedFiles.has(msg.addId) && (
                        added.has(msg.addId)
                          ? <p className="chat-ai__budget"><Check size={13} aria-hidden="true" /> Added: quizzes, notes and search can use it now.</p>
                          : <Button size="sm" variant="secondary" className="mt-2" loading={keep.uploading} onClick={() => void addToCourse(msg.addId!)}>
                              <Plus size={14} aria-hidden="true" />{courseId ? "Add to course" : "Add to my library"}
                            </Button>
                      )}
                      {!isStreaming && (
                        <div className="chat-ai__actions">
                          <Button variant="ghost" size="sm" feedback={copied?.index === idx ? copied.kind : undefined}
                                  onClick={() => void copyToClipboard(msg.content, idx)}>
                            <Copy size={13} aria-hidden="true" />
                            {copied?.index === idx ? (copied.kind === "success" ? "Copied" : "Couldn't copy") : "Copy"}
                          </Button>
                          <AiLabel />
                        </div>
                      )}
                    </div>
                  </motion.article>
                );
              })}

              {failure && <ErrorState error={failure.error} onRetry={retryFailed} />}

              {!loading && followUps.length > 0 && (
                <motion.div className="flex flex-col gap-2 pl-11" {...enter(REVEAL)}>
                  <p className="study-suggest-label !mb-1">{mode === "quiz" ? "Quick replies" : "Explore further"}</p>
                  <div className="flex flex-wrap gap-2">
                    {followUps.map((q, i) => (
                      <Button key={i} size="sm" className="text-left" onClick={() => { setFollowUps([]); void sendMessage(q); }}>
                        {q}
                      </Button>
                    ))}
                  </div>
                </motion.div>
              )}
            </div>
          </div>

          {scroll.away && (
            <Button size="sm" onClick={scroll.jump} aria-label="Jump to latest"
                    className="absolute bottom-5 left-1/2 -translate-x-1/2">
              <ArrowDown size={14} aria-hidden="true" /> Latest
            </Button>
          )}
        </div>

        <p className="sr-only" role="status">{announcement}</p>

        {/* Input: pinned below the scrolling list */}
        <div className="ws-composer-bar">
          {/* how the tutor teaches: one choice, applies from the next message */}
          <div role="group" aria-label="How your tutor teaches" className="tutor-modes mx-auto w-full max-w-[72ch]">
            {MODES.map((m) => (
              <Button key={m.id} size="sm" variant="ghost" pressed={mode === m.id} title={m.hint} className="tutor-mode"
                onClick={() => setMode(m.id)} aria-describedby={`tutor-mode-${m.id}`}>
                <m.Icon size={14} aria-hidden="true" />{m.label}
                <span id={`tutor-mode-${m.id}`} className="sr-only">{m.hint}</span>
              </Button>
            ))}
          </div>
          <AttachmentTray items={attach.items} reading={attach.reading} onRemove={attach.remove} />
          <form onSubmit={(e) => { e.preventDefault(); handleSend(); }} className="study-composer mx-auto w-full max-w-[72ch]">
            <input ref={attachInput} type="file" accept={ATTACH_ACCEPT} multiple className="hidden" aria-label="Choose files to attach"
                   onChange={(e) => { const f = Array.from(e.currentTarget.files ?? []); e.currentTarget.value = ""; if (f.length) void attach.add(f); }} />
            <Button type="button" icon variant="ghost" onClick={() => attachInput.current?.click()} aria-label="Attach files" title="Attach pictures or documents (up to 5)">
              <Paperclip size={18} />
            </Button>
            <Textarea
              ref={inputRef}
              rows={1}
              aria-label="Message"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={onKeyDown}
              onPaste={onPaste}
              placeholder={messages.length > 0 && mode !== "quiz" ? "Reply to your tutor…" : modeInfo.placeholder}
              hint={undefined}
              wrapperClassName="flex-1"
              className="resize-none"
              style={{ maxHeight: MAX_INPUT_PX }}
            />
            <Button type="submit" variant={kit ? "ghost" : "primary"} icon className={kit ? "room-ring" : undefined} disabled={(!input.trim() && !attach.items.length) || loading} loading={loading} aria-label="Send">
              {!loading && (kit ? <kit.BellFace /> : <ArrowUp size={18} strokeWidth={2.5} />)}
            </Button>
          </form>
          <p className="mx-auto mt-2 w-full max-w-[72ch] text-center text-xs text-fg-muted"><kbd className="kbd">Enter</kbd> to send, <kbd className="kbd">Shift</kbd>+<kbd className="kbd">Enter</kbd> new line</p>
        </div>
      </div>

      {openCitation && <PdfViewer citation={openCitation} onClose={closeCitation} />}
      {kit && <kit.Pens root={screen} within=".chat-ai__body, .pdf-panel__quote" documentId={documentId} onExplain={loading ? undefined : (q) => void sendMessage(q)} />}
      <DropOverlay show={dragging} title="Drop to attach to your question" hint="Pictures, PDF, Word, PowerPoint, Excel or text. Up to 5 files." />
    </div>
  );
}
