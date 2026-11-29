import { eq } from "drizzle-orm";
import type { RequestContext } from "../context";
import { session as sessionTable } from "../db/schema";
import { HttpError } from "../http";

/**
 * Makes sure the session with this token is gone from the database after Better Auth's sign-out. Better Auth logs and
 * swallows a failed session delete while still clearing the cookie, so a token copied elsewhere would keep working.
 * A surviving row is deleted here; if the database fails, the sign-out is reported as failed (503) so the app can say
 * so and stay signed in on screen (security run 10).
 */
export async function ensureSessionEnded(ctx: Pick<RequestContext, "db">, token: string | undefined | null): Promise<void> {
  if (!token) return;
  try {
    const left = await ctx.db.select({ id: sessionTable.id }).from(sessionTable).where(eq(sessionTable.token, token)).get();
    if (left) await ctx.db.delete(sessionTable).where(eq(sessionTable.token, token));
  } catch {
    throw new HttpError(503, "logout_failed", "We couldn't sign you out. Please try again.", "retry");
  }
}
