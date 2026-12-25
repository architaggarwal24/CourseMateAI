// The Trash. Deleting a PDF or a course moves it here for TRASH_DAYS; it can be restored until then, or deleted for good.
//
// A trashed item leaves the live tables (documents / courses) entirely, so every other query keeps working without
// knowing the Trash exists. What it needs to come back is kept beside it:
//   a PDF     its row (JSON), its chunks (trash_chunks), its course memberships; its R2 file and search vectors stay
//             where they are until it is deleted for good
//   a course  its row and its list of PDFs (a PDF deleted since is simply left out on restore)
// Moving in and out is one D1 batch (a transaction: all or nothing). Every move is written to deletion_log.
import { and, count, eq, gt, inArray, lt, sql } from "drizzle-orm";
import type { CurrentUser, RequestContext } from "../context";
import { conceptMaps, conceptMastery, courseDocuments, courses, deletionLog, documentChunks, documents, missedQuestions, quizBank, reviewItems, reviewLogs, trash, trashChunks } from "../db/schema";
import { background } from "../env";
import { HttpError } from "../http";
import { limits, planLimit, tierFor } from "../plans";
import { vectorId, type SearchDeps } from "../search";
import { r2Key } from "./limits";
import { DAY_MS, stamp } from "../time";
import { courseHash, ownerHash } from "./hash";

/** How long a deleted PDF or course can be restored. */
const TRASH_DAYS = 30;
/** How long the deletion log keeps a line. */
const LOG_DAYS = 365;

type DocumentRow = typeof documents.$inferSelect;
type CourseRow = typeof courses.$inferSelect;
type TrashRow = typeof trash.$inferSelect;
interface Link { course_id?: string; document_id?: string; position: number; added_at: string }

const plusDays = (iso: string, days: number) => new Date(Date.parse(iso) + days * DAY_MS).toISOString();
const daysLeft = (expiresAt: string, now = Date.now()) => Math.max(0, Math.ceil((Date.parse(expiresAt) - now) / DAY_MS));

function logLine(userId: number, actorId: number, action: typeof deletionLog.$inferInsert["action"], kind: "document" | "course" | "account", itemId: string | null, itemName: string | null, at = stamp()) {
  return { userId, actorId, action, kind, itemId, itemName, at };
}

/** Write a line to the deletion log (and drop lines older than a year). */
export async function logDeletion(ctx: RequestContext, line: ReturnType<typeof logLine>) {
  await ctx.db.batch([
    ctx.db.insert(deletionLog).values(line),
    ctx.db.delete(deletionLog).where(lt(deletionLog.at, plusDays(line.at, -LOG_DAYS))),
  ]);
}
export { logLine };

// ── into the Trash ─────────────────────────────────────────────────────────────────────────────────────────────
export async function trashDocument(ctx: RequestContext, user: CurrentUser, row: DocumentRow, now = stamp()) {
  const links = await ctx.db.select().from(courseDocuments).where(eq(courseDocuments.documentId, row.id)).all();
  await ctx.db.batch([
    ctx.db.insert(trash).values({
      id: row.id, userId: row.userId, kind: "document", name: row.filename, row: JSON.stringify(row),
      links: JSON.stringify(links.map((l): Link => ({ course_id: l.courseId, position: l.position, added_at: l.addedAt }))),
      deletedAt: now, expiresAt: plusDays(now, TRASH_DAYS),
    }),
    ctx.db.insert(trashChunks).select(
      ctx.db.select({ userId: sql<number>`${row.userId}`.as("user_id"), documentId: documentChunks.documentId, idx: documentChunks.idx, page: documentChunks.page, text: documentChunks.text })
        .from(documentChunks).where(eq(documentChunks.documentId, row.id)),
    ),
    ctx.db.delete(documents).where(eq(documents.id, row.id)),            // its chunks and memberships go with it
    ctx.db.insert(deletionLog).values(logLine(row.userId, user.id, "trashed", "document", row.id, row.filename, now)),
  ]);
}

