// Boss Rush and Survival: fights in a row on one topic, your hearts carried from one to the next (a knock-down
// still offers CONTINUE). Each fight is an ordinary arena battle that pays as usual; this keeps the run of them.
//   Boss Rush  the three strongest creatures you have hunted, weakest first, each a little stronger than your power
//              level; beat all three for the big chest.
//   Survival   bosses without end, each matched to your power level and a step stronger than the last; a chest every
//              5 bosses. It ends when a fight is lost.
// Every boss is matched to the power level the run started with (power.ts). (Its fights are started by gauntlet.ts; this
// file knows nothing about the arena, which calls it when a fight ends.)
import { and, desc, eq, sql } from "drizzle-orm";
import type { RequestContext } from "../context";
import { arenaBattles, arenaGauntlets } from "../db/schema";
import { HttpError } from "../http";
import { iso, J, fighterName } from "./arena-rules";
import { CREATURES } from "./bestiary";
import { openGauntletChest, type GauntletChest } from "./chest";
import { matchBoss, type Match } from "./power";
import { type Player } from "./store";
import { CHEST_EVERY, RUSH_BOSSES, SURVIVAL_START, SURVIVAL_STEP, type BattleMode } from "@/lib/arena/rules";

export type GauntletKind = Extract<BattleMode, "rush" | "survival">;
/** Boss Rush: each boss's power, x your power level. */
const RUSH_STEPS = [0.9, 1.05, 1.2];
export const bossById = (species: string) => CREATURES[species]?.name ?? species;

export type Row = typeof arenaGauntlets.$inferSelect;

export async function need(ctx: RequestContext, id: string, userId: number): Promise<Row> {
  const g = await ctx.db.select().from(arenaGauntlets).where(and(eq(arenaGauntlets.id, String(id)), eq(arenaGauntlets.userId, userId))).get();
  if (!g) throw new HttpError(404, "gauntlet_not_found", "We couldn't find that run of fights.");
  return g;
}

export async function findActive(ctx: RequestContext, userId: number, sessionId?: string | null) {
  return (await ctx.db.select().from(arenaGauntlets).where(and(eq(arenaGauntlets.userId, userId), eq(arenaGauntlets.status, "active"),
    ...(sessionId ? [eq(arenaGauntlets.sessionId, sessionId)] : []))).orderBy(desc(arenaGauntlets.createdAt)).get()) ?? null;
}

/** A player's best Boss Rush and Survival, and the rushes they won. */
export async function bests(ctx: RequestContext, userId: number) {
  const best = async (kind: GauntletKind) => (await ctx.db.select({ stage: arenaGauntlets.stage, score: arenaGauntlets.score }).from(arenaGauntlets)
    .where(and(eq(arenaGauntlets.userId, userId), eq(arenaGauntlets.kind, kind), sql`${arenaGauntlets.status} != 'active'`))
    .orderBy(desc(arenaGauntlets.stage), desc(arenaGauntlets.score)).get()) ?? null;
  const wins = ctx.db.select({ n: sql<number>`count(*)` }).from(arenaGauntlets)
    .where(and(eq(arenaGauntlets.userId, userId), eq(arenaGauntlets.kind, "rush"), eq(arenaGauntlets.status, "won"))).get();
  const [rush, survival, rushWins] = await Promise.all([best("rush"), best("survival"), wins]);
  return { rush, survival, rushWins: rushWins?.n ?? 0 };
}

/** Survival's next boss: matched to its power, never the same creature twice in a row. */
export function survivalTarget(power: number, stage: number) { return Math.round(power * (SURVIVAL_START + SURVIVAL_STEP * stage)); }

export function nextBoss(g: Row, open: Set<string>): Match {
  if (g.kind === "rush") return J<Match[]>(g.planJson, [])[g.stage];
  const pool = [...open].filter((s) => s !== g.lastSpecies);
  return matchBoss(survivalTarget(g.power, g.stage), pool.length ? pool : [...open]);
}

/** Boss Rush's plan: your three strongest hunted creatures, weakest first, each matched to a step of your power. */
export function rushPlan(power: number, hunted: string[]): Match[] {
  const three = hunted.slice(0, RUSH_BOSSES).reverse();
  return three.map((species, i) => matchBoss(Math.round(power * RUSH_STEPS[i]), [species]));
}

