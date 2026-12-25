// Which players share a document leaderboard.
//
// A document's file_hash comes from the browser. For a PDF the server checks it against the uploaded bytes
// (pdf_stored is set only then); for Word, PowerPoint, Excel, text and images it is never checked, so anyone could
// claim another document's hash. Document boards are therefore shared only through a checked hash: an unchecked one
// is kept to its owner ("u<userId>:<hash>"), and a course's hash ("course:<id>") already belongs to one person.
// Mastery, missed questions and the review queue keep using the plain hash: they are always filtered by user too.
import { and, eq, sql } from "drizzle-orm";
import { documents } from "../db/schema";
import type { RequestContext } from "../context";
import { iso, normTopic, weekStart } from "./arena-rules";
import { isCourseHash, isOwnerHash, ownerHash } from "../study/hash";

export async function boardHash(ctx: RequestContext, userId: number, sessionId: string, docHash: string): Promise<string> {
  if (isCourseHash(docHash) || isOwnerHash(docHash)) return docHash;
  const row = await ctx.db.select({ checked: documents.pdfStored }).from(documents)
    .where(and(eq(documents.id, sessionId), eq(documents.userId, userId))).get();
  return row?.checked ? docHash : ownerHash(userId, docHash);
}

/** Each player's best won battle, best first: topic + difficulty (+ document), or this week's at a difficulty. */
export async function leaderboard(ctx: RequestContext, userId: number, topic: string, difficulty: string, docHash: string | null, scope: "topic" | "global") {
  const where = scope === "global"
    ? sql`difficulty = ${difficulty} AND created_at >= ${iso(weekStart())}`
    : docHash ? sql`topic_key = ${normTopic(topic)} AND difficulty = ${difficulty} AND doc_hash = ${docHash}` : sql`topic_key = ${normTopic(topic)} AND difficulty = ${difficulty}`;
  const rows = await ctx.db.all<{ user_id: number; username: string; grade: string; accuracy: number; time_seconds: number; created_at: string; topic: string }>(sql`
    SELECT b.*, coalesce(u.display_username, u.username, b.username) AS username
      FROM (SELECT s.*, ROW_NUMBER() OVER (PARTITION BY user_id ORDER BY accuracy DESC, time_seconds ASC, created_at ASC) AS rn
        FROM arena_scores s WHERE ${where}) b LEFT JOIN user u ON u.id = b.user_id
      WHERE b.rn = 1 ORDER BY b.accuracy DESC, b.time_seconds ASC, b.created_at ASC LIMIT 100`);   // today's name, not the one at win time
  return rows.map((r, i) => ({
    rank: i + 1, username: r.username, grade: r.grade, accuracy: r.accuracy, time: r.time_seconds, date: r.created_at.slice(0, 10),
    is_me: r.user_id === userId, ...(scope === "global" ? { topic: r.topic } : {}),
  }));
}
