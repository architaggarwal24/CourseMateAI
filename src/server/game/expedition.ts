// Expedition: moving on the map. A fight node starts an ordinary arena battle with the run's hearts, relics and Focus
// bonus; rest and shop leave a choice; treasure gives a relic at once. (The run itself: expedition-run.ts.)
import { and, eq, sql } from "drizzle-orm";
import type { RequestContext } from "../context";
import { arenaBattles, arenaRuns } from "../db/schema";
import { weakConcepts } from "../study/mastery";
import { publicBoss, state as battleState } from "./battle";
import { createBattle, fighterOf, newBoss, summonable } from "./battle-create";
import { end as endBattle } from "./battle-end";
import { conceptTopic, err, iso, J } from "./arena-rules";
import { NEMESIS_SPECIES } from "./bestiary";
import {
  actMap, finish, grantRelic, need, nodeOf, offer, pendingFor, POINTS, publicRelic, reachable, rngFor, score, setPending, state, type Node, type Run,
} from "./expedition-run";
import type { Player } from "./store";

const DIFFICULTY_UP: Record<string, string> = { easy: "medium", medium: "hard", hard: "nightmare", nightmare: "nightmare" };
const HP_SCALE: Record<string, number> = { battle: 1, nemesis: 1, elite: 1.25, boss: 1.5 };
const TREASURE_FALLBACK_GOLD = 50, NEMESIS_TARGETS = 5;
const FIGHT_KINDS = ["battle", "elite", "nemesis", "boss"];

async function fightPlan(ctx: RequestContext, run: Run, node: Node) {
  const act = J<{ topic: string }[]>(run.actsJson, [])[run.act - 1];
  const plan: { topic: string; difficulty: string; targets: string[] | null } = { topic: act.topic, difficulty: run.difficulty, targets: null };
  if (node.kind === "elite" || node.kind === "boss") plan.difficulty = DIFFICULTY_UP[run.difficulty];
  if (node.kind === "nemesis") {
    const targets = (await weakConcepts(ctx, run.userId, run.docHash, NEMESIS_TARGETS)).map((c) => c.concept);
    if (targets.length) { plan.targets = targets; plan.topic = conceptTopic("Nemesis", targets); }
  }
  return plan;
}

async function checkCanTravel(ctx: RequestContext, run: Run, nodeId: string) {
  if (run.status !== "active") throw err("run_finished", "That expedition is over.");
  if (run.battleId) throw err("battle_in_progress", "Finish the fight first.", { battle_id: run.battleId });
  if (run.pendingJson) throw err("choice_pending", "Make your choice first.", { pending: J<{ kind: string }>(run.pendingJson, { kind: "" }).kind });
  if (!reachable(run).includes(nodeId)) throw err("node_unreachable", "You can't reach that place from here.", { reachable: reachable(run) });
  const node = nodeOf(actMap(run), nodeId);
  if (node && FIGHT_KINDS.includes(node.kind)) {
    const other = await ctx.db.select({ id: arenaBattles.id }).from(arenaBattles).where(and(eq(arenaBattles.userId, run.userId), eq(arenaBattles.sessionId, run.sessionId), eq(arenaBattles.status, "active"))).get();
    if (other) throw err("battle_in_progress", "You already have a battle running for this document. Finish or forfeit it first.", { battle_id: other.id });
  }
}

/** The fight at a node: the run's hearts, relics and Focus bonus go into it. */
async function startFight(ctx: RequestContext, run: Run, node: Node) {
  const plan = await fightPlan(ctx, run, node);
  const boss = await newBoss(plan.topic, plan.difficulty, await summonable(ctx, run.userId), plan.targets && NEMESIS_SPECIES);
  const kit = await fighterOf(ctx, run);
  const flags = J<Record<string, unknown>>(run.flagsJson, {});
  const battle = await createBattle(ctx, run.userId, {
    sessionId: run.sessionId, docHash: run.docHash, topic: plan.topic, difficulty: plan.difficulty, boss, mode: "expedition", runId: run.id,
    hearts: run.hearts, maxHearts: run.maxHearts, mods: { relics: J(run.relicsJson, []), phoenix_used: !!flags.phoenix_used, focus_bonus: run.actFocusBonus, node_kind: node.kind },
    hpScale: HP_SCALE[node.kind], targets: plan.targets, focusCap: run.focusCap, kit,
  });
  await ctx.db.update(arenaRuns).set({ battleId: battle.id, kitJson: JSON.stringify(kit) }).where(eq(arenaRuns.id, run.id));
  return { battle_id: battle.id, boss: publicBoss(battle), battle: battleState(battle) };
}

