// Arena boss fights, decided by the server: the player's turns. (Making a fight: battle-create.ts; its questions:
// battle-questions.ts; its end: battle-end.ts.)
//   nextQuestion  the next question for the player's MOVE (strike / jab / heavy / guard picks its tier, time and
//                 damage; Heavy's Focus is paid here), options shuffled, a server deadline. Asking again returns the
//                 same question and the time left
//   answer        graded here; resolves the turn both ways (the player's hit, the boss's intent, Focus, relics,
//                 the creature's mechanic, the champion's kit, mastery) and rolls the next intent. First answer final
import type { Caller } from "../ai/run";
import type { RequestContext } from "../context";
import { arenaBattles, arenaQuestions, user as userTable } from "../db/schema";
import { HttpError } from "../http";
import { record as recordMastery } from "../study/mastery";
import { sameAnswer } from "../study/text";
import { CONTINUE_GRACE_MS, DEADLINE_GRACE_MS, TAUNT_BONUS, TAUNT_METER, TIMEWARP_SECONDS } from "@/lib/arena/rules";
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { questionTier, type BattleQuestion } from "./arena-ai";
import { MAX_PAUSES, COMBO_DAMAGE_STEP, COMBO_METER_STEP, COMBO_SPECIAL_MULT, comboLevel, CONTINUE_SECONDS, continueCoins, DEFAULT_MOVE, err, FINALE_PCT, FINALE_RECOVER_PCT, FINISHER_POINTS, finisherFor, INTERRUPTING, isComboSpecial, iso, issueSeconds, isWeakness, J, lockedMoves, MAX_ANSWERS, MAX_BATCHES_PER_PHASE, MAX_CONTINUES, mechanicHud, moveCost, MOVES, nextIntentFor, paceOf, PHOENIX_HEARTS, POINTS, questionLimit, relicsOf, scoreTotal, shuffle, spellCost, titleCase, VAMPIRIC_COMBO, type Row, type QRow } from "./arena-rules";
import { changeBoss, unchanged, need, publicQuestion, qrow, row, state } from "./battle";
import { end } from "./battle-end";
import { attempts, fillOnce, pickQuestion, poolAnswers, poolConcepts, poolSize, prefetch, retryable } from "./battle-questions";
import { NO_SCORE, bossTaunt, makeIntent, playerHit, type Boss, type Intent } from "./boss";
import * as effects from "./effects";
import * as kits from "./kits";
import { DAMAGING_KINDS, forBoss, illusionOption, key as mkey, Turn } from "./mechanics";
import { checkAchievements, consumePotion, heldPotions } from "./progression";
import * as scrollEvents from "./scroll-events";
import { addInventory, recordRewardEvent, type Player } from "./store";
import { ARENA_POTIONS } from "@/lib/game/buffs";
import * as tome from "./tome";

// ── reading a battle (its clock runs meanwhile: a question past its deadline, or a countdown that ran out, is settled first) ──
export async function findActive(ctx: RequestContext, userId: number, sessionId?: string | null) {
  const b = await ctx.db.select().from(arenaBattles).where(and(eq(arenaBattles.userId, userId), eq(arenaBattles.status, "active"),
    ...(sessionId ? [eq(arenaBattles.sessionId, sessionId)] : []))).orderBy(desc(arenaBattles.createdAt)).get();
  if (!b) return null;
  await settleTimeout(ctx, b.id, userId);
  return (await row(ctx, b.id, userId)) ?? null;
}

export async function getBattle(ctx: RequestContext, userId: number, id: string) {
  await need(ctx, id, userId);
  await settleTimeout(ctx, id, userId);
  return need(ctx, id, userId);
}

// ── asking ──────────────────────────────────────────────────────────────────────────────────────────────────────
/**
 * Take `n` wrong options off a question (a hint, a 50/50, Insight): a Kitsune's illusion goes first, and two options
 * always stay. The options now gone, or null when there was nothing to take. (Two at once: each on what the other left.)
 */
async function narrow(ctx: RequestContext, battleId: string, seq: number, n: number, boss: Boss): Promise<string[] | null> {
  for (;;) {
    const q = (await qrow(ctx, battleId, seq))!;
    if (q.status !== "issued") return null;
    const correct = J<BattleQuestion>(q.questionJson, {} as BattleQuestion).correct_answer;
    const gone: string[] = J(q.removedJson, []), left = J<string[]>(q.optionsJson, []).filter((o) => !gone.includes(o));
    const ill = boss.mech?.illusion ?? {}, fake = ill.seq === seq ? ill.option : null;
    const wrong = shuffle(left.filter((o) => !sameAnswer(o, correct))).sort((a, b) => Number(b === fake) - Number(a === fake));
    const take = wrong.slice(0, Math.max(0, Math.min(n, left.length - 2)));
    if (!take.length) return null;
    const now = [...gone, ...take];
    const done = await ctx.db.update(arenaQuestions).set({ removedJson: JSON.stringify(now) })
      .where(and(eq(arenaQuestions.battleId, battleId), eq(arenaQuestions.seq, seq), eq(arenaQuestions.status, "issued"), q.removedJson === null ? isNull(arenaQuestions.removedJson) : eq(arenaQuestions.removedJson, q.removedJson)))
      .returning({ seq: arenaQuestions.seq }).all();
    if (done.length) return now;
  }
}

/** Two options are left: nothing more can go. */
const narrowed = (q: QRow) => J<string[]>(q.optionsJson, []).length - J<string[]>(q.removedJson, []).length <= 2;
/** A 50/50 or Insight was used on this question (or hints did as much). */
const halved = (q: QRow) => narrowed(q) || J<string[]>(q.removedJson, []).length >= 2;

/** The spells an ultimate casts, for nothing: Arcane Library both, Clarity only Insight. */
async function freeSpells(ctx: RequestContext, battleId: string, seq: number, boss: Boss, intent: Intent | null) {
  const q = (await qrow(ctx, battleId, seq))!;
  if (!halved(q) && !forBoss(boss)?.blocksInsight(intent)) await narrow(ctx, battleId, seq, 2, boss);
  if (!q.timewarped && kits.castsTimewarp(boss.kit)) await ctx.db.update(arenaQuestions).set({ deadlineAt: iso(new Date(Date.parse(q.deadlineAt!) + TIMEWARP_SECONDS * 1000)), timewarped: 1 }).where(and(eq(arenaQuestions.battleId, battleId), eq(arenaQuestions.seq, seq)));
}

