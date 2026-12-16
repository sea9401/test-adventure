import { randomUUID } from "node:crypto";
import { db } from "@/db";
import { ensureUser } from "@/lib/server/ensureUser";
import { enforceUserAndIpRateLimit } from "@/lib/server/userRateLimit";
import { enforceHighCostRateLimit } from "@/lib/server/highCostRateLimit";
import { lockSaveForUpdate, readSave, upsertSave } from "@/lib/server/savesKv";
import { prepareV2BattleActor } from "@/lib/server/v2BattlePrep";
import { applyBattleBonuses, applyChoice, consumeBattleEffects, stormEffectiveMaxMp } from "@/lib/server/expeditionEffects";
import { resolveBattle } from "@/adventure/v2/combat/engine";
import { pickAutoAction } from "@/adventure/v2/combat/pickAutoAction";
import { toReplayPayload } from "@/adventure/data/v2/replayPayload";
import { V2_UNEXPLORED } from "@/adventure/data/v2/coreLoopConfig";
import { LIMITED_RECOVERY_SKILL_IDS, type LimitedRecoverySkillId } from "@/adventure/data/v2/v2Skills";
import { parseEmblemState, rollEmblemDrops, type Emblem } from "@/adventure/data/v2/emblems";
import {
  SANCTUARY_SAVE_KEY, SANCTUARY_DAILY_ATTEMPTS, SANCTUARY_MAX_TURNS, SANCTUARY_NAME,
  canEnterSanctuary, parseSanctuaryState, createSanctuaryActive,
  advanceSanctuary, sanctuaryNode, sanctuaryChoices, sanctuaryEnemy, type SanctuaryState,
  parseSanctuaryAutoPreferences, pickSanctuaryAutoChoice, type SanctuaryAutoRun,
  parseSanctuaryDifficulty, parseSanctuaryMode, type SanctuaryDifficulty,
} from "@/adventure/data/v2/sanctuaryDungeon";
import type { StormExpeditionActive, StormExpeditionChoiceKind, StormExpeditionEncounterKind, StormExpeditionMode } from "@/adventure/data/v2/stormExpedition";
import { deepStageRequestError, maxSelectableDeepStage, parseDeepStageRequest } from "@/adventure/data/v2/dungeonDeepStage";
import { grantDeepStageClear } from "@/lib/server/deepStageRewards";

type Character = Record<string, unknown> & { level?: number; unexplored?: unknown };
function statusBody(character: Character, raw: unknown) {
  const state = parseSanctuaryState(raw);
  return {
    ok: true, unlocked: V2_UNEXPLORED && canEnterSanctuary(character), attemptsLeft: SANCTUARY_DAILY_ATTEMPTS - state.attemptsUsed, state,
    // 심층 단계 — 최고 완주 단계와 지금 고를 수 있는 가장 높은 단계(0이면 잠김).
    deep: { best: state.deepBest, maxSelectable: maxSelectableDeepStage(state) },
  };
}
export async function GET() {
  const userId = await ensureUser();
  if (!userId) return Response.json({ ok: false, error: "unauthorized" }, { status: 401 });
  const [character, raw] = await Promise.all([
    readSave<Character | null>(db, userId, "character.v2", null),
    readSave<unknown>(db, userId, SANCTUARY_SAVE_KEY, {}),
  ]);
  if (!character) return Response.json({ ok: false, error: "no_character" }, { status: 404 });
  return Response.json(statusBody(character, raw));
}

