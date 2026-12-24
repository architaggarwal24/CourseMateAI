// What a Worker route needs for one request: the bindings, the database, Better Auth, and who is signed in.
import { eq, getTableColumns } from "drizzle-orm";
import { createAuth, isOwner, type Auth, type AuthSettings } from "./auth";
import { createMailer, type Mailer } from "./auth/mailer";
import { getDb, type Db } from "./db";
import { user as userTable } from "./db/schema";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { getEnv } from "./env";
import { TERMS_VERSION } from "@/lib/legal";
import { HttpError } from "./http";

let testMailer: Mailer | null = null;
/** Tests read the codes a fake mailer "sent" (src/server/test/auth-helpers.ts). */
export function setMailerForTests(m: Mailer | null): void {
  testMailer = m;
}

export function authSettings(env: Record<string, unknown> = process.env): AuthSettings {
  const s = (k: string) => (typeof env[k] === "string" ? (env[k] as string) : undefined);
  return {
    BETTER_AUTH_SECRET: s("BETTER_AUTH_SECRET"), BETTER_AUTH_URL: s("BETTER_AUTH_URL"), OWNER_EMAIL: s("OWNER_EMAIL"),
    GOOGLE_CLIENT_ID: s("GOOGLE_CLIENT_ID"), GOOGLE_CLIENT_SECRET: s("GOOGLE_CLIENT_SECRET"),
    GITHUB_CLIENT_ID: s("GITHUB_CLIENT_ID"), GITHUB_CLIENT_SECRET: s("GITHUB_CLIENT_SECRET"),
    PASSWORD_HASH_ITERATIONS: s("PASSWORD_HASH_ITERATIONS"), PASSWORD_BREACH_CHECK: s("PASSWORD_BREACH_CHECK"), EMAIL_DAILY_CAP: s("EMAIL_DAILY_CAP"), EMAIL_FROM: s("EMAIL_FROM"), RESEND_API_KEY: s("RESEND_API_KEY"),
    TURNSTILE_SITE_KEY: s("TURNSTILE_SITE_KEY"), TURNSTILE_SECRET_KEY: s("TURNSTILE_SECRET_KEY"),
    NODE_ENV: s("NODE_ENV"),
  };
}

export interface RequestContext {
  env: CloudflareEnv;
  db: Db;
  auth: Auth;
  settings: AuthSettings;
  mailer: Mailer;
}

export async function requestContext(req: Request): Promise<RequestContext> {
  const env = await getEnv();
  if (!env?.DB) throw new HttpError(503, "database_unavailable", "The database isn't connected. Please try again in a minute.", "retry");
  const settings = authSettings();
  const email = (env as unknown as { EMAIL?: MailerBinding }).EMAIL;
  const mailer = testMailer ?? createMailer({ ...settings, EMAIL: email });
  const auth = createAuth(env.DB, settings, { origin: new URL(req.url).origin, mailer, runInBackground: workerWaitUntil() });
  return { env, db: getDb(env.DB), auth, settings, mailer };
}
type MailerBinding = Parameters<typeof createMailer>[0]["EMAIL"];

/** The Worker request's waitUntil, so codes are sent after the reply (security fix #20); none outside a Worker. */
function workerWaitUntil(): ((work: Promise<unknown>) => void) | undefined {
  if (testMailer) return undefined;                   // tests read the codes straight after the reply
  try {
    const c = getCloudflareContext().ctx;
    return typeof c?.waitUntil === "function" ? (work) => c.waitUntil(work) : undefined;
  } catch {
    return undefined;
  }
}

export type UserRow = typeof userTable.$inferSelect;
export interface CurrentUser {
  id: number;
  row: UserRow;
  owner: boolean;
  admin: boolean;
}

const USER_COLUMNS = Object.keys(getTableColumns(userTable)) as (keyof UserRow)[];

/**
 * The account row out of the session Better Auth just read: it fetched the user (every column: its own fields, the
 * plugins' and our `timezone`) a moment ago, so reading it again is a wasted D1 round trip on every request. If a
 * column is ever missing (a field Better Auth doesn't know), null, and the caller reads the table as before.
 */
export function rowFromSessionUser(u: Record<string, unknown>): UserRow | null {
  const row: Record<string, unknown> = {};
  for (const k of USER_COLUMNS) {
    if (!(k in u)) return null;
    row[k] = u[k] ?? null;
  }
  const id = Number(u.id);
  if (!Number.isInteger(id)) return null;
  return { ...row, id } as UserRow;
}

export async function currentUser(req: Request, ctx: RequestContext): Promise<CurrentUser | null> {
  const s = await ctx.auth.api.getSession({ headers: req.headers });
  if (!s?.user) return null;
  const row = rowFromSessionUser(s.user as unknown as Record<string, unknown>)
    ?? await ctx.db.select().from(userTable).where(eq(userTable.id, Number(s.user.id))).get();
  if (!row) return null;
  const owner = isOwner(row, ctx.settings);
  return { id: row.id, row, owner, admin: owner || row.role === "admin" };
}

/**
 * What an account can still do before it has accepted the current Terms and Privacy Policy (lib/legal.ts): see who it
 * is, accept them, sign out, take its data out, stop paying and leave. Everything else that needs an account is refused
 * here, for every route that asks for one, so the box in the app (TermsGate) can't be walked around by calling the API.
 */
export const WITHOUT_TERMS: ReadonlySet<string> = new Set(["auth/me", "auth/logout", "auth/delete-account", "account/terms", "account/export", "billing", "billing/cancel"]);
const apiPath = (req: Request) => new URL(req.url).pathname.replace(/^\/api\/v1\//, "").replace(/\/+$/, "");

async function assertTerms(req: Request, ctx: RequestContext, u: CurrentUser): Promise<void> {
  if (u.row.termsVersion === TERMS_VERSION || WITHOUT_TERMS.has(apiPath(req))) return;
  // the session may be a few minutes old: ask the table before saying no to somebody who has just accepted
  const now = await ctx.db.select({ v: userTable.termsVersion }).from(userTable).where(eq(userTable.id, u.id)).get();
  if (now?.v === TERMS_VERSION) return;
  throw new HttpError(403, "terms_required", "Please accept the Terms of Service and Privacy Policy to continue. Reload the page to see them.", null, { terms_current: TERMS_VERSION });
}

/** The signed-in account, or an answer that says why not: 401 signed out, 403 the current Terms not accepted yet. */
export async function requireUser(req: Request, ctx: RequestContext): Promise<CurrentUser> {
  const u = await currentUser(req, ctx);
  if (!u) throw new HttpError(401, "unauthenticated", "Please log in to continue.", "relogin");
  await assertTerms(req, ctx, u);
  return u;
}

export async function requireAdmin(req: Request, ctx: RequestContext): Promise<CurrentUser> {
  const u = await requireUser(req, ctx);
  if (!u.admin) throw new HttpError(403, "forbidden", "Only admins can do that.");
  return u;
}