/** Hand out the next queued question for this move (or the one already out, as it is). */
async function issueNext(ctx: RequestContext, battleId: string, userId: number, move: string, tries = 0): Promise<QRow | null> {
  const b = await need(ctx, battleId, userId);
  if (b.status !== "active") return null;
  if (b.currentSeq !== null) return (await qrow(ctx, battleId, b.currentSeq)) ?? null;
  const boss: Boss = J(b.bossJson, {});
  const mech = forBoss(boss);
  const intent: Intent | null = J(b.intentJson, null);
  if (boss.down) throw err("knocked_down", "You're down: continue or give up first.");
  if (lockedMoves(boss).includes(move) && !boss.finale?.armed) throw err("move_locked", `The ${boss.name || "boss"} has your ${titleCase(move)} pinned.`, { move });
  const cost = boss.finale?.armed ? 0 : moveCost(move, boss);
  if (b.focus < cost) throw err("not_enough_focus", `${titleCase(move)} needs ${cost} Focus.`, { focus: b.focus, cost });
  const tier = (mech?.forcedTier(intent) ?? null) || MOVES[move].tier;
  const riddle = !!(mech && mech.prefersRiddle(intent));
  // the phase's own questions first; when they run out, the other phase's (better than stopping to wait for the model)
  const q = await pickQuestion(ctx, battleId, b.phase, tier, b.difficulty, riddle) ?? await pickQuestion(ctx, battleId, b.phase === 1 ? 2 : 1, tier, b.difficulty, riddle);
  if (!q) return null;
  const options = shuffle([...J<BattleQuestion>(q.questionJson, {} as BattleQuestion).options]);
  let bossChanged = false;
  if (mech && mech.wantsIllusion(intent)) {
    const fake = illusionOption(options, await poolAnswers(ctx, battleId, q.seq));
    if (fake) { options.splice(Math.floor(Math.random() * (options.length + 1)), 0, fake); (boss.mech ??= {}).illusion = { seq: q.seq, option: fake }; bossChanged = true; }
  }
  const now = new Date();
  const finale = !!boss.finale?.armed;
  if (finale) { boss.finale.seq = q.seq; bossChanged = true; }
  const seconds = issueSeconds(boss, move, b.answered === 0);
  const took = await ctx.db.update(arenaQuestions).set({ status: "issued", optionsJson: JSON.stringify(options), issuedAt: iso(now), deadlineAt: iso(new Date(now.getTime() + seconds * 1000)), move })
    .where(and(eq(arenaQuestions.battleId, battleId), eq(arenaQuestions.seq, q.seq), eq(arenaQuestions.status, "queued"))).returning({ s: arenaQuestions.seq }).all();
  if (!took.length) return tries < 4 ? issueNext(ctx, battleId, userId, move, tries + 1) : null;
  const libraryPending = !!boss.kit?.library_pending;
  if (libraryPending) { delete boss.kit.library_pending; bossChanged = true; }
  const claimed = await ctx.db.update(arenaBattles).set({ currentSeq: q.seq, focus: sql`${arenaBattles.focus} - ${cost}`, updatedAt: iso(now), ...(bossChanged ? { bossJson: JSON.stringify(boss) } : {}) })
    .where(and(unchanged(b), sql`${arenaBattles.currentSeq} IS NULL`)).returning({ id: arenaBattles.id }).all();
  if (!claimed.length) {                                     // another tab issued one first, or the battle changed: put this one back
    await ctx.db.update(arenaQuestions).set({ status: "queued", optionsJson: null, issuedAt: null, deadlineAt: null, move: null }).where(and(eq(arenaQuestions.battleId, battleId), eq(arenaQuestions.seq, q.seq)));
    if (tries >= 4) throw err("battle_busy", "The fight changed meanwhile. Try again.");
    return issueNext(ctx, battleId, userId, move, tries + 1);
  }
  if (libraryPending) await freeSpells(ctx, battleId, q.seq, boss, intent);
  return (await qrow(ctx, battleId, q.seq)) ?? null;
}

/** {battle, question (null once the battle is over), previous (a timeout settled on the way)}. */
export async function nextQuestion(ctx: RequestContext, caller: Caller, player: Player, battleId: string, rawMove?: string | null) {
  const move = rawMove || DEFAULT_MOVE;
  if (!(move in MOVES)) throw new HttpError(400, "invalid_move", `Move must be one of: ${Object.keys(MOVES).join(", ")}.`);
  await need(ctx, battleId, player.id);
  const previous = await settleTimeout(ctx, battleId, player.id, player);
  let failures = 0;
  for (let i = 0; i <= MAX_BATCHES_PER_PHASE; i++) {
    let b = await need(ctx, battleId, player.id);
    if (b.status !== "active") return { battle: state(b), question: null, previous };
    const q = await issueNext(ctx, battleId, player.id, move);
    if (q) {
      b = await need(ctx, battleId, player.id);
      prefetch(ctx, caller, battleId, player.id);
      return { battle: state(b), question: publicQuestion(q, b), previous };
    }
    const failed = await fillOnce(ctx, caller, battleId, player.id, b.phase, attempts(b, b.phase) >= MAX_BATCHES_PER_PHASE);
    if (await poolSize(ctx, battleId, b.phase) > 0) continue;
    if (failed instanceof HttpError && failed.code !== "generation_failed") throw failed;
    if (failed || ++failures >= 2) throw retryable();
  }
  throw retryable();
}

// ── answering ────────────────────────────────────────────────────────────────────────────────────────────────
async function playerFor(ctx: RequestContext, userId: number): Promise<Player> {
  const u = await ctx.db.select({ tz: userTable.timezone }).from(userTable).where(eq(userTable.id, userId)).get();
  return { id: userId, tz: u?.tz ?? null };
}

