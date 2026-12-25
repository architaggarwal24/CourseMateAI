// What an upload may be. The browser checks these before sending; the server (src/server/study/documents.ts,
// src/server/chat/attachments.ts) enforces them.
const MB = 1024 * 1024;

/** A study file (PDF, Word, PowerPoint, Excel, text or a picture). */
export const MAX_FILE_MB = 50;
export const MAX_FILE_BYTES = MAX_FILE_MB * MB;
export const MAX_PAGES = 3000;

/** A course's name and description, and the topic of a quiz, an exam or a fight. */
export const COURSE_NAME_CHARS = 80;
export const COURSE_DESCRIPTION_CHARS = 500;
export const TOPIC_CHARS = 200;

/** Files attached to one chat question; the text read from one of them. */
export const MAX_ATTACHMENTS = 5;
export const MAX_ATTACHMENT_CHARS = 40_000;
