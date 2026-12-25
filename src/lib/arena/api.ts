// The arena's calls to the server, which decides every fight (src/server/game/arena-api.ts). One thin function per
// endpoint; they throw ApiError like the rest of the app, so callers use toast.apiError / error.code.
import { api, at } from "@/lib/api/client";
import type { SummonMode } from "@/lib/arena/rules";
import type {
  ContinueResponse,
  ActiveBattle, AnswerResponse, BattleGetResponse, ChooseResponse, CreateResponse, Difficulty, ForfeitResponse, ItemId,
  ItemResponse, LeaderboardResponse, Move, QuestionResponse, Run, RunResponse, Spell, SpellResponse,
  TravelResponse, UltimateResponse, WeakConceptsResponse, BestiaryPage, BestiaryResponse, TauntResponse, EmoteEntry,
  Gauntlet, GauntletFightResponse, GauntletKind, PowerOverview, Battle, InvasionInfo, SeasonInfo, AdventurerCardData,
} from "./types";

/**
 * An admin can preview a season out of its dates: ?season-preview=<id> once (on any page), then it's remembered in this
 * browser; ?season-preview= (empty) clears it. The server ignores it for anyone who isn't an admin.
 */
function seasonPreview(): string | null {
  try {
    const q = new URLSearchParams(window.location.search).get("season-preview");
    if (q !== null) { if (q) localStorage.setItem("cmai_season_preview", q); else localStorage.removeItem("cmai_season_preview"); }
    return localStorage.getItem("cmai_season_preview");
  } catch { return null; }
}

/** The battle comes back at once; its questions are written by prepareBattle. `species`: a Hunt (the Bestiary's Hunt
 *  button), that creature whatever the topic would summon. */
export async function startBattle(sessionId: string, topic: string, difficulty: Difficulty, mode: SummonMode = "quick", species?: string | null): Promise<CreateResponse> {
  const preview = mode === "season" ? seasonPreview() : null;
  const extra = preview ? { preview } : {};
  const body = mode !== "quick" ? { session_id: sessionId, difficulty, mode, ...extra }
    : { session_id: sessionId, topic, difficulty, mode, ...(species ? { species } : {}), ...extra };
  return api.POST<CreateResponse>("/arena/battles", { body });
}

export async function fetchBattle(battleId: string): Promise<BattleGetResponse> {
  return api.GET<BattleGetResponse>(at`/arena/battles/${battleId}`);
}

export async function castSpell(battleId: string, spell: Spell): Promise<SpellResponse> {
  return api.POST<SpellResponse>(at`/arena/battles/${battleId}/spells`, { body: { spell } });
}

/** Cast the champion's ultimate (needs a full meter; 409 ultimate_not_ready / ultimate_active otherwise). */
export async function castUltimate(battleId: string): Promise<UltimateResponse> {
  return api.POST<UltimateResponse>(at`/arena/battles/${battleId}/ultimate`);
}

export async function fetchWeakConcepts(sessionId: string): Promise<WeakConceptsResponse> {
  return api.GET<WeakConceptsResponse>("/arena/weak-concepts", { query: { session_id: sessionId } });
}

// ── Expedition ──────────────────────────────────────────────────────────────────────────────────────────────
export async function startRun(sessionId: string, difficulty: Difficulty): Promise<RunResponse> {
  return api.POST<RunResponse>("/arena/runs", { body: { session_id: sessionId, difficulty } });
}
export async function fetchActiveRun(sessionId?: string): Promise<Run | null> {
  return (await api.GET<{ run: Run | null }>("/arena/runs/active", { query: { session_id: sessionId } })).run;
}
export async function fetchRun(runId: string): Promise<Run> {
  return (await api.GET<RunResponse>(at`/arena/runs/${runId}`)).run;
}
export async function travel(runId: string, nodeId: string): Promise<TravelResponse> {
  return api.POST<TravelResponse>(at`/arena/runs/${runId}/travel`, { body: { node_id: nodeId } });
}
export async function chooseRun(runId: string, action: string, target?: string): Promise<ChooseResponse> {
  return api.POST<ChooseResponse>(at`/arena/runs/${runId}/choose`, { body: { action, target } });
}
export async function abandonRun(runId: string): Promise<RunResponse> {
  return api.POST<RunResponse>(at`/arena/runs/${runId}/abandon`);
}

/** The battle in progress (on this document when `sessionId` is given, otherwise the newest one), or null. */
export async function fetchActiveBattle(sessionId?: string): Promise<ActiveBattle | null> {
  return (await api.GET<{ battle: ActiveBattle | null }>("/arena/battles/active", { query: { session_id: sessionId } })).battle;
}

/** The next question, issued for `move` (the server keeps the one already issued, whatever move is asked). */
export async function fetchQuestion(battleId: string, move?: Move): Promise<QuestionResponse> {
  return api.GET<QuestionResponse>(at`/arena/battles/${battleId}/question`, { query: { move } });
}

