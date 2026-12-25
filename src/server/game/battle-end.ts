// The end of a fight, settled exactly once (compare-and-set on status): rewards, the leaderboard row, the personal best,
// champion XP, the Bestiary, the forge, and what it means for the mode it was fought in (an expedition, Boss Rush or
// Survival, the weekly invasion, a season).
import type { RequestContext } from "../context";
import { arenaBattles, arenaPersonalBests, arenaQuestions, arenaScores, championProgress, user as userTable } from "../db/schema";
import { sameAnswer } from "../study/text";
import { TAUNT_BONUS } from "@/lib/arena/rules";
import { seasonById } from "@/lib/game/seasons";
import { and, asc, eq, sql } from "drizzle-orm";
import type { BattleQuestion } from "./arena-ai";
import { BOSS_DEFEAT_DIFFICULTY, gradeFor, HEART_POINTS, iso, J, normTopic, ROUND_SIZE, scoreRank, scoreTotal, type Row } from "./arena-rules";
import { need } from "./battle";
import { NO_SCORE, type Boss } from "./boss";
import * as build from "./build";
import { DEFAULT_CHAMPION, HERO_ID } from "./content";
import * as expedition from "./expedition-run";
import * as forge from "./forge";
import * as gauntlet from "./gauntlet-run";
import { repel } from "./invasion";
import * as kits from "./kits";
import * as mastery from "./mastery";
import { award, checkAchievements, markActive, questsOnAction } from "./progression";
import * as roster from "./roster";
import * as scrollEvents from "./scroll-events";
import { seasonWon } from "./season";
import { incrementProgress, modifyAvatar, recordRewardEvent, type Player } from "./store";
import * as tome from "./tome";

async function missed(ctx: RequestContext, battleId: string) {
  const rows = await ctx.db.select().from(arenaQuestions).where(and(eq(arenaQuestions.battleId, battleId), eq(arenaQuestions.status, "answered"), eq(arenaQuestions.correct, 0))).orderBy(asc(arenaQuestions.seq)).all();
  return rows.map((r) => {
    const q = J<BattleQuestion>(r.questionJson, {} as BattleQuestion);
    const right = J<string[]>(r.optionsJson, []).find((o) => sameAnswer(o, q.correct_answer)) ?? q.correct_answer;
    return { concept: q.concept || null, question: q.question, correct_answer: right, explanation: q.explanation || null };
  });
}

/** The champion that fought earns XP (once per battle); levels 3 / 6 / 10 grant its mastery skins. */
async function championXp(ctx: RequestContext, userId: number, b: Row, won: boolean) {
  const cid = (J<Boss>(b.bossJson, {}).kit?.champion ?? DEFAULT_CHAMPION) as string;
  const xp = kits.battleXp(b.correct, won);
  const t = iso();
  // added in one statement, so two fights that end together are both counted
  const r = (await ctx.db.insert(championProgress).values({ userId, championId: cid, xp: Math.max(0, xp), battles: 1, wins: won ? 1 : 0, updatedAt: t }).onConflictDoUpdate({
    target: [championProgress.userId, championProgress.championId],
    set: { xp: sql`${championProgress.xp} + excluded.xp`, battles: sql`${championProgress.battles} + 1`, wins: sql`${championProgress.wins} + excluded.wins`, updatedAt: t },
  }).returning({ xp: championProgress.xp, level: championProgress.level }).get())!;
  const total = r.xp, level = Math.max(r.level, kits.levelFor(total));
  if (level > r.level) {
    await ctx.db.update(championProgress).set({ level: sql`max(${championProgress.level}, ${level})` }).where(and(eq(championProgress.userId, userId), eq(championProgress.championId, cid)));
  }
  const unlocked = kits.unlockedBetween(cid, r.level, level).map((u) => u.id);
  if (unlocked.length) await modifyAvatar(ctx, userId, (_e, owned) => { for (const id of unlocked) if (!owned.includes(id)) owned.push(id); });
  return { id: cid, xp_gained: xp, ...kits.championLevel(level, total), leveled_up: level > r.level, unlocked };
}

/** Your hero earned XP for a fight fought as your hero (full battle XP, +10% with the Scholar perk). */
async function heroXp(ctx: RequestContext, userId: number, b: Row, won: boolean) {
  const xp = Math.round(kits.battleXp(b.correct, won) * (await build.xpBoost(ctx, userId, false)));
  return { id: HERO_ID, xp_gained: xp, ...await build.addXp(ctx, userId, xp), unlocked: [] as string[] };
}