export async function POST(req: Request) {
  const userId = await ensureUser();
  if (!userId) return Response.json({ ok: false, error: "unauthorized" }, { status: 401 });
  const limited = enforceUserAndIpRateLimit(req, { userId, action: "v2:sanctuary-dungeon", userLimit: 90, ipLimit: 400, windowMs: 60_000 });
  if (limited) return limited;
  const body: unknown = await req.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) return Response.json({ ok: false, error: "invalid_input" }, { status: 400 });
  const input = body as Record<string, unknown>;
  // 연습은 하루 횟수 제한이 없고 자동 진행 한 번에 전투를 모두 계산하므로 다른 연습 전투와 같은 호출 한도를 따로 둔다.
  if (input.mode === "practice") {
    const practiceLimited = enforceHighCostRateLimit(req, userId, "sanctuaryPractice");
    if (practiceLimited) return practiceLimited;
  }
  return db.transaction(async (tx) => {
    // Serializes with hunts, emblem fusion/equipment changes, and the other dungeon.
    const character = await lockSaveForUpdate<Character | null>(tx, userId, "character.v2", null);
    if (!character) return Response.json({ ok: false, error: "no_character" }, { status: 404 });
    const raw = await lockSaveForUpdate<unknown>(tx, userId, SANCTUARY_SAVE_KEY, {});
    let state: SanctuaryState = parseSanctuaryState(raw);
    const fail = (error: string, status = 409) => Response.json({ ...statusBody(character, state), ok: false, error }, { status });
    if (!V2_UNEXPLORED || !canEnterSanctuary(character)) return fail("locked", 403);
    if (input.expectedRevision !== state.revision) return fail("stale_state");
    const save = async (extra: Record<string, unknown> = {}) => {
      state = { ...state, revision: state.revision + 1 };
      await upsertSave(tx, userId, SANCTUARY_SAVE_KEY, state);
      return Response.json({ ...statusBody(character, state), ...extra });
    };
    const claim = async (emblems: Emblem[]) => {
      if (emblems.length === 0) return;
      const current = parseEmblemState(character.emblems);
      character.emblems = { ...current, owned: [...current.owned, ...emblems], revision: current.revision + 1 };
      await upsertSave(tx, userId, "character.v2", character);
    };
    type Prepared = NonNullable<Awaited<ReturnType<typeof prepareV2BattleActor>>>;
    const prepare = () => prepareV2BattleActor({ tx, userId, charSave: character, deriveSkills: "sanitized" });
    const startRun = (prepared: Prepared, difficulty: SanctuaryDifficulty, deepStage: number, mode: StormExpeditionMode) => {
      const active = { ...createSanctuaryActive(prepared.player.player.maxHp, prepared.player.player.maxMp ?? 0), mode };
      state = { ...state, attemptsUsed: state.attemptsUsed + (mode === "practice" ? 0 : 1), active: deepStage > 0 ? { ...active, deepStage } : active, difficulty, pendingEmblems: [] };
    };
    // 난이도를 보내지 않은 구형 요청은 노말로 본다.
    const requestedDifficulty = input.difficulty === undefined ? "normal" : parseSanctuaryDifficulty(input.difficulty);
    const chooseStep = (active: StormExpeditionActive, kind: StormExpeditionChoiceKind, choiceId: string, prepared: Prepared) => {
      const next = applyChoice(active, kind, choiceId, prepared.player.player.maxHp, prepared.player.player.maxMp ?? 0);
      if (!next) return false;
      state = { ...state, active: advanceSanctuary(next) };
      return true;
    };
    const fightStep = async (active: StormExpeditionActive, encounterKind: StormExpeditionEncounterKind, prepared: Prepared, playerName: string) => {
      const node = sanctuaryNode(active);
      const maxHp = prepared.player.player.maxHp;
      const maxMp = stormEffectiveMaxMp(prepared.player.player.maxMp ?? 0, active.boons, null);
      const player = applyBattleBonuses({ ...prepared.player.player, hp: Math.min(maxHp, active.hp), mp: Math.min(maxMp, active.mp), maxHp, maxMp }, active, encounterKind);
      const used = new Set(active.usedRecoverySkillIds);
      const skills = { ...prepared.skills, equipped: prepared.skills.equipped.filter((id) => !used.has(id as LimitedRecoverySkillId)) };
      const difficulty = state.difficulty;
      const enemy = sanctuaryEnemy(active, difficulty);
      const battle = resolveBattle(player, enemy, playerName, {
        pickAction: (battleState) => pickAutoAction(battleState, { rules: [], potions: {} }),
        potions: {}, v2Skills: skills, maxTurns: SANCTUARY_MAX_TURNS,
        isBoss: encounterKind === "guardian" || encounterKind === "final_boss",
        openingNote: `${SANCTUARY_NAME} · ${node.name}`,
      });
      const success = battle.outcome === "win";
      const practice = active.mode === "practice";
      const finalClear = success && encounterKind === "final_boss";
      const droppedEmblems = success && !practice ? rollEmblemDrops(encounterKind, difficulty, randomUUID) : [];
      const pendingEmblems = [...state.pendingEmblems, ...droppedEmblems];
      const lostEmblems = success ? 0 : state.pendingEmblems.length;
      let gainedEmblems: Emblem[] = [];
      const deepStage = active.deepStage ?? 0;
      let deepTokens = 0;
      if (!success || (finalClear && practice)) {
        // 연습은 완주해도 문장·증표·완주 기록을 남기지 않고 탐험만 끝낸다.
        state = { ...state, active: null, difficulty: "normal", pendingEmblems: [] };
      } else if (finalClear) {
        gainedEmblems = pendingEmblems;
        await claim(gainedEmblems);
        // 심층 단계 실전 완주 — 증표·최고 단계·칭호.
        const deep = await grantDeepStageClear(tx, userId, "sanctuary", state, deepStage);
        deepTokens = deep.tokens;
        state = { ...state, ...deep.progress, active: null, difficulty: "normal", pendingEmblems: [], clears: state.clears + 1 };
      } else {
        state = { ...state, pendingEmblems, active: advanceSanctuary({
          ...active, maxHp, maxMp,
          hp: Math.min(maxHp, Math.max(0, battle.finalState.playerHp) + (active.boons.includes("victory_vigor") ? Math.floor(maxHp * 0.08) : 0)),
          mp: Math.max(0, battle.finalState.playerMp), defeatedCount: active.defeatedCount + 1,
          nextBattleEffects: consumeBattleEffects(active.nextBattleEffects, encounterKind),
          usedRecoverySkillIds: [...new Set([...active.usedRecoverySkillIds, ...LIMITED_RECOVERY_SKILL_IDS.filter((id) => (battle.finalState.v2SkillCooldowns[id] ?? 0) > 0)])],
        }) };
      }
      return { success, practice, finalClear, difficulty, droppedEmblems, gainedEmblems, lostEmblems, enemy, battle, player, deepStage, deepTokens };
    };
    const readPlayerName = async () => {
      const profile = await readSave<{ name?: string; gender?: string }>(tx, userId, "character-profile.v2", {});
      return { playerName: profile.name?.trim() || "모험가", gender: profile.gender ?? "male1" };
    };
    if ((input.action === "start" || input.action === "auto") && !requestedDifficulty) return fail("invalid_difficulty", 400);
    const requestedMode = parseSanctuaryMode(input.mode);
    if ((input.action === "start" || input.action === "auto") && !requestedMode) return fail("invalid_mode", 400);
    // 심층 단계는 하드로만 들어가고, 최고 완주 단계 다음 단계까지만 고를 수 있다.
    const requestedDeepStage = parseDeepStageRequest(input.deepStage);
    if (input.action === "start" || input.action === "auto") {
      if (requestedDeepStage === null || (requestedDeepStage > 0 && requestedDifficulty !== "hard")) return fail("invalid_deep_stage", 400);
      const locked = deepStageRequestError(requestedDeepStage, state);
      if (locked) return fail(locked);
    }
    if (input.action === "start") {
      if (state.active) return fail("already_active");
      if (requestedMode === "normal" && state.attemptsUsed >= SANCTUARY_DAILY_ATTEMPTS) return fail("no_attempts");
      const prepared = await prepare();
      if (!prepared) return fail("no_character", 404);
      startRun(prepared, requestedDifficulty!, requestedDeepStage ?? 0, requestedMode!);
      return save();
    }
    if (input.action === "auto") {
      // 진행 중인 탐험을 먼저 끝내고, 남은 입장을 모두 선호 순서대로 끝까지 진행한다. 중간 귀환은 하지 않는다.
      // maxRuns를 보내면 그 횟수만 진행하고 남은 입장은 그대로 둔다(탐험마다 난이도·심층 단계를 바꾸려는 경우).
      const maxRuns = input.maxRuns === undefined ? SANCTUARY_DAILY_ATTEMPTS + 1 : input.maxRuns;
      if (typeof maxRuns !== "number" || !Number.isInteger(maxRuns) || maxRuns < 1) return fail("invalid_input", 400);
      // 연습은 요청과 진행 중인 탐험 어느 쪽이든 한 번만 끝낸다. 실전 입장을 쓰는 탐험으로 이어 가지 않는다.
      if (requestedMode === "practice" && state.active && state.active.mode !== "practice") return fail("already_active");
      const practice = (state.active?.mode ?? requestedMode) === "practice";
      if (!practice && !state.active && state.attemptsUsed >= SANCTUARY_DAILY_ATTEMPTS) return fail("no_attempts");
      const prepared = await prepare();
      if (!prepared) return fail("no_character", 404);
      const { playerName } = await readPlayerName();
      const preferences = parseSanctuaryAutoPreferences(input.preferences ?? state.autoPreferences);
      state = { ...state, autoPreferences: preferences };
      const runs: SanctuaryAutoRun[] = [];
      while (practice ? runs.length < 1 : runs.length < maxRuns && (state.active || state.attemptsUsed < SANCTUARY_DAILY_ATTEMPTS)) {
        if (!state.active) startRun(prepared, requestedDifficulty!, requestedDeepStage ?? 0, requestedMode!);
        let run: SanctuaryAutoRun | null = null;
        while (!run) {
          const active = state.active!;
          const node = sanctuaryNode(active);
          if (node.kind !== "battle") {
            const choiceId = pickSanctuaryAutoChoice(active, preferences);
            // 제시된 효과 중에서 고르므로 실패할 수 없다. 실패하면 지급분까지 롤백되도록 던진다.
            if (!choiceId || !chooseStep(active, node.kind, choiceId, prepared)) throw new Error("sanctuary_auto_choice_failed");
            continue;
          }
          if (!node.encounterKind) throw new Error("sanctuary_auto_battle_missing");
          const result = await fightStep(active, node.encounterKind, prepared, playerName);
          const extra = {
            ...(result.practice ? { practice: true as const } : {}),
            ...(result.deepStage > 0 ? { deepStage: result.deepStage, deepTokens: result.deepTokens } : {}),
          };
          if (!result.success) run = { ...extra, difficulty: result.difficulty, cleared: false, endedAt: result.enemy.name, gainedEmblems: [], lostEmblems: result.lostEmblems };
          else if (result.finalClear) run = { ...extra, difficulty: result.difficulty, cleared: true, endedAt: result.enemy.name, gainedEmblems: result.gainedEmblems, lostEmblems: 0 };
        }
        runs.push(run);
      }
      return save({ auto: { runs } });
    }
    if (!["fight", "choose", "withdraw"].includes(String(input.action))) return fail("invalid_action", 400);
    const active = state.active;
    if (!active) return fail("no_active");
    if (input.action === "withdraw") {
      const gainedEmblems = state.pendingEmblems;
      await claim(gainedEmblems);
      state = { ...state, active: null, difficulty: "normal", pendingEmblems: [] };
      return save({ withdrawn: true, practice: active.mode === "practice", gainedEmblems });
    }
    const node = sanctuaryNode(active);
    if (input.action === "choose") {
      if (node.kind === "battle") return fail("battle_required");
      if (!sanctuaryChoices(active).some((choice) => choice.id === input.choiceId)) return fail("invalid_choice", 400);
      const prepared = await prepare();
      if (!prepared) return fail("no_character", 404);
      if (!chooseStep(active, node.kind, String(input.choiceId), prepared)) return fail("invalid_choice", 400);
      return save({ choiceApplied: true });
    }
    if (node.kind !== "battle" || !node.encounterKind) return fail("choice_required");
    const prepared = await prepare();
    if (!prepared) return fail("no_character", 404);
    const { playerName, gender } = await readPlayerName();
    const { success, practice, finalClear, droppedEmblems, gainedEmblems, enemy, battle, player, deepTokens } = await fightStep(active, node.encounterKind, prepared, playerName);
    return save({ success, practice, finalClear, failed: !success, droppedEmblems, gainedEmblems, deepTokensGained: deepTokens, enemyName: enemy.name, turns: battle.turns,
      startPlayerHp: player.hp, playerName, gender, replay: toReplayPayload(battle.finalState, { playerCombat: player }) });
  });
}