export function state(g: Row) {
  const plan = J<Match[]>(g.planJson, []);
  const out: Record<string, unknown> = {
    gauntlet_id: g.id, kind: g.kind, status: g.status, topic: g.topic, session_id: g.sessionId, power: g.power, stage: g.stage,
    hearts: g.hearts, max_hearts: g.maxHearts, battle_id: g.battleId, score: g.score, chests: J<GauntletChest[]>(g.chestsJson, []),
    answered: g.answered, correct: g.correct, champion: fighterName(g),
  };
  if (g.kind === "rush") {
    out.bosses_total = RUSH_BOSSES;
    out.plan = plan.map((m, i) => ({ species: m.species, name: bossById(m.species), difficulty: m.difficulty, power: m.power, beaten: i < g.stage }));
  } else {
    out.next_power = survivalTarget(g.power, g.stage);
    out.next_chest_at = (Math.floor(g.stage / CHEST_EVERY) + 1) * CHEST_EVERY;
  }
  if (g.status !== "active") out.result = J(g.resultJson, {});
  return out;
}

/** End the run ONCE (compare-and-set): its result. */
export async function finish(ctx: RequestContext, g: Row, status: "won" | "lost" | "abandoned") {
  const now = iso();
  const fresh = (await ctx.db.select().from(arenaGauntlets).where(eq(arenaGauntlets.id, g.id)).get())!;
  const result = { status, stage: fresh.stage, score: fresh.score, power: fresh.power, chests: J<GauntletChest[]>(fresh.chestsJson, []).length,
    accuracy: fresh.answered ? Math.round((100 * fresh.correct) / fresh.answered) : 0 };
  const done = await ctx.db.update(arenaGauntlets).set({ status, battleId: null, resultJson: JSON.stringify(result), finishedAt: now, updatedAt: now })
    .where(and(eq(arenaGauntlets.id, g.id), eq(arenaGauntlets.status, "active"))).returning({ id: arenaGauntlets.id }).all();
  return done.length ? result : null;
}

/**
 * A fight of the run just ended (once per battle; the arena calls this): hearts and score carried, a chest when one is
 * due, and the run's end (Boss Rush beaten, or a fight lost). What it says goes on the battle's result.
 */
export async function battleEnded(ctx: RequestContext, player: Player, b: typeof arenaBattles.$inferSelect, status: string, points: number) {
  const g = await ctx.db.select().from(arenaGauntlets).where(eq(arenaGauntlets.id, b.gauntletId!)).get();
  if (!g || g.status !== "active" || g.battleId !== b.id) return null;
  const won = status === "won";
  const stage = g.stage + (won ? 1 : 0);
  await ctx.db.update(arenaGauntlets).set({
    stage, hearts: won ? Math.max(1, b.playerHp) : 0, maxHearts: b.playerMaxHp, battleId: won ? null : g.battleId,
    score: sql`${arenaGauntlets.score} + ${points}`, answered: sql`${arenaGauntlets.answered} + ${b.answered}`, correct: sql`${arenaGauntlets.correct} + ${b.correct}`,
    updatedAt: iso(),
  }).where(eq(arenaGauntlets.id, g.id));
  const out: Record<string, unknown> = { gauntlet_id: g.id, kind: g.kind, stage, over: false, status: "active", chest: null };
  let chest: GauntletChest | null = null;
  const rushDone = g.kind === "rush" && won && stage >= RUSH_BOSSES;
  if (rushDone) chest = await openGauntletChest(ctx, player, "big", `${g.id}:big`);
  else if (g.kind === "survival" && won && stage % CHEST_EVERY === 0) chest = await openGauntletChest(ctx, player, "chest", `${g.id}:${stage}`);
  if (chest) {
    const chests = [...J<GauntletChest[]>(g.chestsJson, []), { ...chest, at: stage }];
    await ctx.db.update(arenaGauntlets).set({ chestsJson: JSON.stringify(chests) }).where(eq(arenaGauntlets.id, g.id));
    out.chest = { ...chest, at: stage };
  }
  if (rushDone || !won) {
    const result = await finish(ctx, g, rushDone ? "won" : "lost");
    Object.assign(out, { over: true, status: rushDone ? "won" : "lost", result });
  } else {
    const after = (await ctx.db.select().from(arenaGauntlets).where(eq(arenaGauntlets.id, g.id)).get())!;
    out.next = g.kind === "rush" ? { ...J<Match[]>(after.planJson, [])[stage], name: bossById(J<Match[]>(after.planJson, [])[stage].species) } : { power: survivalTarget(after.power, stage) };
    if (g.kind === "survival") out.next_chest_at = (Math.floor(stage / CHEST_EVERY) + 1) * CHEST_EVERY;
  }
  return out;
}

