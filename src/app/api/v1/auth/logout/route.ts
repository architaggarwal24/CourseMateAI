import { ensureSessionEnded } from "@/server/auth/logout";
import { api } from "@/server/route";

export const dynamic = "force-dynamic";

// Sign out ends the session on the server, not only in this browser (see ensureSessionEnded).
export const POST = api(async (req, ctx) => {
  const before = await ctx.auth.api.getSession({ headers: req.headers, query: { disableCookieCache: true } }).catch(() => null);
  const res = await ctx.auth.api.signOut({ headers: req.headers, asResponse: true });
  await ensureSessionEnded(ctx, before?.session?.token);
  const headers = new Headers({ "cache-control": "no-store" });
  for (const c of res.headers.getSetCookie()) headers.append("set-cookie", c);
  return Response.json({ ok: true }, { headers });
});