/** An issued question past its deadline (+ grace) is a wrong answer. Every read of a battle comes through here. */
async function settleTimeout(ctx: RequestContext, battleId: string, userId: number, player?: Player) {
  const b = await row(ctx, battleId, userId);
  if (!b || b.status !== "active") return null;
  // knocked down and the CONTINUE countdown ran out (with a little grace): the fight is lost
  const down = J<Boss>(b.bossJson, {}).down;
  if (down && Date.now() > Date.parse(down.deadline) + CONTINUE_GRACE_MS) { await end(ctx, player ?? await playerFor(ctx, userId), battleId, "lost"); return null; }
  if (b.currentSeq === null) return null;
  const q = await qrow(ctx, battleId, b.currentSeq);
  if (!q || q.status !== "issued" || Date.now() <= Date.parse(q.deadlineAt!) + DEADLINE_GRACE_MS) return null;
  return resolve(ctx, player ?? await playerFor(ctx, userId), b, q, null, true);
}

/** The battle for a player's action: its clock settled first, and still going. */
async function live(ctx: RequestContext, player: Player, battleId: string): Promise<Row> {
  await need(ctx, battleId, player.id);
  await settleTimeout(ctx, battleId, player.id, player);
  const b = await need(ctx, battleId, player.id);
  if (b.status !== "active") throw err("battle_finished", "That battle is over.");
  return b;
}

export async function answer(ctx: RequestContext, player: Player, battleId: string, questionId: unknown, given: unknown) {
  const b = await need(ctx, battleId, player.id);
  const q = Number.isInteger(questionId) ? await qrow(ctx, battleId, questionId as number) : undefined;
  if (!q) throw new HttpError(404, "question_not_found", "That question isn't part of this battle.");
  if (q.status === "answered") return { ...J(q.outcomeJson, {}), ok: true, replayed: true, battle: state(b), rewards: null };
  if (b.status !== "active") throw err("battle_finished", "That battle is over.");
  if (q.status !== "issued" || b.currentSeq !== q.seq) throw err("question_not_current", "Ask for the next question before answering it.");
  if (J<Boss>(b.bossJson, {}).paused) throw err("battle_paused", "The fight is paused: resume it first.");
  const late = Date.now() > Date.parse(q.deadlineAt!) + DEADLINE_GRACE_MS;
  let picked: string | null = null;
  if (!late) {
    const removed: string[] = J(q.removedJson, []);
    picked = J<string[]>(q.optionsJson, []).filter((o) => !removed.includes(o)).find((o) => sameAnswer(o, given)) ?? null;
    if (picked === null) throw new HttpError(400, "invalid_answer", "Pick one of the answer options.");
  }
  const outcome = await resolve(ctx, player, b, q, picked, late);
  const after = await need(ctx, battleId, player.id);
  if (!outcome) {                                               // another tab answered it first
    const done = (await qrow(ctx, battleId, q.seq))!;
    return { ...J(done.outcomeJson, {}), ok: true, replayed: true, battle: state(after), rewards: null };
  }
  return { ...outcome, ok: true, replayed: false, battle: state(after), rewards: J(after.rewardsJson, null) };
}

/** Grade one issued question and resolve the turn both ways. Null when another request resolved it first. */
async function resolve(ctx: RequestContext, player: Player, b: Row, q: QRow, picked: string | null, timedOut: boolean) {
  for (let i = 0, now = b; i < 5; i++, now = await need(ctx, b.id, b.userId)) {
    if (now.status !== "active" || now.currentSeq !== q.seq) return null;
    const outcome = await takeTurn(ctx, player, now, q, picked, timedOut);
    if (outcome) return outcome;                               // else a potion, a taunt or the boss's lines landed meanwhile: from the new state
  }
  throw err("battle_busy", "The fight changed meanwhile. Try again.");
}

