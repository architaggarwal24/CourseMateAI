// What study data is filed under (the `doc_hash` columns). A document's cards, concepts and questions are filed under
// its file's content hash. What is studied on a whole course is filed under the course's own key. Rows that must never
// be shared between accounts (concept maps, a board for an unchecked file) are filed under the owner's key.
import { eq, sql, type SQL } from "drizzle-orm";
import type { SQLiteColumn } from "drizzle-orm/sqlite-core";
import { courseDocuments, courses, documents } from "../db/schema";

const COURSE = "course:";

export const courseHash = (courseId: string): string => `${COURSE}${courseId}`;
export const isCourseHash = (hash: string): boolean => hash.startsWith(COURSE);
export const courseIdOf = (hash: string): string => hash.slice(COURSE.length);
/** In SQL: the hash of the `courses` row a query is on. */
export const courseHashSql = sql`${COURSE} || ${courses.id}`;

/**
 * In SQL: the rows about what a hash stands for. For a course, what was studied on it as a whole and on each of its PDFs:
 * a student who missed something in a chapter has missed it in the course. (Always with the user's own id beside it.)
 */
export const studiedOn = (col: SQLiteColumn, hash: string): SQL => isCourseHash(hash)
  ? sql`(${eq(col, hash)} or ${col} in (select ${documents.fileHash} from ${courseDocuments} inner join ${documents} on ${eq(documents.id, courseDocuments.documentId)} where ${eq(courseDocuments.courseId, courseIdOf(hash))}))`
  : eq(col, hash);

export const ownerHash = (userId: number, hash: string): string => `u${userId}:${hash}`;
/** Every owner key of one account (for `LIKE`). */
export const ownerHashes = (userId: number): string => `u${userId}:%`;
export const isOwnerHash = (hash: string): boolean => /^u\d+:/.test(hash);
