// The arena's rules as pure values and functions: the moves, damage and Focus caps, the combo, the finale, continues,
// the score card, grades, the answer clock, the boss's next intent and the creature's locks. No database: everything
// here is decided from a battle's boss and its question. Split out of arena.ts (the untangle pass); arena.ts uses
// these and re-exports the public ones, so callers import from "./arena" as before.
import { FINISHERS, STYLE_FINISHERS } from "@/lib/arena/finishers";
import type { arenaBattles, arenaQuestions } from "../db/schema";
import { HttpError } from "../http";
import * as tome from "./tome";
import * as build from "./build";
import { intentBaseDamage, rollIntent, type Boss, type Intent } from "./boss";
import { ITEMS } from "./content";
import * as kits from "./kits";
import * as effects from "./effects";
import { DAMAGING_KINDS, forBoss } from "./mechanics";

/** Two worlds, Stage 5: the Focus full Insight adds to a fight's start. */
export const INSIGHT_FOCUS = 1;

export const PLAYER_MAX_HP = 10;
/** All damage bonuses from gear and forge tiers together stay at or under +40%: right answers decide fights. */
export const DAMAGE_CAP = 0.4;
const SECONDS_PER_QUESTION = 30;
export const DEADLINE_GRACE_MS = 3000;
export const MAX_ANSWERS = 40;
export const ROUND_SIZE = 5;
export const BATCH_SIZE = 6;
export const MAX_BATCHES_PER_PHASE = 6;
export const LOW_WATER = 4;
/** A fight's questions before it starts: enough for the whole fight (phase 2 is the enraged part). */
export const PREPARED = { phase1: 12, phase2: 8, minToStart: 5 } as const;
export const HEAL_ITEM = "potion_health_small", FIFTY_ITEM = "fifty_fifty";
export const HP_PACING: Record<string, number> = { easy: 2.6, medium: 2.4, hard: 2.6, nightmare: 2.8 };
const GEAR_SLOTS = ["weapon", "armor", "headgear", "pet"];
export const BOSS_DEFEAT_DIFFICULTY: Record<string, number> = { easy: 1.2, medium: 1.5, hard: 1.8, nightmare: 2.5 };
export const MOVES: Record<string, { tier: string; mult: number; seconds: number | null; cost: number }> = {
  strike: { tier: "medium", mult: 1, seconds: null, cost: 0 }, jab: { tier: "easy", mult: 0.6, seconds: 15, cost: 0 },
  heavy: { tier: "hard", mult: 1.8, seconds: null, cost: 2 }, guard: { tier: "medium", mult: 0, seconds: null, cost: 0 },
};
export const DEFAULT_MOVE = "strike";
export const TIER_ORDER: Record<string, string[]> = { easy: ["easy", "medium", "hard"], medium: ["medium", "easy", "hard"], hard: ["hard", "medium", "easy"] };
export const FOCUS_CAP = 5;
export const SPELLS: Record<string, number> = { insight: 1, timewarp: 1 };
export const TIMEWARP_SECONDS = 15;
export const INTERRUPTING = ["strike", "heavy"];
export const OWL_FEATHER_SECONDS = 5, PHOENIX_HEARTS = 3, VAMPIRIC_COMBO = 5, FOCUS_CRYSTAL_START = 2;

// ── Stage 4: the combo, the final move, the score card, CONTINUE ───────────────────────────────────────────
/** The combo's level: x1 until 3 in a row, then one step each right answer, up to x5 (6 in a row). */
export const comboLevel = (combo: number) => (combo < 3 ? 1 : Math.min(5, combo - 1));
/** Each level past x1 hits a little harder, and charges the ultimate a little faster. */
export const COMBO_DAMAGE_STEP = 0.08, COMBO_METER_STEP = 0.15;
/** At x5 the next right answer is a combo special (x1.5, its own animation), and every third one after. */
export const isComboSpecial = (combo: number) => combo >= 7 && (combo - 7) % 3 === 0;
export const COMBO_SPECIAL_MULT = 1.5;
/** Below this share of its HP the boss is on its knees: one quick question for the FINAL MOVE. */
export const FINALE_PCT = 0.15;
export const FINALE_SECONDS = 12, FINALE_RECOVER_PCT = 0.1;
/** CONTINUE: up to 3 a fight, with a health potion from the bag or coins (the price doubles each time). */
export const MAX_CONTINUES = 3, CONTINUE_SECONDS = 10, CONTINUE_COINS = 100;
export const CONTINUE_GRACE_MS = 5000;
export const continueCoins = (used: number) => CONTINUE_COINS * 2 ** used;
/** Score: a right answer's points by tier, half again for speed, times the combo; the finisher, hearts left. */
export const POINTS: Record<string, number> = { easy: 100, medium: 150, hard: 250 };
export const FINISHER_POINTS = 1000, HEART_POINTS = 50, CONTINUE_KEEPS = 0.75;

