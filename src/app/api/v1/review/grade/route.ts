// Grade one card: 1 Again, 2 Hard, 3 Good, 4 Easy. FSRS sets when it comes back.
import { requireUser } from "@/server/context";
import { HttpError, rateLimit, readJson } from "@/server/http";
import { api } from "@/server/route";
import { gradeCard } from "@/server/study/mastery";
import { statsFor } from "@/server/study/review";
import { onReviewGraded } from "@/server/game/hooks";
import { playerOf } from "@/server/game/player";

export const dynamic = "force-dynamic";

export const POST = api(async (req, ctx) => {
  const u = await requireUser(req, ctx);
  await rateLimit(ctx.db, `review-grade:${u.id}`, 240, 60);
  const b = await readJson(req);
  if (!Number.isInteger(b.item_id)) throw new HttpError(422, "validation_error", "Some of the information you entered is invalid.", null, { field: "item_id" });
  const out = await gradeCard(ctx, u, b.item_id as number, b.rating, { reps: b.reps as number | null | undefined, durationMs: b.duration_ms as number | null | undefined });
  const stats = await statsFor(ctx, u);
  const rewards = await onReviewGraded(ctx, await playerOf(req, ctx, u), stats);
  return { ok: true, item: out.item, mastery: out.mastery, stats: rewards ? await statsFor(ctx, u) : stats, rewards };
});
