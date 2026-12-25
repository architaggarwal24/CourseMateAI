// Everything the header and sidebar show: progress, today's quests, the shop, buffs and potions, and (once) the
// word that the plan changed.
import { pendingPlanNotice } from "@/server/account/plan-notices";
import { hud } from "@/server/game/avatar";
import { optionalPlayer } from "@/server/game/player";
import { api } from "@/server/route";

export const dynamic = "force-dynamic";

export const GET = api(async (req, ctx) => {
  const p = await optionalPlayer(req, ctx);
  if (!p) return hud(ctx, null);
  // side by side: the header waits on this on every screen
  const [view, notice] = await Promise.all([hud(ctx, p), pendingPlanNotice(ctx.db, p.id)]);
  return { ...view, plan_notice: notice };
});
