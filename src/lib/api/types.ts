// What the API answers with, for the answers more than one screen reads. The routes are in src/app/api/v1; what each
// one returns is built in src/server.

export interface BillingStatus {
  enabled: boolean;
  key_id?: string | null;
  provider?: string | null;
  subscription?: SubscriptionOut | null;
}

export interface CheckoutResponse {
  amount: number;
  currency: string;
  key_id: string;
  period: string;
  prefill: Record<string, string>;
  provider: string;
  short_url?: string | null;
  subscription_id: string;
  tier: string;
  tier_name: string;
}

/** A retrieved passage the answer can cite as [n]: which document, which page, and its text (to highlight). */
export interface Citation {
  doc_id?: string | null;
  doc_name?: string | null;
  label: string;
  n: number;
  page?: number | null;
  snippet: string;
  text: string;
}

export interface Course {
  created_at: string;
  description?: string | null;
  documents: CourseDocument[];
  /** The day of the exam (YYYY-MM-DD), if one is set. */
  exam_date?: string | null;
  id: string;
  name: string;
  ready: number;
  updated_at: string;
}

interface CourseDocument {
  chunks?: number | null;
  filename: string;
  id: string;
  pdf_available: boolean;
  status: string;
}

/** One uploaded PDF. `id` is the session_id every study endpoint takes. */
export interface DocumentOut {
  chunks?: number | null;
  created_at: string;
  documents?: unknown[] | null;
  embedding_model?: string | null;
  error?: string | null;
  file_hash: string;
  filename: string;
  id: string;
  kind?: string | null;
  last_used_at: string;
  pdf_available?: boolean | null;
  pinned?: boolean | null;
  status: "queued" | "reading" | "indexing" | "ready" | "failed";
}

export interface EntitlementsResponse {
  features: Record<string, FeatureEntitlement>;
  tier: string;
  tier_name: string;
}

export interface Exam {
  answered: number;
  deadline: string;
  difficulty: string;
  doc_name: string;
  id: string;
  length: number;
  questions: ExamQuestion[];
  result?: ExamResult | null;
  rewards?: Record<string, unknown> | null;
  seconds_left: number;
  session_id: string;
  started_at: string;
  status: string;
  time_limit_s: number;
  topics: string[];
  total: number;
}

export interface ExamAnswerResponse {
  answer?: string | null;
  answered: number;
  flagged: boolean;
  index: number;
  ok: boolean;
  seconds_left: number;
}

export interface ExamOptionsResponse {
  difficulties: string[];
  lengths: number[];
  max_topics: number;
  seconds_per_question: Record<string, number>;
  suggested_topics: string[];
}

export interface ExamQuestion {
  answer?: string | null;
  concept?: string | null;
  correct?: boolean | null;
  correct_answer?: string | null;
  difficulty?: string | null;
  explanation?: string | null;
  flagged?: boolean;
  index: number;
  options: string[];
  question: string;
}

interface ExamResult {
  accuracy: number;
  auto_submitted: boolean;
  concepts: Record<string, unknown>[];
  difficulties: Record<string, unknown>[];
  score: number;
  submitted_at: string;
  time_used_s: number;
  total: number;
  unanswered: number;
  weak_concepts: string[];
}

interface FeatureEntitlement {
  enabled: boolean;
  name: string;
  required_tier: string;
  required_tier_name: string;
}

export interface PlanNotice {
  id: number;
  kind: "upgrade" | "extend";
  tier: "apprentice" | "scholar" | "sage" | "archmage";
  tier_name: string;
  from_tier: "apprentice" | "scholar" | "sage" | "archmage";
  from_tier_name: string;
  source: "admin" | "invite" | "subscription";
  expires_at: string | null;
  from_expires_at: string | null;
  note: string | null;
  from_name: string | null;
  unlocked: { feature: string; name: string }[];
  gains: { key: "documents" | "courses" | "ai_calls_day" | "pdf_mb"; from: number; to: number }[];
  created_at: string;
}

export interface PlanOut {
  currency: string;
  features: string[];
  highlights: string[];
  limits: Record<string, number>;
  name: string;
  price_month: number;
  price_year: number;
  tagline: string;
  tier: string;
}

export interface PlansResponse {
  currency: string;
  payments_enabled: boolean;
  plans: PlanOut[];
}

export interface ReviewAddResponse {
  added: number;
  existing: number;
  ok: boolean;
  skipped: number;
  stats: ReviewStats;
}

interface ReviewDocument {
  name?: string | null;
  session_id?: string | null;
}

export interface ReviewGradeResponse {
  item: ReviewItem;
  mastery?: Record<string, unknown> | null;
  ok: boolean;
  rewards?: Record<string, unknown> | null;
  stats: ReviewStats;
}

export interface ReviewItem {
  back: string;
  concept?: string | null;
  document: ReviewDocument;
  /** Shown before it is due, because its course's exam is near. */
  early?: boolean;
  due: string;
  explanation?: string | null;
  front: string;
  id: number;
  intervals?: Record<string, number> | null;
  lapses: number;
  reps: number;
  source: string;
  state: string;
}

export interface ReviewQueueResponse {
  items: ReviewItem[];
  ok: boolean;
  stats: ReviewStats;
}

export interface ReviewStats {
  by_source: Record<string, number>;
  due: number;
  /** Of `due`: cards brought forward today because a course's exam is near. */
  exam_ahead?: number;
  learning: number;
  locked?: boolean;
  new: number;
  new_left_today: number;
  new_waiting: number;
  next_due_at?: string | null;
  review: number;
  reviewed_today: number;
  total: number;
}

export interface SubscriptionOut {
  cancel_at_period_end: boolean;
  current_end?: string | null;
  id: string;
  period: string;
  provider: string;
  short_url?: string | null;
  status: string;
  tier: string;
  tier_name: string;
}

/** Returned immediately; indexing continues in the background (poll GET /documents/{id}). */
export interface UploadResponse {
  document: DocumentOut;
  message: string;
  ok: boolean;
  reused: boolean;
  session_id: string;
}

interface UsageDay {
  ai_calls: number;
  day: string;
  tokens: number;
}

export interface UsageResponse {
  expires_at?: string | null;
  history: UsageDay[];
  limits: Record<string, number>;
  resets: Record<string, string>;
  source: string;
  tier: string;
  tier_name: string;
  used: Record<string, number>;
}
