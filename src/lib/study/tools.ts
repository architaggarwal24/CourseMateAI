// What the study tools ask the server for: quizzes, flashcards and notes about a topic, and how an answer or a card
// went. What the AI writes carries more keys than a screen reads, so each screen narrows it to its own view type.
import type { Rewards } from "@/lib/game/reward-text";
import { api } from "@/lib/api";
import type { Citation } from "./citations";

export const generateQuiz = (topic: string, numQuestions: number, questionType: string, sessionId: string, difficulty = "mixed") =>
  api.POST("/quiz", { body: { topic, num_questions: numQuestions, question_type: questionType, session_id: sessionId, difficulty } });

/** Grade one quiz answer on the server (instant feedback). The first answer to a question is final. */
export const answerQuizQuestion = (quizId: string, questionId: number, answer: string) =>
  api.POST("/quiz/answer", { body: { quiz_id: quizId, question_id: questionId, answer } });

/** Finish a quiz: the server computes the accuracy and awards the rewards, once per quiz. */
export const finishQuiz = (quizId: string) => api.POST("/quiz/finish", { body: { quiz_id: quizId } });

/** A new quiz of a finished quiz's missed questions (no AI call). */
export const retryMissedQuiz = (quizId: string) =>
  api.POST<{ quiz_id: string; topic: string; content: { questions: unknown[] } }>("/quiz/retry", { body: { quiz_id: quizId } });

export const generateFlashcards = (topic: string, sessionId: string, numCards = 10) =>
  api.POST("/flashcards", { body: { topic, session_id: sessionId, num_cards: numCards } });

export interface ReviewCard {
  front: string; back: string; explanation?: string | null; concept: string; topic?: string | null; difficulty?: string | null; source?: string; missed_at?: string
}

/** Flashcards built by the server from questions this user got wrong on the document (arena + quizzes). No LLM. */
export const fetchReviewDeck = async (sessionId: string) =>
  (await api.GET<{ cards: ReviewCard[] }>("/study/review-deck", { query: { session_id: sessionId } })).cards;

/** Tell the server how a flashcard went, so concept mastery (and the Nemesis boss) knows. With the card itself it
 *  also joins the spaced-repetition review queue (its first grade is its first review). Fire and forget. */
export function reviewFlashcard(sessionId: string, concept: string, correct: boolean,
                                card?: { front: string; back: string }): void {
  if (!sessionId || !concept) return;
  const extra = card?.front && card?.back ? { front: card.front, back: card.back } : {};
  void api.POST("/study/flashcards/review", { body: { session_id: sessionId, concept, correct, ...extra } })
    .catch(() => { /* mastery is a bonus */ });
}

/** Notes in a format (summary, detailed, cornell, outline, keyterms, cheatsheet), with page-linked citations. */
export const generateNotes = (topic: string, format: string, sessionId: string) =>
  api.POST<{ mode: string; format?: string; content: string; sources: unknown[]; citations?: Citation[];
    rewards?: Rewards | null }>("/notes", { body: { topic, format, session_id: sessionId } });