/** Move to a reachable node. */
export async function travel(ctx: RequestContext, userId: number, runId: string, nodeId: string) {
  const run = await need(ctx, runId, userId);
  await checkCanTravel(ctx, run, nodeId);
  const node = nodeOf(actMap(run), nodeId)!;
  const visited = [...J<string[]>(run.visitedJson, []), nodeId];
  const moved = await ctx.db.update(arenaRuns).set({ nodeId, visitedJson: JSON.stringify(visited), updatedAt: iso() })
    .where(and(eq(arenaRuns.id, run.id), eq(arenaRuns.status, "active"), sql`${arenaRuns.battleId} IS NULL`, sql`${arenaRuns.pendingJson} IS NULL`,
      sql`COALESCE(${arenaRuns.nodeId}, '') = ${run.nodeId ?? ""}`)).returning({ id: arenaRuns.id }).all();
  if (!moved.length) throw err("node_unreachable", "You can't reach that place from here.");
  const out: Record<string, unknown> = { node };
  // a fight or a stop that couldn't be set up: back where you were (an act's boss leads nowhere, so the run would end there)
  const stepBack = async (e: unknown): Promise<never> => {
    await ctx.db.update(arenaRuns).set({ nodeId: run.nodeId, visitedJson: run.visitedJson, updatedAt: iso() })
      .where(and(eq(arenaRuns.id, run.id), eq(arenaRuns.nodeId, nodeId), sql`${arenaRuns.battleId} IS NULL`, sql`${arenaRuns.pendingJson} IS NULL`));
    throw e;
  };
  if (FIGHT_KINDS.includes(node.kind)) Object.assign(out, await startFight(ctx, run, node).catch(stepBack));
  else if (node.kind === "treasure") {
    const found = offer(run, rngFor(run, node.id, "treasure"), 1);
    await score(ctx, run.id, POINTS.treasure, 1);
    if (!found.length) { await ctx.db.update(arenaRuns).set({ gold: sql`${arenaRuns.gold} + ${TREASURE_FALLBACK_GOLD}` }).where(eq(arenaRuns.id, run.id)); out.gained = { relic: null, gold: TREASURE_FALLBACK_GOLD }; }
    else { await grantRelic(ctx, run.id, found[0]); out.gained = { relic: publicRelic(found[0]), gold: 0 }; }
  } else await pendingFor(ctx, run, node).then((p) => setPending(ctx, run.id, p)).catch(stepBack);
  return { ...out, run: await state(ctx, await need(ctx, runId, userId)) };
}

/** Give up: the run ends as abandoned (paying for its depth) and a fight in progress is lost. */
export async function abandon(ctx: RequestContext, player: Player, runId: string) {
  let run = await need(ctx, runId, player.id);
  if (run.status === "active" && run.battleId) {
    const b = await ctx.db.select({ answered: arenaBattles.answered, correct: arenaBattles.correct }).from(arenaBattles).where(and(eq(arenaBattles.id, run.battleId), eq(arenaBattles.status, "active"))).get();
    if (b) await ctx.db.update(arenaRuns).set({ answered: sql`${arenaRuns.answered} + ${b.answered}`, correct: sql`${arenaRuns.correct} + ${b.correct}` }).where(eq(arenaRuns.id, run.id));
  }
  await finish(ctx, player, run.id, "abandoned");
  if (run.battleId) {
    await endBattle(ctx, player, run.battleId, "lost");
    await ctx.db.update(arenaRuns).set({ battleId: null }).where(eq(arenaRuns.id, run.id));
  }
  run = await need(ctx, runId, player.id);
  return { ok: true, run: await state(ctx, run) };
}
