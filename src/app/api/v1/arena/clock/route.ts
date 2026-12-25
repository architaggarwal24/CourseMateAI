// Accessibility: the relaxed clock (half again as long to answer in every fight made from now on). Kept with the account.
import { requireUser } from "@/server/context";
import { rateLimit, readJson } from "@/server/http";
import { api } from "@/server/route";
import { setRelaxedClock } from "@/server/game/battle-create";

export const dynamic = "force-dynamic";

export const POST = api(async (req, ctx) => {
  const u = await requireUser(req, ctx);
  await rateLimit(ctx.db, `arena-clock:${u.id}`, 20, 60);
  return setRelaxedClock(ctx, u.id, (await readJson(req)).relaxed);
});