/** One turn, worked out from the battle as read in `b` and saved only if it is still so (null: it isn't). */
async function takeTurn(ctx: RequestContext, player: Player, b: Row, q: QRow, picked: string | null, timedOut: boolean) {
  const battleId = b.id;
  const question = J<BattleQuestion>(q.questionJson, {} as BattleQuestion);
  const boss: Boss = J(b.bossJson, {});
  const mods = (boss.mods ??= {});
  const relics = relicsOf(boss);
  const move = q.move || DEFAULT_MOVE;
  const intent: Intent = J(b.intentJson, null) ?? makeIntent("attack", boss, b.difficulty);
  const correct = picked !== null && !timedOut && sameAnswer(picked, question.correct_answer);
  const options: string[] = J(q.optionsJson, []);
  const correctOption = options.find((o) => sameAnswer(o, question.correct_answer)) ?? question.correct_answer;
  let combo = b.combo, phaseChanged = false, focus = b.focus, shield = b.shield;
  const focusCap = b.focusCap;
  let dealt = 0, taken = 0, absorbed = 0, healed = 0, drained = 0, lifesteal = 0, hitType: string | null = null;
  let gearBonus = 0, petStrike = 0, focusGained = 0, blocked = false, interrupted = false, aegis = false, revived = false, dodged = false;
  const weak = isWeakness(boss, question);
  const mech = forBoss(boss);
  const mstate = mech ? (boss.mech ??= {}) : {};
  const illusion = mstate.illusion ?? {};
  const limit = Math.max(1, questionLimit(boss, q));
  const turn = new Turn({
    difficulty: b.difficulty, boss, state: mstate, intent, move, correct, timedOut, turn: b.answered + 1, combo: correct ? b.combo + 1 : 0,
    // (how much of the usual clock was spent: a relaxed clock gives more time, never more speed bonus)
    conceptKey: mkey(question.concept), spentRatio: Math.min(1, Math.max(0, (Date.now() - Date.parse(q.issuedAt!)) / 1000 / (limit / paceOf(boss)))),
    illusionPicked: picked !== null && illusion.seq === q.seq && picked === illusion.option, poolConcepts: mech ? await poolConcepts(ctx, battleId) : [],
  });
  if (mech) mech.prepare(turn);
  const kstate: kits.KitState = boss.kit ?? kits.initKit(null);
  boss.kit = kstate;
  const kt = new kits.KitTurn(kstate.champion, b.difficulty, kstate, move, correct, turn.combo, DAMAGING_KINDS.includes(intent.kind) && !turn.skip, Math.random, q.seq);
  kt.hp = b.playerHp; kt.bossRatio = boss.max_hp ? boss.current_hp / boss.max_hp : 1;
  kits.prepare(kt);
  let riposte = 0;
  const rage = () => {
    if (boss.current_hp < boss.max_hp * (boss.rage_threshold ?? 0.4) && (boss.phase ?? 1) === 1) { boss.phase = 2; boss.rage = true; phaseChanged = true; }
  };
  // The creature's bane (tome.ts): these moves, answered right in a row, stagger it: x1.5 and it loses its turn.
  const baneHit = tome.trackBane(boss, move, correct);
  const finaleTurn = !!boss.finale?.armed && boss.finale.seq === q.seq;
  let comboSpecial = false, finisher = false, recovered = 0, points = 0;
  const score = (boss.score ??= { ...NO_SCORE });
  if (correct) {
    combo += 1 + kt.comboBonus;
    const hit = playerHit(boss, combo, kt.comboExtra);
    dealt = hit.damage; hitType = hit.hit_type;
    if (weak) dealt *= relics.has("scholar_lens") ? 3 : 2;
    const moveMult = move === "jab" && kt.jabMult ? kt.jabMult : move === "heavy" && kt.heavyMult ? kt.heavyMult
      : move === "strike" && kt.strikeMult ? kt.strikeMult : MOVES[move].mult;
    dealt = Math.trunc(dealt * moveMult * turn.mult * kt.mult * effects.weakenMult(boss));
    // the combo: each level past x1 a little harder; at x5, a combo special every third right answer
    dealt = Math.trunc(dealt * (1 + COMBO_DAMAGE_STEP * (comboLevel(combo) - 1)));
    if (isComboSpecial(combo)) { comboSpecial = true; dealt = Math.trunc(dealt * COMBO_SPECIAL_MULT); }
    if (baneHit) dealt = Math.trunc(dealt * tome.BANE_MULT);
    if (boss.mount === "dragon" && move === "heavy") dealt = Math.trunc(dealt * 1.05);
    if (dealt > 0) {
      const gear = boss.gear ?? {};
      const weaponBonus = Math.round(dealt * Number(gear.damage_pct ?? 0));
      petStrike = combo >= 3 ? Number(gear.strike ?? 0) : 0;
      gearBonus = weaponBonus + petStrike;
      dealt += gearBonus;
    }
    if (shield && dealt && !weak && !kt.ignoreShield) { absorbed = Math.min(shield, dealt); shield -= absorbed; dealt -= absorbed; }
    // the final move lands: it ends the fight, whatever was left (the shield too)
    if (finaleTurn) { finisher = true; shield = 0; absorbed = 0; dealt = Math.max(dealt, boss.current_hp); }
    boss.current_hp = Math.max(0, boss.current_hp - dealt);
    // the score: the tier's points, up to half again for speed, times the combo's level
    const tierPts = POINTS[questionTier(question.difficulty, b.difficulty)] ?? POINTS.medium;
    const quick = Math.round(tierPts * 0.5 * (1 - turn.spentRatio));
    points = Math.round((tierPts + quick) * comboLevel(combo));
    score.points += points; score.speed += quick;
    score.best_level = Math.max(score.best_level, comboLevel(combo));
    if (comboSpecial) score.specials += 1;
    if (finisher) score.finisher = FINISHER_POINTS;
    rage();
    const gain = 1 + (move === "guard" ? 1 : 0) + (move === "jab" ? (relics.has("quill") ? 2 : 1) : 0);
    focusGained = Math.min(focusCap, focus + gain) - focus;
    focus += focusGained;
    if ((relics.has("vampiric_tome") && combo % VAMPIRIC_COMBO === 0) || kits.vampiric(kstate, combo)) lifesteal = 1;
  } else {
    combo = 0;
    if (finaleTurn) {
      recovered = Math.max(1, Math.ceil(boss.max_hp * FINALE_RECOVER_PCT));
      boss.current_hp = Math.min(boss.max_hp, boss.current_hp + recovered);
    }
  }
  // the final move is armed once (each time) the boss drops low; spent either way once it is tried
  if (finaleTurn) boss.finale = { armed: false, tried: Number(boss.finale?.tried ?? 0) + 1 };
  else if (boss.current_hp > 0 && boss.current_hp <= boss.max_hp * FINALE_PCT && !boss.finale?.armed && !(correct && recovered)) boss.finale = { ...(boss.finale ?? {}), armed: true };
  let attackName: string | null = null;
  let taunt: string;
  if (boss.current_hp > 0) {
    const kind = intent.kind;
    if (turn.skip || baneHit) { /* takes aim / stunned / staggered by its bane */ }
    else if (DAMAGING_KINDS.includes(kind)) {
      const value = Number(intent.value ?? 0) + turn.bossBonus;
      attackName = intent.name;
      if (turn.dodge) { taken = 0; dodged = true; }
      else if (kt.block || (correct && move === "guard" && !kt.guardHalves)) { taken = 0; blocked = true; }
      else if (correct && move === "guard" && kt.guardHalves) taken = Math.floor(value / 2);   // Brak's Reckless
      else {
        taken = !correct || turn.noHalve ? value : Math.floor(value / kt.divisor);
        if (kt.halveAfter) taken = Math.floor(taken / 2);
        if (kt.steady) taken = Math.floor(taken * 0.75);                        // your hero's Steady
        if (kt.forgive && taken > 0) taken = 0;                                  // your hero's Thick Skin
      }
      if (taken > 0 && kt.dodge) { taken = 0; dodged = true; } else { kt.dodge = false; kt.vanished = false; }
      if (taken > 0 && boss.mount === "beast" && Math.random() < 0.05) { taken = 0; dodged = true; }
      if (taken > 0 && Math.random() < Number(boss.gear?.guard_pct ?? 0)) taken -= 1;            // forged outfit and head piece
      if (kt.riposte && blocked && correct && move === "guard") {
        riposte = Math.trunc(playerHit(boss, combo).damage * kt.riposte);
        const soak = weak ? 0 : Math.min(shield, riposte);
        shield -= soak; riposte -= soak; dealt += riposte;
        boss.current_hp = Math.max(0, boss.current_hp - riposte);
        rage();
      }
    } else if (kind === "shield") shield += Number(intent.value ?? 0);
    else if (kind === "drain" && !correct) { drained = focus; focus = 0; }
    else if (kind === "heal") {
      if (correct && INTERRUPTING.includes(move)) interrupted = true;
      else {
        const amount = Number(intent.amount ?? Math.round((boss.max_hp * Number(intent.value ?? 0)) / 100));
        healed = Math.max(0, Math.min(amount, boss.max_hp - boss.current_hp));
        boss.current_hp += healed;
      }
    }
    if (!correct && taken + kt.selfDamage > 0 && relics.has("aegis") && !mods.aegis_used) { taken = 0; kt.selfDamage = 0; aegis = true; mods.aegis_used = true; }
    taunt = correct ? bossTaunt(boss, phaseChanged ? "phase_change" : "hit") : bossTaunt(boss, "miss");
  } else taunt = bossTaunt(boss, "defeat");
  let mechHeal = 0, mechDamage = 0;
  if (mech) {
    turn.dealt = dealt;
    mech.settle(turn);
    if (boss.current_hp > 0) {
      mechHeal = Math.max(0, Math.min(turn.bossHeal, boss.max_hp - boss.current_hp));
      boss.current_hp += mechHeal;
      shield += turn.shield;
      if (turn.newWeakness) boss.weakness = turn.newWeakness;
      mechDamage = turn.playerDot;
    }
    focus = Math.max(0, Math.min(focusCap, focus + turn.focusDelta));
    delete mstate.illusion;
  }
  if (!(boss.current_hp > 0 && DAMAGING_KINDS.includes(intent.kind))) { kt.dodge = false; kt.vanished = false; }
  kits.settle(kt);
  focus = Math.max(0, Math.min(focusCap, focus + kt.focusDelta + kt.refund));
  let meterGained = kits.charge(kstate, correct, combo);
  if (correct && comboLevel(combo) > 1) {
    const extra = Math.min(kits.METER_MAX - (kstate.meter || 0), Math.round(meterGained * COMBO_METER_STEP * (comboLevel(combo) - 1)));
    kstate.meter = (kstate.meter || 0) + extra; meterGained += extra;
  }
  // the effects on the champion tick (burns, poisons...) and count down; then the blow's own effect lands - only on a
  // miss that wasn't dodged or absorbed, and only while the boss still stands
  // (they end with the boss: a burn never takes a heart from a fight that is won)
  const ticked = boss.current_hp > 0 ? effects.tick(boss) : { damage: 0, ticked: [], expired: [] };
  const carried = effects.effectById((intent as Intent & { effect?: { id: string } }).effect?.id);
  let landed: { id: string; name: string; kind: string; text: string } | null = null, sapped = 0;
  if (carried && !correct && !dodged && !aegis && !turn.skip && !baneHit && boss.current_hp > 0) {
    sapped = effects.land(boss, carried);
    landed = { id: carried.id, name: carried.name, kind: carried.kind, text: carried.text };
  }
  let playerHp = Math.max(0, Math.min(b.playerMaxHp, b.playerHp + lifesteal + (mech ? turn.hearts : 0)) - taken - mechDamage - kt.selfDamage - ticked.damage);
  // what this turn did, for mastery challenges (counted at the end of the fight)
  if (riposte > 0) kits.bumpStat(kstate, "riposte");
  if (correct && move === "jab") kits.bumpStat(kstate, "right_jab");
  if (move === "heavy") kits.bumpStat(kstate, "heavy");
  if (kt.halveAfter && taken > 0) kits.bumpStat(kstate, "wall_blow");
  if (correct && combo === 8) kits.bumpStat(kstate, "combo8");
  if (correct && kt.events.some((e) => e.type === "ultimate_hit") && kstate.champion === "brak" && combo >= 6) kits.bumpStat(kstate, "rush6");
  if (dodged && !kt.vanished && kstate.champion === "vex") kits.bumpStat(kstate, "slip");
  if (blocked && correct) kits.bumpStat(kstate, "right_block");
  if (boss.current_hp <= 0 && kt.events.some((e) => e.type === "ultimate_hit")) kits.bumpStat(kstate, "ult_ko");
  if (playerHp <= 0 && relics.has("phoenix_ash") && !mods.phoenix_used) { playerHp = Math.min(PHOENIX_HEARTS, b.playerMaxHp); revived = true; mods.phoenix_used = true; }
  playerHp += kits.afterBlow(kstate, playerHp, b.playerMaxHp, kt);               // your hero's Second Wind
  const answered = b.answered + 1;
  const continues = Number(boss.continues ?? 0);
  const knockedDown = playerHp <= 0 && boss.current_hp > 0 && answered < MAX_ANSWERS && continues < MAX_CONTINUES;
  if (taken + mechDamage + kt.selfDamage + ticked.damage > 0) boss.hurt = true;
  if (knockedDown) boss.down = { at: iso(), deadline: iso(new Date(Date.now() + CONTINUE_SECONDS * paceOf(boss) * 1000)) };
  score.total = scoreTotal(boss, boss.current_hp <= 0 ? playerHp : 0);
  const over = !knockedDown && (boss.current_hp <= 0 || playerHp <= 0 || answered >= MAX_ANSWERS);
  const nextIntent = over ? null : nextIntentFor(boss, b.difficulty, answered + 1);
  const now = new Date();
  const spent = Math.min((now.getTime() - Date.parse(q.issuedAt!)) / 1000, questionLimit(boss, q));
  const outcome = {
    question_id: q.seq, correct, timed_out: timedOut, answer: picked, correct_answer: correctOption, explanation: question.explanation || null,
    move, tier: questionTier(question.difficulty, b.difficulty), damage_dealt: dealt, hit_type: hitType, weakness: weak && correct,
    damage_taken: taken, attack_name: attackName, taunt, phase_changed: phaseChanged, combo, gear_bonus: gearBonus, pet_strike: petStrike,
    intent, next_intent: nextIntent, blocked, interrupted, shield_absorbed: absorbed, boss_healed: healed + recovered, focus, focus_gained: focusGained,
    combo_level: comboLevel(combo), combo_special: comboSpecial, points, score: score.total, finale_armed: !!boss.finale?.armed,
    finisher: finisher ? finisherFor(kstate) : null, finale_missed: finaleTurn && !correct, knocked_down: knockedDown,
    focus_drained: drained, aegis, revived, lifesteal, dodged, riposte, kit_meter_gained: meterGained,
    bane: baneHit ? { landed: true, found: false } : null,
    kit: { events: kt.events, refund: kt.refund, hud: kits.kitHud(kstate) },
    effects: { landed, ticked: ticked.ticked, expired: ticked.expired, damage: ticked.damage, sapped, active: effects.hud(boss) },
    mechanic: mech ? { id: mech.id, events: turn.events, boss_healed: mechHeal, damage: mechDamage, hearts: turn.hearts, focus: turn.focusDelta,
                       shield: boss.current_hp > 0 ? turn.shield : 0, illusion_picked: turn.illusionPicked, hud: mechanicHud(boss, b.difficulty) } : null,
  };
  // both or neither: the battle moves on, and the question is closed with what happened
  const [saved] = await ctx.db.batch([
    ctx.db.update(arenaBattles).set({
      bossJson: JSON.stringify(boss), bossHp: boss.current_hp, playerHp, phase: boss.phase ?? 1, combo, maxCombo: Math.max(b.maxCombo, combo), answered,
      correct: b.correct + (correct ? 1 : 0), activeMs: b.activeMs + Math.trunc(spent * 1000), currentSeq: null,
      focus, shield, intentJson: nextIntent ? JSON.stringify(nextIntent) : b.intentJson, updatedAt: iso(now),
    }).where(and(unchanged(b), eq(arenaBattles.currentSeq, q.seq))).returning({ id: arenaBattles.id }),
    ctx.db.update(arenaQuestions).set({ status: "answered", answer: picked, correct: correct ? 1 : 0, timedOut: timedOut ? 1 : 0, answeredAt: iso(now), outcomeJson: JSON.stringify(outcome) })
      .where(and(eq(arenaQuestions.battleId, battleId), eq(arenaQuestions.seq, q.seq), sql`changes() = 1`)),
  ]);
  if (!saved.length) return null;
  await recordMastery(ctx, b.userId, b.docHash, question.concept, correct, { source: "arena", question: { question: question.question, correct_answer: correctOption, explanation: question.explanation } });
  if (baneHit) {
    // landed before it was written in: the player worked it out (paid once, with an achievement check)
    const { found } = await tome.baneLanded(ctx, b.userId, String(boss.species ?? ""));
    await scrollEvents.scrollEvent(ctx, b.userId, ["bane_landed", `bane_as:${kstate.champion}`]);
    if (found) {
      outcome.bane = { landed: true, found: true };
      const newly = await checkAchievements(ctx, b.userId);
      if (newly.length) (outcome as Record<string, unknown>).new_achievements = newly;
      await ctx.db.update(arenaQuestions).set({ outcomeJson: JSON.stringify(outcome) })
        .where(and(eq(arenaQuestions.battleId, battleId), eq(arenaQuestions.seq, q.seq)));
    }
  }
  if (boss.current_hp <= 0) await end(ctx, player, battleId, "won");
  else if (!knockedDown && (playerHp <= 0 || answered >= MAX_ANSWERS)) await end(ctx, player, battleId, "lost");
  return outcome;
}