export async function trashCourse(ctx: RequestContext, user: CurrentUser, row: CourseRow, now = stamp()) {
  const links = await ctx.db.select().from(courseDocuments).where(eq(courseDocuments.courseId, row.id)).all();
  await ctx.db.batch([
    ctx.db.insert(trash).values({
      id: row.id, userId: row.userId, kind: "course", name: row.name, row: JSON.stringify(row),
      links: JSON.stringify(links.map((l): Link => ({ document_id: l.documentId, position: l.position, added_at: l.addedAt }))),
      deletedAt: now, expiresAt: plusDays(now, TRASH_DAYS),
    }),
    ctx.db.delete(courses).where(eq(courses.id, row.id)),
    ctx.db.insert(deletionLog).values(logLine(row.userId, user.id, "trashed", "course", row.id, row.name, now)),
  ]);
}

// ── what's in it ───────────────────────────────────────────────────────────────────────────────────────────────
export async function listTrash(ctx: RequestContext, deps: SearchDeps | null, user: CurrentUser, now = new Date()) {
  background(() => purgeExpired(ctx, deps, now));
  const rows = await ctx.db.select().from(trash).where(and(eq(trash.userId, user.id), gt(trash.expiresAt, now.toISOString()))).all();
  rows.sort((a, b) => b.deletedAt.localeCompare(a.deletedAt));
  return {
    days: TRASH_DAYS,
    items: rows.map((r) => {
      const links = JSON.parse(r.links) as Link[];
      const row = JSON.parse(r.row) as Partial<DocumentRow>;
      return {
        id: r.id, kind: r.kind, name: r.name, deleted_at: r.deletedAt, expires_at: r.expiresAt, days_left: daysLeft(r.expiresAt, now.getTime()),
        ...(r.kind === "document" ? { pages: row.pages ?? null, courses: links.length } : { documents: links.length }),
      };
    }),
  };
}

async function owned(ctx: RequestContext, user: CurrentUser, id: string): Promise<TrashRow> {
  const r = await ctx.db.select().from(trash).where(eq(trash.id, id)).get();
  if (!r || r.userId !== user.id) throw new HttpError(404, "not_in_trash", "That isn't in your Trash (it may have been deleted for good).");
  return r;
}

