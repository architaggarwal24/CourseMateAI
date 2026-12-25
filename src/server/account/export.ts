// A copy of your data (access requests). Everything
// the app keeps about you, as one JSON file: the profile, plan, documents and courses (their details; the PDFs are
// yours already), study history, game progress, payments' status and the deletion log. Never in it: password
// hashes, sign-in sessions and tokens, two-step secrets, or cached AI output.
import { eq, inArray } from "drizzle-orm";
import type { SQLiteColumn, SQLiteTable } from "drizzle-orm/sqlite-core";
import type { CurrentUser, RequestContext } from "../context";
import * as s from "../db/schema";

/** The tables a person's rows are copied from, by the name they get in the file. */
const TABLES: Record<string, SQLiteTable & { userId: SQLiteColumn }> = {
  plans: s.userPlans, documents: s.documents, courses: s.courses, trash: s.trash, usage_by_day: s.usageDaily,
  activity: s.activityLog, quizzes: s.quizzes, quiz_bank: s.quizBank, concept_mastery: s.conceptMastery,
  missed_questions: s.missedQuestions, review_cards: s.reviewItems, review_log: s.reviewLogs, exams: s.exams,
  progress: s.userProgress, rewards: s.rewardEvents, avatar: s.userAvatar, bestiary: s.bestiaryRecords,
  champions: s.championProgress, champion_challenges: s.championChallenges, champion_unlocks: s.championUnlocks,
  hero: s.heroState, items: s.itemProgress, forge_materials: s.forgeMaterials, quests: s.questScrolls,
  daily_quests: s.dailyQuests, achievements: s.userAchievements, inventory: s.userInventory, buffs: s.userBuffs,
  arena_battles: s.arenaBattles, arena_scores: s.arenaScores, arena_bests: s.arenaPersonalBests, expeditions: s.arenaRuns,
  gauntlets: s.arenaGauntlets, subscriptions: s.subscriptions, mana_wallet: s.aiWallet, mana_ledger: s.manaLedger,
  mana_orders: s.manaOrders, deletion_log: s.deletionLog,
  plan_notices: s.planNotices, invites_used: s.inviteRedemptions, actions_by_day: s.dailyActionCounts,
};
/** What hangs under one of those rows, and has no user of its own. */
const UNDER: Record<string, { table: SQLiteTable; key: SQLiteColumn; parent: SQLiteTable & { id: SQLiteColumn; userId: SQLiteColumn } }> = {
  quiz_answers: { table: s.quizAnswers, key: s.quizAnswers.quizId, parent: s.quizzes },
  exam_questions: { table: s.examQuestions, key: s.examQuestions.examId, parent: s.exams },
  exam_answers: { table: s.examAnswers, key: s.examAnswers.examId, parent: s.exams },
  course_documents: { table: s.courseDocuments, key: s.courseDocuments.courseId, parent: s.courses },
};
/** Kept about an account and not in the file, and why (export.test.ts wants every table here or above). */
export const LEFT_OUT: Record<string, string> = {
  user: "it is the profile", session: "a way in", account: "a way in: password hash and provider tokens", twoFactor: "a way in",
  generationCache: "copies of AI answers, gone within days", trashChunks: "the text of a PDF you uploaded", documentChunks: "the text of a PDF you uploaded",
  arenaQuestions: "a fight's working copy of its questions; what you missed is in missed_questions",
};
export const EXPORTED = [...Object.values(TABLES), ...Object.values(UNDER).map((u) => u.table)];

/** Inside some rows: never handed out, even to their owner (keys and signatures from the payment provider). */
const NEVER = new Set(["secret", "signature", "token", "password"]);
const clean = (row: Record<string, unknown>) => Object.fromEntries(Object.entries(row).filter(([k]) => ![...NEVER].some((n) => k.toLowerCase().includes(n))));

export async function exportData(ctx: RequestContext, u: CurrentUser, now = new Date()) {
  const r = u.row;
  const out: Record<string, unknown> = {
    exported_at: now.toISOString(),
    about: "Everything CourseMateAI keeps about your account. Your PDFs themselves aren't included: you uploaded them.",
    profile: {
      id: r.id, name: r.name, username: r.displayUsername || r.username, email: r.email, email_verified: r.emailVerified,
      created_at: r.createdAt, timezone: r.timezone, two_step_sign_in: !!r.twoFactorEnabled,
      terms_version: r.termsVersion ?? null, terms_accepted_at: r.termsAcceptedAt ?? null,
    },
  };
  const read = [
    ...Object.entries(TABLES).map(([name, table]) => ({ name, table, where: eq(table.userId, u.id) })),
    ...Object.entries(UNDER).map(([name, { table, key, parent }]) => ({ name, table, where: inArray(key, ctx.db.select({ id: parent.id }).from(parent).where(eq(parent.userId, u.id))) })),
  ];
  // in one round trip: how many database calls a request may make is limited, and there are nearly fifty tables
  const found = await ctx.db.batch(read.map(({ table, where }) => ctx.db.select().from(table).where(where)) as unknown as Parameters<typeof ctx.db.batch>[0]) as unknown as unknown[][];
  for (const [i, { name }] of read.entries()) {
    const rows = found[i];
    out[name] = (rows as Record<string, unknown>[]).map((row) => {
      const c = clean(row);
      if (name === "trash" && typeof c.row === "string") delete c.row;               // its details, not the stored copy
      return c;
    });
  }
  return out;
}