/** What other players may see of a battle's topic. One made of the player's own missed or studied concepts names them
 *  (arena-rules.ts conceptTopic), so the weekly board shows only what comes before them. */
const publicTopic = (b: Row) => (J<Boss>(b.bossJson, {}).target_concepts ? b.topic.split(":")[0] : b.topic);

async function recordScore(ctx: RequestContext, b: Row, grade: string, accuracy: number, seconds: number, now: string) {
  const u = await ctx.db.select({ name: userTable.username }).from(userTable).where(eq(userTable.id, b.userId)).get();
  const board = b.boardKey.slice(b.boardKey.lastIndexOf("|") + 1);          // the shared hash (./board.ts), not the study hash
  await ctx.db.insert(arenaScores).values({ battleId: b.id, boardKey: b.boardKey, userId: b.userId, username: u?.name || String(b.userId).slice(0, 8), topic: publicTopic(b),
    topicKey: normTopic(b.topic), difficulty: b.difficulty, docHash: board, grade, accuracy, timeSeconds: seconds, createdAt: now }).onConflictDoNothing();
  const best = await ctx.db.insert(arenaPersonalBests).values({ userId: b.userId, boardKey: b.boardKey, battleId: b.id, grade, accuracy, timeSeconds: seconds, updatedAt: now })
    .onConflictDoUpdate({
      target: [arenaPersonalBests.userId, arenaPersonalBests.boardKey],
      set: { battleId: b.id, grade, accuracy, timeSeconds: seconds, updatedAt: now },
      setWhere: sql`excluded.accuracy > ${arenaPersonalBests.accuracy} OR (excluded.accuracy = ${arenaPersonalBests.accuracy} AND excluded.time_seconds < ${arenaPersonalBests.timeSeconds})`,
    }).returning({ id: arenaPersonalBests.battleId }).all();
  return best.length === 1;
}