// ── back out ───────────────────────────────────────────────────────────────────────────────────────────────────
export async function restoreFromTrash(ctx: RequestContext, user: CurrentUser, id: string, now = stamp()) {
  const r = await owned(ctx, user, id);
  const tier = await tierFor(ctx.db, user);
  const lim = limits(tier);
  if (r.kind === "document") {
    const row = JSON.parse(r.row) as DocumentRow;
    const have = (await ctx.db.select({ n: count() }).from(documents).where(eq(documents.userId, user.id)).get())?.n ?? 0;
    if (have >= lim.documents) {
      throw planLimit(tier, "documents", have, lim.documents, `Your plan holds ${lim.documents} documents and you have ${have}. Delete one first, or upgrade.`);
    }
    if (await ctx.db.select({ id: documents.id }).from(documents).where(eq(documents.id, id)).get()) {
      throw new HttpError(409, "already_restored", "That PDF is already back in your library.");
    }
    const links = JSON.parse(r.links) as Link[];
    const live = links.length
      ? new Set((await ctx.db.select({ id: courses.id }).from(courses).where(and(eq(courses.userId, user.id), inArray(courses.id, links.map((l) => l.course_id!)))).all()).map((c) => c.id))
      : new Set<string>();
    const back = links.filter((l) => live.has(l.course_id!));
    await ctx.db.batch([
      ctx.db.insert(documents).values({ ...row, updatedAt: now }),
      ctx.db.insert(documentChunks).select(
        ctx.db.select({ documentId: trashChunks.documentId, idx: trashChunks.idx, page: trashChunks.page, text: trashChunks.text })
          .from(trashChunks).where(eq(trashChunks.documentId, id)),
      ),
      ...back.map((l) => ctx.db.insert(courseDocuments).values({ courseId: l.course_id!, documentId: id, position: l.position, addedAt: l.added_at }).onConflictDoNothing()),
      ctx.db.delete(trashChunks).where(eq(trashChunks.documentId, id)),
      ctx.db.delete(trash).where(eq(trash.id, id)),
      ctx.db.insert(deletionLog).values(logLine(user.id, user.id, "restored", "document", id, r.name, now)),
    ]);
    // As in startUpload: parallel restores can all pass the count above,
    // so count again now that it is back, and send it back to the Trash (same expiry) if that went over. Racers for
    // the last slot may all be refused, but never all kept.
    const after = (await ctx.db.select({ n: count() }).from(documents).where(eq(documents.userId, user.id)).get())?.n ?? 0;
    if (after > lim.documents) {
      const restored = await ctx.db.select().from(documents).where(eq(documents.id, id)).get();
      if (restored) await trashDocument(ctx, user, restored, r.deletedAt);
      throw planLimit(tier, "documents", after - 1, lim.documents, `Your plan holds ${lim.documents} documents and you have ${after - 1}. Delete one first, or upgrade.`);
    }
    return { ok: true, kind: "document" as const, id, name: r.name, courses: back.length };
  }
  const row = JSON.parse(r.row) as CourseRow;
  const n = (await ctx.db.select({ n: count() }).from(courses).where(eq(courses.userId, user.id)).get())?.n ?? 0;
  const allowed = lim.courses;
  if (n >= allowed) {
    throw planLimit(tier, "courses", n, allowed, `Your plan holds ${allowed} courses and you have ${n}. Delete one first, or upgrade.`);
  }
  const links = JSON.parse(r.links) as Link[];
  const liveDocs = links.length
    ? new Set((await ctx.db.select({ id: documents.id }).from(documents).where(and(eq(documents.userId, user.id), inArray(documents.id, links.map((l) => l.document_id!)))).all()).map((d) => d.id))
    : new Set<string>();
  const back = links.filter((l) => liveDocs.has(l.document_id!));
  await ctx.db.batch([
    ctx.db.insert(courses).values({ ...row, updatedAt: now }),
    ...back.map((l) => ctx.db.insert(courseDocuments).values({ courseId: id, documentId: l.document_id!, position: l.position, addedAt: l.added_at }).onConflictDoNothing()),
    ctx.db.delete(trash).where(eq(trash.id, id)),
    ctx.db.insert(deletionLog).values(logLine(user.id, user.id, "restored", "course", id, r.name, now)),
  ]);
  const afterCourses = (await ctx.db.select({ n: count() }).from(courses).where(eq(courses.userId, user.id)).get())?.n ?? 0;
  if (afterCourses > allowed) {                                       // the same recount as documents, above
    const restored = await ctx.db.select().from(courses).where(eq(courses.id, id)).get();
    if (restored) await trashCourse(ctx, user, restored, r.deletedAt);
    throw planLimit(tier, "courses", afterCourses - 1, allowed, `Your plan holds ${allowed} courses and you have ${afterCourses - 1}. Delete one first, or upgrade.`);
  }
  return { ok: true, kind: "course" as const, id, name: r.name, documents: back.length };
}

/** What a document keeps outside the database: its search index and its PDF. */
export async function dropFiles(ctx: RequestContext, deps: SearchDeps | null, row: DocumentRow) {
  if (row.chunks > 0 && deps) await deps.vectors.deleteByIds(Array.from({ length: row.chunks }, (_, i) => vectorId(row.id, i)));
  if (row.pdfStored) await ctx.env.FILES.delete(r2Key(row.userId, row.id));
}

