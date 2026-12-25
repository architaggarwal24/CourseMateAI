// The study sessions kept in this browser (chats, quizzes, notes, decks): each one's data, and the list History shows.

/** The tools whose work is a saved session, by the name History and Today give them. */
export const STUDY_TOOLS = { chat: "Chat", quiz: "Quiz", notes: "Notes", flashcards: "Flashcards" } as const;
export type StudyTool = keyof typeof STUDY_TOOLS;
/** (Own keys only: what is stored may be anything, "constructor" included.) */
const isStudyTool = (type: unknown): type is StudyTool => typeof type === "string" && Object.hasOwn(STUDY_TOOLS, type);

export interface SessionMeta {
  type: StudyTool;
  preview: string;
  updated: string;
  title?: string;
  /** The course or PDF it was made on. */
  doc?: string;
}

export const STORAGE_PREFIX = "cmai_";

function isClient(): boolean {
  return typeof window !== "undefined";
}

export function loadMetadata(): Record<string, SessionMeta> {
  if (!isClient()) return {};
  try {
    return JSON.parse(localStorage.getItem(`${STORAGE_PREFIX}metadata`) || "{}");
  } catch {
    return {};
  }
}

export function saveMetadata(meta: Record<string, SessionMeta>) {
  if (!isClient()) return;
  localStorage.setItem(`${STORAGE_PREFIX}metadata`, JSON.stringify(meta));
}

/** Save a session: its data, and its line in History (`preview`, cut to a line; `title` when it has its own). */
export function saveSession(sessionId: string, type: StudyTool, preview: string, data: unknown, { title, doc }: { title?: string; doc?: string } = {}) {
  if (!isClient()) return;
  try {
    localStorage.setItem(`${STORAGE_PREFIX}session_${sessionId}`, JSON.stringify(data));
    saveMetadata({ ...loadMetadata(), [sessionId]: {
      type,
      preview: preview.slice(0, 60) + (preview.length > 60 ? "…" : ""),
      updated: new Date().toISOString(),
      ...(title ? { title } : {}),
      ...(doc ? { doc } : {}),
    } });
  } catch { /* storage full or blocked: the work is on screen, it just isn't kept */ }
}

/** The saved sessions, newest first. */
export function savedSessions(): [id: string, meta: SessionMeta][] {
  return Object.entries(loadMetadata()).filter(([, m]) => isStudyTool(m.type))
    .sort((a, b) => new Date(b[1].updated).getTime() - new Date(a[1].updated).getTime());
}

export function loadSession<T = unknown>(sessionId: string): T | null {
  if (!isClient()) return null;
  try {
    const raw = localStorage.getItem(`${STORAGE_PREFIX}session_${sessionId}`);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export function deleteSession(sessionId: string) {
  if (!isClient()) return;
  localStorage.removeItem(`${STORAGE_PREFIX}session_${sessionId}`);
  const meta = loadMetadata();
  delete meta[sessionId];
  saveMetadata(meta);
}

// ── whose storage this is ─────────────────────────────────────────────────────────────────
// What the app keeps in this browser belongs to the account that wrote it: study sessions, drafts, the last page of each
// world with its ids (security run 10), the champion picked. On a shared computer it must not outlast that account:
// logout clears it, and an account signing in where another's is stored starts empty. Only the device's settings stay.
const OWNER_KEY = `${STORAGE_PREFIX}owner`;
const DEVICE_SETTINGS = ["appearance", "room", "lamp_day", "sidebar", "sound", "hero_prefs", "tutor_mode"].map((k) => STORAGE_PREFIX + k);

/** Remove the account's keys from this browser (logout, account deletion), and this tab's (the arena's document, an
 * invasion mark). */
export function clearStudyStorage(): void {
  if (!isClient()) return;
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith(STORAGE_PREFIX) && !DEVICE_SETTINGS.includes(k)) localStorage.removeItem(k);
  } catch { /* storage blocked: nothing stored either */ }
  try {
    for (const k of Object.keys(sessionStorage)) if (k.startsWith(STORAGE_PREFIX)) sessionStorage.removeItem(k);
  } catch { /* storage blocked */ }
}

/** The account now signed in on this browser: if the stored sessions belong to another account, they are removed. */
export function claimStudyStorage(userId: string): void {
  if (!isClient()) return;
  try {
    const owner = localStorage.getItem(OWNER_KEY);
    if (owner !== null && owner !== userId) clearStudyStorage();
    localStorage.setItem(OWNER_KEY, userId);
  } catch { /* storage blocked */ }
}