export async function submitAnswer(battleId: string, questionId: number, answer: string): Promise<AnswerResponse> {
  return api.POST<AnswerResponse>(at`/arena/battles/${battleId}/answer`, { body: { question_id: questionId, answer } });
}

export async function consumeItem(battleId: string, item: ItemId): Promise<ItemResponse> {
  return api.POST<ItemResponse>(at`/arena/battles/${battleId}/items`, { body: { item } });
}

export async function forfeitBattle(battleId: string): Promise<ForfeitResponse> {
  return api.POST<ForfeitResponse>(at`/arena/battles/${battleId}/forfeit`);
}

export async function fetchLeaderboard(topic: string, difficulty: Difficulty, signal?: AbortSignal, scope: "topic" | "global" = "topic"): Promise<LeaderboardResponse> {
  const query = scope === "global" ? { difficulty, scope } : { topic, difficulty };
  return api.GET<LeaderboardResponse>("/arena/leaderboard", { query: query, signal });
}

/** Accessibility: half again as long on every answer clock, in fights made from now on. Kept with the account. */
export const setRelaxedClock = (relaxed: boolean) => api.POST<{ ok: boolean; relaxed_clock: boolean }>("/arena/clock", { body: { relaxed } });
/** Taunt the boss (once a fight): it rages, the ultimate charges +50, the win pays +25% (409 taunt_used). */
export const tauntBoss = (battleId: string) => api.POST<TauntResponse>(at`/arena/battles/${battleId}/taunt`);
/** CONTINUE after a knock-down: a health potion or coins (402 not_enough_coins, 409 no_continues / not_down). */
export const continueBattle = (battleId: string, by: "potion" | "coins") =>
  api.POST<ContinueResponse>(at`/arena/battles/${battleId}/continue`, { body: { with: by } });
/** Write a deferred battle's questions; resolves once they are ready (503 generation_failed: try again). */
export const prepareBattle = (battleId: string) => api.POST<BattleGetResponse>(at`/arena/battles/${battleId}/prepare`);
/** Before the first question: fight as the champion now chosen on the account (409 battle_started). */
export const rearmBattle = (battleId: string) => api.POST<BattleGetResponse>(at`/arena/battles/${battleId}/rearm`);
/** Pause a fight (an open question's clock stops; 409 no_pauses) and resume it. */
export const pauseBattle = (battleId: string) => api.POST<{ ok: boolean; paused: boolean; battle: Battle }>(at`/arena/battles/${battleId}/pause`);
export const resumeBattle = (battleId: string) => api.POST<{ ok: boolean; battle: Battle }>(at`/arena/battles/${battleId}/resume`);
/** The season on now and its boss on a document. */
export const fetchSeason = (sessionId?: string | null) =>
  api.GET<SeasonInfo>("/arena/season", { query: { session_id: sessionId, preview: seasonPreview() } });
/** Your Adventurer card's numbers. */
export const fetchAdventurer = () => api.GET<AdventurerCardData>("/adventurer");
/** This week's invasion on a document (or course). */
export const fetchInvasion = (sessionId?: string | null) => api.GET<InvasionInfo>("/arena/invasion", { query: { session_id: sessionId } });
/** Power level, Boss Rush's lock and lineup, bests, a run of fights in progress. */
export const fetchPower = (sessionId?: string) => api.GET<PowerOverview>("/arena/power", { query: { session_id: sessionId } });
/** Start a Boss Rush or Survival (409 rush_locked / gauntlet_in_progress / battle_in_progress). The first fight comes back deferred. */
export const startGauntlet = (kind: GauntletKind, sessionId: string, topic: string) => api.POST<GauntletFightResponse>("/arena/gauntlets", { body: { kind, session_id: sessionId, topic } });
export const fetchGauntlet = (id: string) => api.GET<{ ok: boolean; gauntlet: Gauntlet }>(at`/arena/gauntlets/${id}`);
/** The next fight after a win (hearts carried over); deferred like the first. */
export const abandonGauntlet = (id: string) => api.POST<{ ok: boolean; gauntlet: Gauntlet }>(at`/arena/gauntlets/${id}/abandon`);
export const nextGauntlet = (id: string) => api.POST<GauntletFightResponse>(at`/arena/gauntlets/${id}/next`);
/** Every victory emote and whether the player has it. */
export const fetchEmotes = () => api.GET<{ emotes: EmoteEntry[] }>("/emotes");

/** The Bestiary: every page and the tiers (signed-in players). */
export const fetchBestiary = () => api.GET<BestiaryResponse>("/bestiary");
/** One page, with the concepts this creature has tested you on. */
export const fetchBestiaryPage = (species: string) => api.GET<BestiaryPage>(at`/bestiary/${species}`);