// ── gone for good ──────────────────────────────────────────────────────────────────────────────────────────────
async function destroy(ctx: RequestContext, deps: SearchDeps | null, r: TrashRow, actorId: number, action: "purged" | "expired") {
  if (r.kind === "document") {
    const row = JSON.parse(r.row) as DocumentRow;
    await dropFiles(ctx, deps, row);
    await forgetStudyData(ctx, r.userId, r.id, row.fileHash);
  } else if (r.kind === "course") {
    await forgetStudyData(ctx, r.userId, r.id, courseHash(r.id));   // what was learned over the whole course
  }
  await ctx.db.batch([
    ctx.db.delete(trashChunks).where(eq(trashChunks.documentId, r.id)),
    ctx.db.delete(trash).where(eq(trash.id, r.id)),
    ctx.db.insert(deletionLog).values(logLine(r.userId, actorId, action, r.kind, r.id, r.name)),
  ]);
}

/**
 * What was learned from a document goes with it for good: its saved quiz questions, review cards and
 * their grades, missed questions, concept counts and concept map. Kept when the same file is still in another of the
 * account's documents (live or in the Trash), since those share it. Scores, exam results and expedition runs stay:
 * they are the player's history, not the document's content.
 */
async function forgetStudyData(ctx: RequestContext, userId: number, docId: string, hash: string | null | undefined) {
  if (!hash) return;
  const live = await ctx.db.select({ id: documents.id }).from(documents).where(and(eq(documents.userId, userId), eq(documents.fileHash, hash))).limit(1).all();
  if (live.length) return;
  const trashed = await ctx.db.select({ id: trash.id, row: trash.row }).from(trash).where(and(eq(trash.userId, userId), eq(trash.kind, "document"))).all();
  if (trashed.some((t) => t.id !== docId && (JSON.parse(t.row) as DocumentRow).fileHash === hash)) return;
  const items = ctx.db.select({ id: reviewItems.id }).from(reviewItems).where(and(eq(reviewItems.userId, userId), eq(reviewItems.docHash, hash)));
  await ctx.db.batch([
    ctx.db.delete(reviewLogs).where(and(eq(reviewLogs.userId, userId), inArray(reviewLogs.itemId, items))),
    ctx.db.delete(reviewItems).where(and(eq(reviewItems.userId, userId), eq(reviewItems.docHash, hash))),
    ctx.db.delete(quizBank).where(and(eq(quizBank.userId, userId), eq(quizBank.docHash, hash))),
    ctx.db.delete(conceptMastery).where(and(eq(conceptMastery.userId, userId), eq(conceptMastery.docHash, hash))),
    ctx.db.delete(missedQuestions).where(and(eq(missedQuestions.userId, userId), eq(missedQuestions.docHash, hash))),
    ctx.db.delete(conceptMaps).where(eq(conceptMaps.docHash, ownerHash(userId, hash))),
  ]);
}

export async function deleteForever(ctx: RequestContext, deps: SearchDeps | null, user: CurrentUser, id: string) {
  const r = await owned(ctx, user, id);
  await destroy(ctx, deps, r, user.id, "purged");
  return { ok: true };
}

/** At most this many a time: each is a few calls to the file store and the search index. */
const PURGE_BATCH = 5;
/** Items past their 30 days are deleted for good, whoever's they are: every upload, delete and visit to the Trash does a
 *  few in the background (the person who left them may never come back). */
export async function purgeExpired(ctx: RequestContext, deps: SearchDeps | null, now = new Date()) {
  const old = await ctx.db.select().from(trash).where(lt(trash.expiresAt, now.toISOString())).orderBy(trash.expiresAt).limit(PURGE_BATCH).all();
  for (const r of old) await destroy(ctx, deps, r, r.userId, "expired");
  return old.length;
}

/** An account being deleted: its trashed PDFs' files and vectors too (the rows go with the account). */
export async function purgeTrashFiles(ctx: RequestContext, deps: SearchDeps | null, userId: number) {
  const rows = await ctx.db.select().from(trash).where(and(eq(trash.userId, userId), eq(trash.kind, "document"))).all();
  for (const r of rows) await dropFiles(ctx, deps, JSON.parse(r.row) as DocumentRow);
}