/** Each champion's FINAL MOVE (their signature weapon's finisher when they wield it); your hero's comes from its style. */
export function finisherFor(k: kits.KitState): { name: string; champion: string; style: string | null } {
  if (k.champion === build.HERO_ID) return { name: STYLE_FINISHERS[k.style ?? "apprentice"] ?? "Final Move", champion: k.champion, style: k.style ?? null };
  const sig = k.signature ? kits.kitHud(k).signature?.finisher : null;
  return { name: sig ?? FINISHERS[k.champion] ?? "Final Move", champion: k.champion, style: null };
}
/** The score so far: points, the finisher, and (a won fight) hearts left; each continue keeps 75% of it. */
export function scoreTotal(boss: Boss, heartsLeft: number): number {
  const sc = boss.score ?? {};
  const raw = Number(sc.points ?? 0) + Number(sc.finisher ?? 0) + Math.max(0, heartsLeft) * HEART_POINTS;
  return Math.round(raw * CONTINUE_KEEPS ** Number(boss.continues ?? 0));
}
/** The score card's rank: points per answer. */
export function scoreRank(total: number, answered: number) {
  const per = total / Math.max(1, answered);
  for (const [floor, r] of [[600, "S"], [420, "A"], [300, "B"], [200, "C"]] as const) if (per >= floor) return r;
  return "D";
}

export type Row = typeof arenaBattles.$inferSelect;
export type QRow = typeof arenaQuestions.$inferSelect;
export const iso = (d = new Date()) => d.toISOString();
export const J = <T = any,>(s: string | null | undefined, d: T): T => { if (!s) return d; try { return JSON.parse(s) as T; } catch { return d; } };
export const titleCase = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
export const err = (code: string, message: string, details: Record<string, unknown> | null = null, status = 409) => new HttpError(status, code, message, null, details);
export const shuffle = <T,>(a: T[]) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

export const normTopic = (topic: unknown) => String(topic ?? "general").toLowerCase().split(/\s+/).filter(Boolean).join(" ").slice(0, 100) || "general";
export const boardKey = (topic: string, difficulty: string, docHash: string) => `${normTopic(topic)}|${difficulty}|${docHash}`;
export function gradeFor(accuracy: number) {
  for (const [floor, g] of [[95, "S+"], [90, "S"], [80, "A"], [70, "B"], [60, "C"], [50, "D"]] as const) if (accuracy >= floor) return g;
  return "F";
}

/** What the worn items do in a fight (the shop's `battle` fields), summed: a snapshot taken at the start. */
export function gearFor(equipped: Record<string, string>) {
  const worn: Record<string, string> = Object.fromEntries(GEAR_SLOTS.map((s) => [s, equipped[s] || ""]).filter(([, v]) => v));
  const stats = Object.values(worn).map((id) => ITEMS.get(id)?.battle ?? {});
  return {
    items: worn, damage_pct: Math.round(stats.reduce((a, s) => a + Number(s.damage_pct ?? 0), 0) * 10_000) / 10_000,
    hp: stats.reduce((a, s) => a + Number(s.hp ?? 0), 0), time_sec: stats.reduce((a, s) => a + Number(s.time_sec ?? 0), 0),
    strike: stats.reduce((a, s) => a + Number(s.strike ?? 0), 0),
  };
}
export const relicsOf = (boss: Boss) => new Set<string>(boss.mods?.relics ?? []);
/** Accessibility (Hero settings, "Relaxed clock"): every clock of the fight runs half again as long. Set when the fight
 *  is made, so a fight keeps the clock it started with. Speed bonuses still count from the usual clock (arena.ts). */