/**
 * CONTINUE after a knock-down: a health potion from the bag (free) or coins (the price doubles each time), up to 3 a
 * fight. You come back with full hearts and no effects on you; the boss keeps its HP. Too late (the countdown and its
 * grace are over) and the fight is lost.
 */
export async function continueBattle(ctx: RequestContext, player: Player, battleId: string, by: unknown) {
  if (by !== "potion" && by !== "coins") throw new HttpError(400, "invalid_input", "Continue with a potion or with coins.");
  await live(ctx, player, battleId);
  let used = 0, paid = false;
  const back = async (e: unknown): Promise<never> => {                  // continued elsewhere at the same moment: the potion comes back
    if (paid && by === "potion") await addInventory(ctx, player.id, ARENA_POTIONS.heal.item);
    throw e;
  };
  const b = await changeBoss(ctx, battleId, player.id, async (boss, now) => {
    if (!boss.down) throw err("not_down", "You're still standing.");
    used = Number(boss.continues ?? 0);
    if (used >= MAX_CONTINUES) throw err("no_continues", `Only ${MAX_CONTINUES} continues a fight.`);
    if (!paid) await payContinue(ctx, player, battleId, by, used);
    paid = true;
    delete boss.down;
    boss.continues = used + 1;
    boss.player_effects = [];
    return { playerHp: now.playerMaxHp, currentSeq: null };
  }).catch(back);
  return { ok: true, continued: { by, continues: used + 1 }, battle: state(b), stock: await heldPotions(ctx, player.id) };
}

