export interface SessionMeta {
  type: string;
  preview: string;
  updated: string;
}

export interface Message {
  role: "system" | "user" | "assistant";
  content: string;
  type?: string;
}

export interface QuizQuestion {
  id: number;
  question: string;
  options: string[];
  // The server no longer sends these with the questions; they arrive per question, once it is answered.
  // (Present only on quizzes saved in the browser before that change.)
  correct_answer?: string;
  explanation?: string;
  difficulty?: string;
}

/** What POST /quiz/answer returns for one question. */
export interface QuizFeedback {
  correct: boolean;
  correct_answer: string;
  explanation?: string | null;
  /** Where the answer is in the material ("Bio.pdf · p.2"), and the idea the question tests. */
  source?: string | null;
  concept?: string | null;
}

export interface QuizData {
  questions: QuizQuestion[];
}
