// Boss Rush and Survival (gauntlet-run.ts): opening a run and starting its fights in the arena.
import { and, eq } from "drizzle-orm";
import type { RequestContext } from "../context";
import { arenaBattles, arenaGauntlets } from "../db/schema";
import * as arena from "./arena";
import * as battle from "./battle";
import * as making from "./battle-create";
import * as ending from "./battle-end";
import { err, iso } from "./arena-rules";
import { returnInsight } from "./insight";
import { bests, bossById, findActive, finish, need, nextBoss, rushPlan, state, type GauntletKind, type Row } from "./gauntlet-run";
import { RUSH_BOSSES } from "@/lib/arena/rules";
import { powerLevel, type Match } from "./power";
import { type Player } from "./store";

/** The hub's view: your power level, whether Boss Rush is open (3 creatures hunted), your bests, a run in progress. */
export async function overview(ctx: RequestContext, userId: number, sessionId: string | null) {
  const p = await powerLevel(ctx, userId);
  const best = await bests(ctx, userId);
  const active = await findActive(ctx, userId, sessionId);
  return {
    ok: true, power: p,
    rush: { unlocked: p.hunted.length >= RUSH_BOSSES, hunted: p.hunted.length, need: RUSH_BOSSES, bosses: p.hunted.slice(0, RUSH_BOSSES).map((s) => ({ species: s, name: bossById(s) })), wins: best.rushWins, best: best.rush },
    survival: { best: best.survival },
    active: active ? state(active) : null,
  };
}

/** Start a Boss Rush or a Survival on a topic; its first fight is made at once (its questions written by .../prepare). */
export async function create(ctx: RequestContext, userId: number, o: { kind: GauntletKind; sessionId: string; docHash: string; topic: string }) {
  if (await findActive(ctx, userId, o.sessionId)) throw err("gauntlet_in_progress", "You already have a Boss Rush or Survival running on this document. Finish or give it up first.");
  if (await arena.findActive(ctx, userId, o.sessionId)) throw err("battle_in_progress", "You already have a battle running for this document. Finish or forfeit it first.");
  const p = await powerLevel(ctx, userId);
  let plan: Match[] = [];
  if (o.kind === "rush") {
    if (p.hunted.length < RUSH_BOSSES) throw err("rush_locked", `Hunt ${RUSH_BOSSES} different creatures to open Boss Rush.`, { hunted: p.hunted.length, need: RUSH_BOSSES });
    plan = rushPlan(p.power, p.hunted);
  }
  const { hearts, kit } = await making.runFighter(ctx, userId);
  const id = crypto.randomUUID().replace(/-/g, "");
  const now = iso();
  try {
    await ctx.db.insert(arenaGauntlets).values({ id, userId, sessionId: o.sessionId, docHash: o.docHash, kind: o.kind, topic: o.topic, power: p.power,
      planJson: JSON.stringify(plan), hearts, maxHearts: hearts, kitJson: JSON.stringify(kit), createdAt: now, updatedAt: now });
  } catch (e) {
    if (String((e as Error)?.message ?? e).includes("UNIQUE")) throw err("gauntlet_in_progress", "You already have a Boss Rush or Survival running on this document.");
    throw e;
  }
  return startFight(ctx, userId, await need(ctx, id, userId));
}

/** The next fight (after a win). Its hearts are the ones the last fight left you. */
export async function next(ctx: RequestContext, userId: number, id: string) {
  const g = await need(ctx, id, userId);
  if (g.status !== "active") throw err("gauntlet_finished", "That run of fights is over.");
  if (g.battleId) {
    const b = await arena.getBattle(ctx, userId, g.battleId);
    if (b.status === "active") return { gauntlet: state(g), battle_id: b.id, boss: battle.publicBoss(b), battle: battle.state(b) };
  }
  return startFight(ctx, userId, g);
}

async function startFight(ctx: RequestContext, userId: number, g: Row) {
  const pick = nextBoss(g, await making.summonable(ctx, userId));
  const boss = await making.newBoss(g.topic, pick.difficulty, null, pick.species);
  const carried = g.stage > 0, kit = await making.fighterOf(ctx, g);
  const b = await making.createBattle(ctx, userId, {
    sessionId: g.sessionId, docHash: g.docHash, topic: g.topic, difficulty: pick.difficulty, boss, mode: g.kind as GauntletKind, gauntletId: g.id,
    hearts: carried ? g.hearts : null, maxHearts: carried ? g.maxHearts : null, hpScale: pick.hp_scale, kit,
  });
  const claimed = await ctx.db.update(arenaGauntlets).set({ battleId: b.id, lastSpecies: pick.species, kitJson: JSON.stringify(kit), updatedAt: iso() })
    .where(and(eq(arenaGauntlets.id, g.id), eq(arenaGauntlets.status, "active"), eq(arenaGauntlets.stage, g.stage))).returning({ id: arenaGauntlets.id }).all();
  if (!claimed.length) {
    await ctx.db.delete(arenaBattles).where(eq(arenaBattles.id, b.id));
    if (battle.state(b).insight) await returnInsight(ctx, userId);
    throw err("gauntlet_busy", "That run of fights changed meanwhile. Try again.");
  }
  return { gauntlet: state(await need(ctx, g.id, userId)), battle_id: b.id, boss: battle.publicBoss(b), battle: battle.state(b) };
}

/** Give up: the run ends (chests already won are kept) and a fight in progress is lost. */
export async function abandon(ctx: RequestContext, player: Player, id: string) {
  const g = await need(ctx, id, player.id);
  if (g.status === "active") {
    if (g.battleId) await ending.end(ctx, player, g.battleId, "lost");       // ends the run too (a lost fight)
    const still = await need(ctx, id, player.id);
    if (still.status === "active") await finish(ctx, still, "abandoned");
  }
  return { ok: true, gauntlet: state(await need(ctx, id, player.id)) };
}

export const get = async (ctx: RequestContext, userId: number, id: string) => state(await need(ctx, id, userId));