async function payContinue(ctx: RequestContext, player: Player, battleId: string, by: "potion" | "coins", used: number) {
  if (by === "potion") {
    if (!await consumePotion(ctx, player.id, "heal")) throw err("no_stock", "You don't have a health potion.");
    return;
  }
  const cost = continueCoins(used);
  const paid = await recordRewardEvent(ctx, player.id, "arena_continue", 0, -cost, battleId, `u${player.id}:continue:${battleId}:${used}`);
  if (!paid.applied) throw new HttpError(402, "not_enough_coins", `Continuing costs ${cost} coins.`, null, { cost });
}

export async function forfeit(ctx: RequestContext, player: Player, battleId: string) {
  await need(ctx, battleId, player.id);
  await settleTimeout(ctx, battleId, player.id, player);
  await end(ctx, player, battleId, "lost");
  const b = await need(ctx, battleId, player.id);
  return { ok: true, battle: state(b), rewards: J(b.rewardsJson, null) };
}

// ── items, spells, the ultimate ──────────────────────────────────────────────────────────────────────────────
export async function useItem(ctx: RequestContext, player: Player, battleId: string, item: unknown) {
  if (item !== "heal" && item !== "fifty_fifty" && item !== "hint") throw new HttpError(400, "invalid_item", "Unknown item.");
  let b = await live(ctx, player, battleId);
  const boss: Boss = J(b.bossJson, {});
  if (item !== "hint" && effects.cursed(boss)) throw err("cursed", "You are cursed: no potions for now.");
  let question = null;
  if (item === "heal") {
    if (b.playerHp >= b.playerMaxHp) throw err("hp_full", "Your hearts are already full.");
    if (!await consumePotion(ctx, player.id, "heal")) throw err("no_stock", "You don't have a health potion.");
    await ctx.db.update(arenaBattles).set({ playerHp: sql`MIN(${arenaBattles.playerHp} + 1, ${arenaBattles.playerMaxHp})`, healsUsed: sql`${arenaBattles.healsUsed} + 1`, updatedAt: iso() }).where(eq(arenaBattles.id, battleId));
  } else {
    const q = b.currentSeq !== null ? await qrow(ctx, battleId, b.currentSeq) : undefined;
    if (!q || q.status !== "issued") throw err("no_question", "There is no question to use that on.");
    if (item === "hint" ? narrowed(q) : halved(q)) throw err("already_used", item === "hint" ? "Only two answers are left on this question." : "Two wrong answers are already gone from this question.");
    const giveBack = item === "hint" ? await takeHint(ctx, player, battleId) : await takeFifty(ctx, player, battleId);
    if (!await narrow(ctx, battleId, q.seq, item === "hint" ? 1 : 2, boss)) {
      await giveBack();                                                 // another press, or the answer, came first
      throw err("already_used", "There is no wrong answer left to take from this question.");
    }
    if (item === "fifty_fifty") await ctx.db.update(arenaBattles).set({ fiftyUsed: sql`${arenaBattles.fiftyUsed} + 1`, updatedAt: iso() }).where(eq(arenaBattles.id, battleId));
    question = await qrow(ctx, battleId, q.seq);
  }
  b = await need(ctx, battleId, player.id);
  return { ok: true, item, battle: state(b), question: question ? publicQuestion(question, b) : null, stock: await heldPotions(ctx, player.id) };
}