/** Finish a battle ONCE (compare-and-set): rewards, leaderboard row, personal best and champion XP. */
export async function end(ctx: RequestContext, player: Player, battleId: string, status: "won" | "lost") {
  const b = await need(ctx, battleId, player.id);
  if (b.status !== "active") return null;
  const now = iso();
  const accuracy = b.answered ? Math.round((100 * b.correct) / b.answered) : 0;
  const seconds = Math.max(1, Math.round(b.activeMs / 1000));
  const grade = gradeFor(accuracy);
  const paid: Record<string, unknown> = { arena_round_complete: null, boss_defeat: null };
  const boss: Boss = J(b.bossJson, {});
  const kit = boss.kit as kits.KitState | undefined;
  const fighter = String(kit?.champion ?? DEFAULT_CHAMPION), asHero = fighter === HERO_ID;
  const total = scoreTotal(boss, status === "won" ? b.playerHp : 0);
  const sc = boss.score ?? NO_SCORE;
  const scoreCard = {
    points: Number(sc.points ?? 0), speed: Number(sc.speed ?? 0), finisher: Number(sc.finisher ?? 0),
    hearts: status === "won" ? Math.max(0, b.playerHp) * HEART_POINTS : 0, best_combo: b.maxCombo, best_level: Number(sc.best_level ?? 1),
    specials: Number(sc.specials ?? 0), continues: Number(boss.continues ?? 0), total, rank: scoreRank(total, b.answered),
  };
  const result: Record<string, unknown> = { grade, accuracy, time_seconds: seconds, new_personal_best: false, missed: await missed(ctx, battleId), score: scoreCard };
  const claimed = await ctx.db.update(arenaBattles).set({ status, finishedAt: now, updatedAt: now, currentSeq: null, resultJson: JSON.stringify(result) })
    .where(and(eq(arenaBattles.id, battleId), eq(arenaBattles.status, "active"))).returning({ id: arenaBattles.id }).all();
  if (!claimed.length) return null;
  // the run this fight belongs to moves on first: whatever fails further down, it is never left waiting for a fight that is over
  if (b.runId) result.run = await expedition.battleEnded(ctx, player, { ...b, status }, status);             // (it pays at its own end)
  if (b.gauntletId) result.gauntlet = await gauntlet.battleEnded(ctx, player, b, status, total);
  result.champion = asHero ? await heroXp(ctx, player.id, b, status === "won") : await championXp(ctx, player.id, b, status === "won");
  const flawless = !boss.hurt;
  // the Bestiary: the record, first defeat, mastery, a newly opened tier (every mode counts, runs too)
  const fought = String(boss.species ?? "");
  const fight = await tome.recordFight(ctx, player.id, {
    // flawless (no heart lost) counts toward gold mastery on hard or nightmare only
    species: fought, won: status === "won", flawless: flawless && (b.difficulty === "hard" || b.difficulty === "nightmare"),
    nightmare: b.difficulty === "nightmare", seconds, accuracy,
  });
  result.bestiary = fight;
  // champion mastery: this fight's challenges (Ripostes, right Jabs, wins on hard...) for the champion who fought it
  const finished = await mastery.recordFight(ctx, player.id, fighter, {
    won: status === "won", correct: b.correct, difficulty: b.difficulty, flawless, seconds,
    heartsLeft: b.playerHp, stats: kit?.stats ?? {}, tiersFinished: fight?.tiers_finished.length ?? 0,
  });
  if (finished.length) result.challenges_done = finished;
  // the forge: everything worn earns XP; a Bestiary win drops materials from the creature's land
  const wornIds: string[] = boss.gear?.worn ?? [];
  result.forge = {
    ...(await forge.fightXp(ctx, player.id, wornIds, b.correct, status === "won")),
    materials: await forge.dropMaterials(ctx, player.id, fought, b.difficulty, status === "won", fight?.tiers_finished.length ?? 0),
  };
  // a finished Bestiary tier brings a champion (its ceremony plays on screen, from the roster)
  if (fight?.tiers_finished.length) {
    const joined = await roster.grantForTiers(ctx, player.id, fight.tiers_finished);
    if (joined.length) result.champions_unlocked = joined;
  }
  if (status === "won") {
    // every win counts, the ones past the day's paid few and an expedition's too
    await incrementProgress(ctx, player.id, "totalBossesDefeated");
    if (b.difficulty === "nightmare") await incrementProgress(ctx, player.id, "nightmareBossesDefeated");
    await markActive(ctx, player);                                        // (today's quests first: this may be the day's first deed)
    await questsOnAction(ctx, player, "boss_defeat");
    // the quest board: hunts, hard-fight trials, the champion's story
    await scrollEvents.scrollEvent(ctx, player.id, scrollEvents.fightEvents({ species: fought, difficulty: b.difficulty, champion: fighter }));
    const newly = await checkAchievements(ctx, player.id);
    if (newly.length) result.new_achievements = newly;
  }
  if (!b.runId) {
    const ratio = accuracy / 100;
    if (b.answered >= ROUND_SIZE) {
      paid.arena_round_complete = await award(ctx, player, "arena_round_complete", { accuracy: ratio, difficulty: b.phase === 2 ? 1.5 : 1.2, combo: Math.max(b.maxCombo, 1), sourceId: battleId });
    }
    if (status === "won") {
      paid.boss_defeat = await award(ctx, player, "boss_defeat", { accuracy: ratio, difficulty: BOSS_DEFEAT_DIFFICULTY[b.difficulty] ?? 1.2, combo: Math.max(b.maxCombo, 1), sourceId: battleId });
      result.new_personal_best = await recordScore(ctx, b, grade, accuracy, seconds, now);
      // the taunt's promise: +25% of what the win paid, once
      const won = paid.boss_defeat as { xp_gained?: number; coins_gained?: number } | null;
      // your hero's Lucky Coin perk: +10% of the win's coins
      if (asHero && kit?.perks?.includes("lucky_coin") && won?.coins_gained) {
        const extra = Math.max(1, Math.round(Number(won.coins_gained) * 0.1));
        const res = await recordRewardEvent(ctx, player.id, "lucky_coin", 0, extra, battleId, `u${player.id}:lucky:${battleId}`);
        if (res.applied) result.lucky_coin = extra;
      }
      if (boss.mods?.taunted && won) {
        const bonus = { xp: Math.round(Number(won.xp_gained ?? 0) * TAUNT_BONUS), coins: Math.round(Number(won.coins_gained ?? 0) * TAUNT_BONUS) };
        const res = await recordRewardEvent(ctx, player.id, "taunt_bonus", bonus.xp, bonus.coins, battleId, `u${player.id}:taunt:${battleId}`);
        if (res.applied && (bonus.xp || bonus.coins)) result.taunt_bonus = bonus;
      }
    }
  }
  if (status === "won" && b.mode === "invasion") result.invasion = await repel(ctx, player);              // once a week
  const season = status === "won" && b.mode === "season" ? seasonById(String(boss.season ?? "")) : null;   // once a season
  if (season) result.season = await seasonWon(ctx, player, season);
  await ctx.db.update(arenaBattles).set({ rewardsJson: JSON.stringify(paid), resultJson: JSON.stringify(result) }).where(eq(arenaBattles.id, battleId));
  return paid;
}