export const RELAXED_PACE = 1.5;
export const paceOf = (boss: Boss): number => (boss.mods?.pace === RELAXED_PACE ? RELAXED_PACE : 1);
export const finaleSeconds = (boss: Boss) => Math.round(FINALE_SECONDS * paceOf(boss));
/** The answer clock: the move's time, the tier, gear, relics and the kit; frozen / slowed by effects and a little
 *  shorter while the boss rages (effects.clockFactor); half again as long on a relaxed clock. */
export const timeLimit = (boss: Boss, move?: string | null) => Math.max(MIN_SECONDS, Math.round((
  Math.round((MOVES[move || DEFAULT_MOVE]?.seconds ?? SECONDS_PER_QUESTION) * (tome.TIER_TIME[(boss.tier ?? 1) as 1 | 2 | 3 | 4] ?? 1))
  + Number(boss.gear?.time_sec ?? 0) + (relicsOf(boss).has("owl_feather") ? OWL_FEATHER_SECONDS : 0)
  + (boss.kit ? kits.timeBonusFor(boss.kit, move || DEFAULT_MOVE) : 0)) * effects.clockFactor(boss) * paceOf(boss)));
const MIN_SECONDS = 6;
const FINALE_INTENT: Intent = { kind: "finale", name: "On its knees", value: 0, special: true,
  description: "It can barely stand: one quick question for your FINAL MOVE. Miss, and it staggers back up." };
export const questionLimit = (boss: Boss, q: QRow) =>
  boss.finale?.seq === q.seq ? Math.min(finaleSeconds(boss), timeLimit(boss, q.move)) : timeLimit(boss, q.move) + (q.timewarped ? TIMEWARP_SECONDS : 0);
export const heavyCost = (boss: Boss) => kits.heavyCostFor(boss.kit?.champion, relicsOf(boss).has("whetstone") ? 1 : MOVES.heavy.cost, boss.kit);
export const moveCost = (move: string, boss: Boss) => (move === "heavy" ? heavyCost(boss) : MOVES[move].cost);
const shieldFactor = (boss: Boss) => (relicsOf(boss).has("ink_bomb") ? 0.5 : 1);
export function weekStart(now = new Date()) {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d;
}
export const isWeakness = (boss: Boss, q: { concept?: string }) => {
  const w = String(boss.weakness ?? "").trim().toLowerCase(), c = String(q.concept ?? "").trim().toLowerCase();
  return !!(w && c && (w.includes(c) || c.includes(w)));
};
/** The boss's next move: its creature's scheduled one, else (enraged) its signature blow every few turns, else a roll.
 *  A blow may carry an effect (telegraphed with it; effects.ts). */
export function nextIntentFor(boss: Boss, difficulty: string, turn: number): Intent {
  if (boss.finale?.armed) return { ...FINALE_INTENT };     // a fresh intent each time: a fight may change its own
  const m = forBoss(boss);
  const scheduled = m ? m.scheduled(boss.mech ?? {}, boss, difficulty, turn) : null;
  if (scheduled) return effects.attach(scheduled, effects.chooseEffect(boss, DAMAGING_KINDS.includes(scheduled.kind)));
  const fury = effects.furyIntent(boss, intentBaseDamage(boss, difficulty), turn);
  if (fury) return fury;
  const rolled = rollIntent(boss, difficulty, shieldFactor(boss));
  return effects.attach(rolled, effects.chooseEffect(boss, DAMAGING_KINDS.includes(rolled.kind)));
}
export const mechanicHud = (boss: Boss, difficulty: string) => forBoss(boss)?.hud(boss.mech ?? {}, boss, difficulty) ?? null;
/** Every move locked now: by the creature (a Kraken's grab) or by an effect (a stun). */
export const lockedMoves = (boss: Boss) => [...new Set([...(forBoss(boss)?.lockedMoves(boss.mech ?? {}) ?? []), ...effects.lockedMoves(boss)])];

// The tables are exported now (arena.ts reads them from here): freeze them, so nothing that imports this module can
// change a price, a cap or a clock for every fight in the Worker (audit run 19).
const freezeDeep = <T extends object>(o: T): T => {
  for (const v of Object.values(o)) if (v && typeof v === "object") freezeDeep(v as object);
  return Object.freeze(o);
};
for (const table of [PREPARED, HP_PACING, GEAR_SLOTS, BOSS_DEFEAT_DIFFICULTY, MOVES, TIER_ORDER, SPELLS, POINTS, FINALE_INTENT]) freezeDeep(table);