/** One of the hints the gear worn brought to this fight. Returns how to give it back. */
async function takeHint(ctx: RequestContext, player: Player, battleId: string) {
  const add = (n: 1 | -1) => changeBoss(ctx, battleId, player.id, (boss) => {
    const left = Number(boss.hints ?? 0) + n;
    if (left < 0) throw err("no_stock", "You have no hints left in this fight.");
    boss.hints = left;
    return {};
  });
  await add(-1);
  return () => add(1);
}

/** A 50/50: Insight's free one first, then a potion. Returns how to give it back. */
async function takeFifty(ctx: RequestContext, player: Player, battleId: string) {
  let free = false;
  await changeBoss(ctx, battleId, player.id, (boss) => {
    free = !!boss.mods?.insight?.fifty;
    if (!free) return null;
    boss.mods.insight.fifty = false;
    return {};
  });
  if (free) return () => changeBoss(ctx, battleId, player.id, (boss) => { boss.mods.insight.fifty = true; return {}; });
  if (!await consumePotion(ctx, player.id, "fifty_fifty")) throw err("no_stock", "You don't have a 50/50 charge.");
  return () => addInventory(ctx, player.id, ARENA_POTIONS.fifty_fifty.item);
}

export async function useUltimate(ctx: RequestContext, player: Player, battleId: string) {
  await live(ctx, player, battleId);
  let fx!: ReturnType<typeof kits.activate>, hearts = 0, q: Awaited<ReturnType<typeof qrow>>, open = false;
  let b = await changeBoss(ctx, battleId, player.id, async (boss, now) => {
    if (now.status !== "active") throw err("battle_finished", "That battle is over.");
    const ks: kits.KitState = (boss.kit ??= kits.initKit(null));
    try { fx = kits.activate(ks); } catch (e) {
      if (e instanceof kits.NotReady) throw err("ultimate_not_ready", "Your ultimate is still charging.", { meter: ks.meter ?? 0 });
      throw err("ultimate_active", "Your ultimate is already in play.");
    }
    hearts = Math.max(0, Math.min(fx.hearts, now.playerMaxHp - now.playerHp));
    kits.bumpStat(ks, "ultimate");
    q = now.currentSeq !== null ? await qrow(ctx, battleId, now.currentSeq) : undefined;
    open = !!q && q.status === "issued" && Date.now() <= Date.parse(q.deadlineAt!);
    if ((fx.insight || fx.timewarp) && !open) ks.library_pending = true;
    const focusUp = Math.max(0, Math.min(fx.focus ?? 0, now.focusCap - now.focus));                // Rally's +1 Focus
    return { playerHp: now.playerHp + hearts, focus: now.focus + focusUp };
  });
  if ((fx.insight || fx.timewarp) && open) await freeSpells(ctx, battleId, q!.seq, J(b.bossJson, {}), J(b.intentJson, null));
  b = await need(ctx, battleId, player.id);
  return { ok: true, ultimate: { ...fx, hearts }, battle: state(b), question: open ? publicQuestion((await qrow(ctx, battleId, q!.seq))!, b) : null };
}

// ── the pause menu: Esc in the Hero world pauses a fight ───────────────────────────────
/** While paused the question's clock is parked this far ahead (a pause left open longer runs out after all). */
const PAUSE_HOLD_MS = 10 * 60 * 1000;

/**
 * Pause the fight while a question is open: its clock stops (the seconds left are kept) and it can't be answered
 * until the fight resumes. Three pauses a fight. Nothing open: nothing to stop (the turn waits for you anyway).
 */
export async function pauseBattle(ctx: RequestContext, player: Player, battleId: string) {
  await live(ctx, player, battleId);
  let paused = false, held: number | null = null;
  const b = await changeBoss(ctx, battleId, player.id, async (boss, now) => {
    if (now.status !== "active") throw err("battle_finished", "That battle is over.");
    if (boss.paused) { paused = true; return null; }
    const q = now.currentSeq !== null ? await qrow(ctx, battleId, now.currentSeq) : undefined;
    const left = q && q.status === "issued" ? Date.parse(q.deadlineAt!) - Date.now() : 0;
    if (!q || left <= 0) return null;
    if (Number(boss.pauses ?? 0) >= MAX_PAUSES) throw err("no_pauses", `You've used your ${MAX_PAUSES} pauses this fight: the clock keeps running.`);
    boss.paused = { at: iso(), seq: q.seq, left_ms: left };
    boss.pauses = Number(boss.pauses ?? 0) + 1;
    paused = true; held = q.seq;
    return {};
  });
  if (held !== null) {
    await ctx.db.update(arenaQuestions).set({ deadlineAt: iso(new Date(Date.now() + PAUSE_HOLD_MS)) }).where(and(eq(arenaQuestions.battleId, battleId), eq(arenaQuestions.seq, held)));
  }
  return { ok: true, paused, battle: state(b) };
}

/** Resume: the question's clock picks up with the seconds it had left, and its options are dealt again. */
export async function resumeBattle(ctx: RequestContext, player: Player, battleId: string) {
  let p = null as { at: string; seq: number; left_ms: number } | null;
  const b = await changeBoss(ctx, battleId, player.id, (boss) => {
    p = boss.paused ?? null;
    if (!p) return null;
    boss.paused = null;
    return {};
  });
  const q = p ? await qrow(ctx, battleId, p.seq) : undefined;
  if (p && q?.status === "issued") {
    const away = Date.now() - Date.parse(p.at);
    await ctx.db.update(arenaQuestions).set({
      deadlineAt: iso(new Date(Date.now() + Math.max(1000, p.left_ms))), issuedAt: iso(new Date(Date.parse(q.issuedAt!) + away)),
      optionsJson: JSON.stringify(shuffle(J<string[]>(q.optionsJson, []))),
    }).where(and(eq(arenaQuestions.battleId, battleId), eq(arenaQuestions.seq, p.seq)));
  }
  return { ok: true, battle: state(b) };
}

// ── the taunt: once a fight, enrage the boss for a charged ultimate and a bigger reward ───────────────

/** Taunt the boss: it rages for the rest of the fight (it hits harder); the ultimate gets +50; the win pays +25%. */
export async function taunt(ctx: RequestContext, player: Player, battleId: string) {
  await live(ctx, player, battleId);
  let gain = 0, enraged = false;
  const b = await changeBoss(ctx, battleId, player.id, (boss, now) => {
    if (now.status !== "active") throw err("battle_finished", "That battle is over.");
    const mods = (boss.mods ??= {});
    if (mods.taunted) throw err("taunt_used", "You already taunted this one. Once a fight is enough.");
    mods.taunted = true;
    enraged = !boss.rage;
    boss.rage = true;
    boss.phase = 2;
    const ks: kits.KitState = (boss.kit ??= kits.initKit(null));
    gain = Math.min(kits.METER_MAX - (ks.meter || 0), TAUNT_METER);
    ks.meter = (ks.meter || 0) + gain;
    return { phase: 2 };
  });
  return { ok: true, taunt: { meter_gain: gain, enraged, bonus_pct: Math.round(TAUNT_BONUS * 100) }, battle: state(b) };
}

export async function castSpell(ctx: RequestContext, player: Player, battleId: string, spell: unknown) {
  if (spell !== "insight" && spell !== "timewarp") throw new HttpError(400, "invalid_spell", "Spell must be one of: insight, timewarp.");
  let b = await live(ctx, player, battleId);
  const q = b.currentSeq !== null ? await qrow(ctx, battleId, b.currentSeq) : undefined;
  if (!q || q.status !== "issued") throw err("no_question", "There is no question to cast that on.");
  if (Date.now() > Date.parse(q.deadlineAt!)) throw err("question_expired", "Time is up for that question.");
  const boss: Boss = J(b.bossJson, {});
  if (effects.silenced(boss)) throw err("silenced", "You are silenced: no spells for now.");
  const cost = spellCost(spell, boss);
  if (spell === "insight" && halved(q)) throw err("already_used", "Two wrong answers are already gone from this question.");
  const mech = forBoss(boss);
  if (spell === "insight" && mech && mech.blocksInsight(J(b.intentJson, null))) throw err("riddle_no_insight", "A riddle can't be narrowed down: answer it on your own.");
  if (spell === "timewarp" && q.timewarped) throw err("already_used", "You already bent time on this question.");
  if (b.focus < cost) throw err("not_enough_focus", `${titleCase(spell)} needs ${cost} Focus.`, { focus: b.focus, cost });
  const { focus, currentSeq } = b;
  await changeBoss(ctx, battleId, player.id, (now, at) => {
    // another cast or an answer landed first (the questions being written in the background change nothing here)
    if (at.focus !== focus || at.currentSeq !== currentSeq || spellCost(spell, now) !== cost) throw err("battle_busy", "The fight changed meanwhile. Try again.");
    if (!cost && spell === "timewarp") (now.mods ??= {}).hourglass_used = true;
    if (!cost && spell === "insight") now.kit.used = { ...(now.kit.used ?? {}), insight: true };
    if (cost && now.kit) kits.spent(now.kit, q.seq, cost);
    if (now.kit) kits.bumpStat(now.kit, "spell");
    return { focus: focus - cost };
  });
  if (spell === "insight") await narrow(ctx, battleId, q.seq, 2, boss);
  else await ctx.db.update(arenaQuestions).set({ deadlineAt: iso(new Date(Date.parse(q.deadlineAt!) + TIMEWARP_SECONDS * 1000)), timewarped: 1 }).where(and(eq(arenaQuestions.battleId, battleId), eq(arenaQuestions.seq, q.seq)));
  b = await need(ctx, battleId, player.id);
  return { ok: true, spell, cost, battle: state(b), question: publicQuestion((await qrow(ctx, battleId, q.seq))!, b) };
}
