import { and, asc, eq, ne, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { savesKv, pvpRatings, users } from "@/db/schema";
import { ensureUser } from "@/lib/server/ensureUser";
import { recordGrowthLeapStaminaSpendInTx } from "@/lib/server/growthLeapProgress";
import { isCurrentUserAdmin } from "@/lib/server/isAdmin";
import { filterArenaOpponentEligibleRows } from "@/lib/server/arenaOpponentEligibility";
import { enforceHighCostRateLimit } from "@/lib/server/highCostRateLimit";
import { getOrCreateCurrentSeason } from "@/lib/server/pvp/season";
import { arenaSeasonPhase } from "@/lib/server/pvp/arenaTournament";
import { lockSaveForUpdate, readSave, upsertSave } from "@/lib/server/savesKv";
import {
  derivePlayerCombatV2,
  type SavedCharacterV2,
} from "@/lib/server/derivePlayerCombatV2";
import { sanitizeCombatLoadout } from "@/lib/server/v2Skills";
import { readJobUnlockContext } from "@/lib/server/jobUnlockContext";
import { readCodexSpBonus } from "@/lib/server/codexSpBonus";
import { V2_CORE_LOOP_V2 } from "@/adventure/data/v2/coreLoopConfig";
import {
  emptyProficiency,
  type V2ProficiencyState,
} from "@/adventure/data/v2/proficiency";
import {
  buildBotsAroundLevel,
  type ArenaBot,
} from "@/adventure/data/v2/arenaBots";
import { resolveBattlePvP } from "@/adventure/v2/combat/engine-pvp";
import { autoDuelContext } from "@/adventure/v2/combat/duelOptions";
import {
  toPvpReplayPayload,
  toPvpReplayPayloadForSide,
} from "@/adventure/data/v2/replayPayload";
import {
  BATTLE_REPLAY_RETENTION_MS,
  storeBattleReplay,
} from "@/lib/server/battleReplayStore";
import {
  ARENA_STATE_KEY,
  ARENA_HISTORY_KEY,
  ARENA_LOADOUTS_KEY,
  CHARACTER_STATE_KEY,
} from "@/lib/storage-keys";
import {
  arenaCharacter,
  arenaProficiency,
} from "@/adventure/data/v2/arenaCombatBody";
import {
  loadoutEquipmentForApply,
  loadoutSkillSecretsForApply,
  loadoutSkillsForApply,
  parseActiveArenaLoadout,
  type ArenaLoadout,
} from "@/adventure/data/v2/arenaLoadout";
import {
  buildArenaOpponentSetup,
  type ArenaOpponentSetup,
} from "@/adventure/data/v2/arenaOpponentSetup";
import { SKILL_SECRETS_SAVE_KEY } from "@/adventure/data/v2/skillSecretSave";
import {
  parseEquipmentSave,
  type EquipmentSave,
} from "@/adventure/data/v2/v2Equipment";
import {
  ARENA_INITIAL_RATING,
  ARENA_DAMAGE_MULTIPLIER,
  ARENA_HEALING_MULTIPLIER,
  ARENA_SUSTAIN_MULTIPLIER,
  withArenaMaxHp,
  ARENA_MATCH_COOLDOWN_MS,
  arenaHistorySince,
  arenaCooldownRemainingMs,
  arenaDailyMatchCount,
  arenaStaminaCostForPhase,
  computeGoldReward,
  defaultArenaState,
  oppositeArenaOutcome,
  parseArenaHistory,
  parseArenaState,
  pushArenaHistory,
  pushRecentOpponent,
  recordArenaDailyMatch,
  selectPreferredArenaCandidatePool,
  settleArenaElo,
  weightForCandidate,
  weightedPick,
  type ArenaCandidate,
  type ArenaHistoryEntry,
  type ArenaMatchOutcome,
  type ArenaOpponentRef,
} from "@/lib/server/arena";
import {
  emptyV2SkillsState,
  parseV2SkillsState,
  type V2SkillsState,
} from "@/adventure/data/v2/v2Skills";
import {
  applyRegen,
  parseStaminaFromSave,
  staminaConfigForCharacter,
  tryConsume,
} from "@/adventure/v2/stamina";

// POST /api/v2/arena/match — 아레나 1:1 매치 한 판 실행.
//
// 서버 권위:
//   1. 본인 character.v2 + arena-state.v2 lock (read-modify-write 안전).
//   2. 재도전 쿨타임 검사. lastMatchAt + ARENA_MATCH_COOLDOWN_MS 전이면 429 (cooldown).
//   3. 본인 derivePlayerCombatV2.
//   4. 후보 풀 — 본인 제외 character.v2 보유 유저 (snapshot). 각 candidate 의
//      현재 주간 Elo(미존재면 1000) 와 character.v2.level 만 읽음 (derive 안 함, 저렴).
//   5. 실유저 우선 매칭 — 후보가 없거나 상대 derive 실패 시 비랭크 봇으로 폴백.
//   6. weightForCandidate 가중 랜덤 추첨.
//   7. 선정된 상대만 derive (real user snapshot) 또는 봇 snapshot 사용.
//   8. resolveBattlePvP 단판. 양측 HP = maxHp × 3(아레나 배율), 마법 sweep 자동, 아레나 피해 ×0.65.
//   9. outcome → 월~토 실유저전은 양쪽 Elo 정산(K=32). 일요일·봇전은 비랭크 연습전.
//      일요일 연습전은 무보상인 대신 스태미나도 소모하지 않는다.
//  10. 공격자/방어자 pvp_ratings(Elo/전적) + arena-state.v2(쿨타임/최근 상대) 저장.
//  11. 양쪽 전투 로그(각자 관점 ReplayPayload) + 전투 기록(arena-history.v2, 최근순 ≤ MAX).

type CharSaveShape = {
  level?: number;
  gold?: number;
  stamina?: unknown;
  staminaCapBonus?: unknown;
  [k: string]: unknown;
};

type ProfileShape = {
  name?: string;
};

type CandidateInternal = ArenaCandidate;

const PROFILE_KEY = "character-profile.v2";
const ARENA_BOT_LEVEL_BAND = 5;
type BotPick = {
  candidate: CandidateInternal;
  bot: ArenaBot;
};

function equipmentSaveForArena(
  equipmentRaw: unknown,
  loadout: ArenaLoadout | null,
): unknown {
  if (!loadout) return equipmentRaw;
  const { owned } = parseEquipmentSave(equipmentRaw);
  const ownedIids = new Set(owned.map((item) => item.iid));
  return {
    owned,
    equipped: loadoutEquipmentForApply(loadout, ownedIids),
  };
}

function skillsStateForArena(
  skillsRaw: unknown,
  loadout: ArenaLoadout | null,
): V2SkillsState {
  const skills = parseV2SkillsState(skillsRaw);
  if (!loadout) return skills;
  return {
    ...skills,
    equipped: loadoutSkillsForApply(loadout, skills.learned),
    pattern: loadout.pattern ?? undefined,
  };
}

function nameOf(value: unknown, fallback: string): string {
  if (!value || typeof value !== "object") return fallback;
  const v = value as ProfileShape;
  return typeof v.name === "string" && v.name.trim().length > 0
    ? v.name.trim()
    : fallback;
}

function levelOf(value: unknown): number {
  if (!value || typeof value !== "object") return 1;
  const v = value as CharSaveShape;
  return Math.max(
    1,
    typeof v.level === "number" && Number.isFinite(v.level)
      ? Math.floor(v.level)
      : 1,
  );
}

export async function POST(req: Request) {
  const userId = await ensureUser();
  if (!userId) {
    return Response.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }
  // 운영 계정은 테스트 전투가 일반 유저의 Elo·전적에 섞이지 않도록 매칭 자체를 막는다.
  if (await isCurrentUserAdmin()) {
    return Response.json(
      { ok: false, error: "admin_arena_disabled" },
      { status: 403 },
    );
  }
  const limited = enforceHighCostRateLimit(req, userId, "arenaMatch");
  if (limited) return limited;

  const now = new Date();
  // 순위표와 매치가 같은 주간 시즌을 보도록 트랜잭션 전에 한 번 확정한다.
  const season = await getOrCreateCurrentSeason(now);
  const seasonPhase = arenaSeasonPhase(season.endAt, now);

  const result = await db.transaction(async (tx) => {
    // 1. 본인 character.v2 lock — 같은 유저의 동시 매치 요청을 직렬화한다.
    //    arena-state 는 상대가 확정된 뒤 양쪽 userId 정렬 순서로 잠근다. 그래야 A→B 와
    //    B→A 동시 매치에서 서로 반대 순서로 arena row 를 잡는 데드락을 피할 수 있다.
    const charSave = await lockSaveForUpdate<CharSaveShape>(
      tx,
      userId,
      CHARACTER_STATE_KEY,
      {},
    );
    const rawArena = await readSave<unknown>(
      tx,
      userId,
      ARENA_STATE_KEY,
      null,
    );

    // 2. 본인 character 없으면 아레나 진입 불가 (캐릭 미생성).
    if (!charSave || typeof charSave !== "object" || charSave.level === undefined) {
      return {
        status: 400,
        body: { ok: false as const, error: "no_character" as const },
      };
    }

    const parsedArena = parseArenaState(rawArena);

    // 3. 재도전 쿨타임 검사 — 일일 제한 폐지, 매치 간 ARENA_MATCH_COOLDOWN_MS 쿨타임.
    const cooldownMs = arenaCooldownRemainingMs(parsedArena, now);
    if (cooldownMs > 0) {
      return {
        status: 429,
        body: {
          ok: false as const,
          error: "cooldown" as const,
          cooldownMs,
        },
      };
    }

    // 월~토에는 오늘 성립한 공격 매치 수 기준으로 10회마다 다음 비용이 1씩 증가한다.
    // 일요일 무보상 연습전은 무료다. 실제 매치 수는 성립한 뒤 같은 트랜잭션에서 저장한다.
    const staminaCost = arenaStaminaCostForPhase(
      parsedArena,
      seasonPhase,
      now,
    );
    const stamina = parseStaminaFromSave(charSave.stamina, now.getTime());
    const staminaConfig = staminaConfigForCharacter(charSave, now.getTime());
    const afterStamina = tryConsume(
      stamina,
      staminaCost,
      now.getTime(),
      staminaConfig.max,
      staminaConfig.regenBonusPct,
    );
    if (!afterStamina) {
      return {
        status: 409,
        body: {
          ok: false as const,
          error: "out_of_stamina" as const,
          requiredStamina: staminaCost,
          dailyMatchCount: arenaDailyMatchCount(parsedArena, now),
          stamina: applyRegen(
            stamina,
            now.getTime(),
            staminaConfig.max,
            staminaConfig.regenBonusPct,
          ),
        },
      };
    }

    const viewerArenaLoadout = parseActiveArenaLoadout(
      await readSave(tx, userId, ARENA_LOADOUTS_KEY, []),
    );
    const myEquipmentRaw = await readSave<EquipmentSave>(
      tx,
      userId,
      "equipment.v2",
      {},
    );
    const mySkillsBaseRaw = await lockSaveForUpdate(
      tx,
      userId,
      "skills.v2",
      emptyV2SkillsState() as unknown as Record<string, unknown>,
    );
    const myProfRaw = await lockSaveForUpdate<V2ProficiencyState>(
      tx,
      userId,
      "proficiency.v2",
      emptyProficiency(),
    );
    // Lv.100보다 낮으면 보관해 둔 마지막 Lv.100 전투 직업 상태로 싸운다(건의 #1013).
    const myArenaChar = arenaCharacter(charSave);
    const myArenaProf = arenaProficiency(charSave, myProfRaw);
    let mySkills = skillsStateForArena(mySkillsBaseRaw, viewerArenaLoadout);
    if (V2_CORE_LOOP_V2) {
      mySkills = sanitizeCombatLoadout(
        mySkills,
        myArenaChar,
        myArenaProf,
        (await readCodexSpBonus(tx, userId)).total,
        await readJobUnlockContext(tx, userId),
      );
    }

    // 4. 본인 derive. 아레나 템플릿이 있으면 장비/스킬/패턴/룬은 템플릿을 사용한다.
    const myArenaEquipment = equipmentSaveForArena(myEquipmentRaw, viewerArenaLoadout);
    const myArenaSkillSecrets = loadoutSkillSecretsForApply(
      viewerArenaLoadout,
      await readSave<unknown>(tx, userId, SKILL_SECRETS_SAVE_KEY, {}),
    );
    const viewerCombat = await derivePlayerCombatV2(userId, tx, {
      character: myArenaChar,
      equipmentSave: myArenaEquipment,
      proficiencyRaw: myArenaProf,
      skillsRaw: mySkills,
      skillSecretsRaw: myArenaSkillSecrets,
      includeCookingBuff: false,
    });
    if (!viewerCombat) {
      return {
        status: 400,
        body: { ok: false as const, error: "no_character" as const },
      };
    }
    const myLevel = levelOf(myArenaChar);

    // 5. 본인 프로필 이름 — 전투 로그·결과 카드용.
    const viewerProfileRow = await tx
      .select({ value: savesKv.value })
      .from(savesKv)
      .where(and(eq(savesKv.userId, userId), eq(savesKv.key, PROFILE_KEY)))
      .limit(1);
    const viewerName = nameOf(viewerProfileRow[0]?.value, "모험가");

    // 6. 후보 풀 — 본인 제외 character.v2 보유 유저들 (snapshot).
    const candidateRows = await tx
      .select({
        userId: savesKv.userId,
        value: savesKv.value,
        email: users.email,
        bannedUntil: users.bannedUntil,
      })
      .from(savesKv)
      .innerJoin(users, eq(users.id, savesKv.userId))
      .where(
        and(
          eq(savesKv.key, CHARACTER_STATE_KEY),
          ne(savesKv.userId, userId),
        ),
      );
    const candidateChars = filterArenaOpponentEligibleRows(candidateRows, now);
    const candidateIds = candidateChars.map((r) => r.userId);
    // 6a. 순위표와 동일한 현재 시즌 pvp_ratings를 일괄 조회. 미참가자는 1000점.
    // arena-state.v2.score는 이전 누적 레이팅 호환 필드이며 매칭 기준으로 쓰지 않는다.
    const scoreByUser = new Map<string, number>();
    const seasonParticipantIds = new Set<string>();
    const ratingUserIds = [...new Set([userId, ...candidateIds])];
    if (ratingUserIds.length > 0) {
      const ratingRows = await tx
        .select({ userId: pvpRatings.userId, rating: pvpRatings.rating })
        .from(pvpRatings)
        .where(
          and(
            eq(pvpRatings.seasonId, season.id),
            inArray(pvpRatings.userId, ratingUserIds),
          ),
        );
      for (const row of ratingRows) {
        scoreByUser.set(row.userId, row.rating);
        seasonParticipantIds.add(row.userId);
      }
    }
    const myScore = scoreByUser.get(userId) ?? ARENA_INITIAL_RATING;

    // 6b. 이름 (character-profile.v2) — 추첨 후 한 명만 사용하므로 일괄 조회는
    //    선택지. 추첨 직후 단건 조회로 충분 — 풀 크면 일괄 조회가 더 무거움.

    const realCandidates: CandidateInternal[] = candidateChars.map((r) => ({
      userId: r.userId,
      name: "모험가", // 추첨 후 갱신
      level: levelOf(arenaCharacter(r.value)),
      score: scoreByUser.get(r.userId) ?? ARENA_INITIAL_RATING,
    }));

    const pickBot = (): BotPick | null => {
      const bots = buildBotsAroundLevel(myLevel, ARENA_BOT_LEVEL_BAND);
      const weightedBots = bots.map((bot) => {
        const candidate: CandidateInternal = {
          botId: bot.id,
          name: bot.name,
          level: bot.level,
          score: bot.score,
        };
        return {
          item: { candidate, bot },
          weight: weightForCandidate(
            myScore,
            myLevel,
            candidate,
            parsedArena.recentOpponents,
          ),
        };
      });
      return weightedPick(weightedBots, Math.random);
    };

    // 7. 가까운 점수 후보군 안에서 가중 추첨. 현재 시즌 참가자를 먼저 채우고 목표 인원보다
    //    적을 때만 미참가자를 가까운 점수순으로 보충한다. 전 유저를 한 번에 추첨하면 먼 점수대
    //    다수가 합산 가중치로 가까운 상대를 밀어내므로 후보 풀 단계에서 먼저 막는다.
    const participantCandidates = realCandidates.filter(
      (candidate) =>
        candidate.userId != null && seasonParticipantIds.has(candidate.userId),
    );
    const candidatePool = selectPreferredArenaCandidatePool(
      myScore,
      participantCandidates,
      realCandidates.filter(
        (candidate) =>
          candidate.userId == null ||
          !seasonParticipantIds.has(candidate.userId),
      ),
    );
    const weighted = candidatePool.map((cand) => ({
      item: cand,
      weight: weightForCandidate(
        myScore,
        myLevel,
        cand,
        parsedArena.recentOpponents,
      ),
    }));
    let picked = weightedPick(weighted, Math.random);
    let pickedBot: ArenaBot | null = null;
    if (!picked) {
      const botPick = pickBot();
      picked = botPick?.candidate ?? null;
      pickedBot = botPick?.bot ?? null;
    }
    if (!picked) {
      // buildBotsAroundLevel 은 항상 후보를 만들지만, 방어적으로 no_opponent 유지.
      return {
        status: 200,
        body: { ok: false as const, error: "no_opponent" as const },
      };
    }

    // 8. 상대 PlayerCombat 준비. 실유저 derive 실패(상대 세이브 손상 등)도 봇으로 폴백해
    //    호출자 입장에서는 아레나가 끊기지 않게 한다.
    const pickedUserId = picked.userId;
    let opponentCombat = pickedBot != null ? pickedBot.combat : null;
    let oppSkills: V2SkillsState = emptyV2SkillsState();
    // 전투 기록에 남길 상대 세팅(건의 #994). 봇 상대에는 없다.
    let opponentSetup: ArenaOpponentSetup | null = null;
    if (!opponentCombat && pickedUserId) {
      const oppRows = await tx
        .select({ key: savesKv.key, value: savesKv.value })
        .from(savesKv)
        .where(
          and(
            eq(savesKv.userId, pickedUserId),
            inArray(savesKv.key, [
              CHARACTER_STATE_KEY,
              "equipment.v2",
              "skills.v2",
              "proficiency.v2",
              "fishing-codex.v1",
              ARENA_LOADOUTS_KEY,
              SKILL_SECRETS_SAVE_KEY,
            ]),
          ),
        );
      const oppRow = (k: string) => oppRows.find((r) => r.key === k)?.value;
      const oppLoadout = parseActiveArenaLoadout(oppRow(ARENA_LOADOUTS_KEY));
      const oppCharSaved =
        (oppRow(CHARACTER_STATE_KEY) as SavedCharacterV2 | undefined) ??
        (candidateChars.find((r) => r.userId === pickedUserId)?.value as
          | SavedCharacterV2
          | undefined);
      const oppCharSave = arenaCharacter(oppCharSaved);
      const oppProf = arenaProficiency(oppCharSaved, oppRow("proficiency.v2"));
      oppSkills = skillsStateForArena(oppRow("skills.v2"), oppLoadout);
      if (V2_CORE_LOOP_V2) {
        oppSkills = sanitizeCombatLoadout(
          oppSkills,
          oppCharSave ?? {},
          oppProf,
          (await readCodexSpBonus(tx, pickedUserId)).total,
          await readJobUnlockContext(tx, pickedUserId),
        );
      }
      const oppArenaEquipment = equipmentSaveForArena(oppRow("equipment.v2"), oppLoadout);
      const oppArenaSkillSecrets = loadoutSkillSecretsForApply(
        oppLoadout,
        oppRow(SKILL_SECRETS_SAVE_KEY),
      );
      opponentCombat = await derivePlayerCombatV2(pickedUserId, tx, {
        character: oppCharSave,
        equipmentSave: oppArenaEquipment,
        proficiencyRaw: oppProf,
        skillsRaw: oppSkills,
        skillSecretsRaw: oppArenaSkillSecrets,
        includeCookingBuff: false,
      });
      if (opponentCombat) {
        opponentSetup = buildArenaOpponentSetup({
          equipmentSave: oppArenaEquipment,
          skills: oppSkills,
          skillSecretsRaw: oppArenaSkillSecrets,
        });
      }
    }
    if (!opponentCombat) {
      const botPick = pickBot();
      picked = botPick?.candidate ?? null;
      pickedBot = botPick?.bot ?? null;
      opponentCombat = botPick?.bot.combat ?? null;
      oppSkills = emptyV2SkillsState();
      opponentSetup = null;
    }
    if (!picked || !opponentCombat) {
      return {
        status: 200,
        body: { ok: false as const, error: "no_opponent" as const },
      };
    }

    const oppUserId = picked.userId;
    const oppBotId = picked.botId;
    // 상대 이름 조회. 봇은 템플릿 이름 그대로 사용한다.
    const oppName = oppUserId
      ? nameOf(
          (
            await tx
              .select({ value: savesKv.value })
              .from(savesKv)
              .where(and(eq(savesKv.userId, oppUserId), eq(savesKv.key, PROFILE_KEY)))
              .limit(1)
          )[0]?.value,
          "모험가",
        )
      : picked.name;
    const oppPlayer: import("@/adventure/v2/combat/engine").PlayerCombat =
      withArenaMaxHp(opponentCombat.player, opponentCombat.maxHp);
    const oppLevel = picked.level;
    const oppScore = picked.score;
    const oppRef: ArenaOpponentRef = oppUserId
      ? { userId: oppUserId, at: now.toISOString() }
      : { botId: oppBotId, at: now.toISOString() };
    // 본인 HP도 풀충전 — 단판 모델. 캐릭터·장비 속성은 전투에 사용하지 않는다.
    const myPlayer = withArenaMaxHp(viewerCombat.player, viewerCombat.maxHp);

    // 10. 배틀 sim — resolveBattlePvP.
    const battle = resolveBattlePvP(myPlayer, oppPlayer, viewerName, oppName, {
      ...autoDuelContext(),
      damageMultiplier: ARENA_DAMAGE_MULTIPLIER,
      sustainMultiplier: ARENA_SUSTAIN_MULTIPLIER,
      healingMultiplier: ARENA_HEALING_MULTIPLIER,
      v2Skills: { p1: mySkills, p2: oppSkills },
    });

    // 11. outcome 변환.
    const outcome: ArenaMatchOutcome =
      battle.outcome === "p1_win"
        ? "win"
        : battle.outcome === "p2_win"
          ? "loss"
          : "draw";

    // 월~토 예선만 Elo/상대 전적에 반영한다. 일요일은 같은 스냅샷 전투를 무점수
    // 연습전으로 제공해 토너먼트 확정 순위가 흔들리지 않게 한다.
    const ranked = oppUserId != null && seasonPhase === "ranked";
    const ensureSaveRowsForSettlement = async (
      ids: string[],
      key: string,
      value: unknown,
    ) => {
      const uniqueIds = [...new Set(ids)].sort();
      if (uniqueIds.length === 0) return uniqueIds;
      const insertedAt = new Date();
      await tx
        .insert(savesKv)
        .values(
          uniqueIds.map((id) => ({
            userId: id,
            key,
            value,
            version: 1,
            updatedAt: insertedAt,
          })),
        )
        .onConflictDoNothing({ target: [savesKv.userId, savesKv.key] });
      return uniqueIds;
    };
    const lockArenaStatesForSettlement = async (ids: string[]) => {
      const out = new Map<string, ReturnType<typeof parseArenaState>>();
      const lockIds = await ensureSaveRowsForSettlement(
        ids,
        ARENA_STATE_KEY,
        defaultArenaState(),
      );
      for (const id of lockIds) {
        out.set(
          id,
          parseArenaState(
            await lockSaveForUpdate<unknown>(tx, id, ARENA_STATE_KEY, null),
          ),
        );
      }
      return out;
    };
    const lockArenaHistoriesForSettlement = async (ids: string[]) => {
      const out = new Map<string, ArenaHistoryEntry[]>();
      const lockIds = await ensureSaveRowsForSettlement(
        ids,
        ARENA_HISTORY_KEY,
        [],
      );
      for (const id of lockIds) {
        out.set(
          id,
          arenaHistorySince(
            parseArenaHistory(
              await lockSaveForUpdate<unknown>(tx, id, ARENA_HISTORY_KEY, []),
            ),
            season.startAt,
          ),
        );
      }
      return out;
    };
    const lockSeasonRatingsForSettlement = async (ids: string[]) => {
      const uniqueIds = [...new Set(ids)].sort();
      if (uniqueIds.length === 0) return new Map<string, number>();
      await tx
        .insert(pvpRatings)
        .values(
          uniqueIds.map((id) => ({
            userId: id,
            seasonId: season.id,
            rating: ARENA_INITIAL_RATING,
          })),
        )
        .onConflictDoNothing({
          target: [pvpRatings.userId, pvpRatings.seasonId],
        });
      const rows = await tx
        .select({ userId: pvpRatings.userId, rating: pvpRatings.rating })
        .from(pvpRatings)
        .where(
          and(
            eq(pvpRatings.seasonId, season.id),
            inArray(pvpRatings.userId, uniqueIds),
          ),
        )
        .orderBy(asc(pvpRatings.userId))
        .for("update");
      return new Map(rows.map((row) => [row.userId, row.rating]));
    };

    const settlementUserIds =
      ranked && oppUserId ? [userId, oppUserId] : [userId];
    const lockedArenaStates =
      await lockArenaStatesForSettlement(settlementUserIds);
    const attackerArena =
      lockedArenaStates.get(userId) ?? parseArenaState(parsedArena);
    const defenderArena =
      ranked && oppUserId
        ? (lockedArenaStates?.get(oppUserId) ?? defaultArenaState())
        : null;
    const lockedSeasonRatings =
      ranked && oppUserId
        ? await lockSeasonRatingsForSettlement([userId, oppUserId])
        : new Map<string, number>();
    const attackerWeeklyRating =
      lockedSeasonRatings.get(userId) ?? myScore;
    const defenderWeeklyRating = oppUserId
      ? (lockedSeasonRatings.get(oppUserId) ?? ARENA_INITIAL_RATING)
      : oppScore;
    const elo = defenderArena && oppUserId
      ? settleArenaElo(attackerWeeklyRating, defenderWeeklyRating, outcome)
      : {
          attackerScoreBefore: myScore,
          attackerScoreAfter: myScore,
          attackerDelta: 0,
          defenderScoreBefore: oppScore,
          defenderScoreAfter: oppScore,
          defenderDelta: 0,
        };
    const scoreDelta = elo.attackerDelta;
    const newScore = elo.attackerScoreAfter;
    const goldGain =
      seasonPhase === "tournament" ? 0 : computeGoldReward(myLevel, outcome);

    // 주간 레이팅이 순위표·점수 계산의 단일 권위다. Elo와 전적을 매치와 같은
    // 트랜잭션에서 갱신해 어느 한쪽만 반영되는 드리프트를 막는다.
    if (ranked && oppUserId) {
      const ratingUpdates = [
        { id: userId, rating: elo.attackerScoreAfter, outcome },
        {
          id: oppUserId,
          rating: elo.defenderScoreAfter,
          outcome: oppositeArenaOutcome(outcome),
        },
      ];
      for (const update of ratingUpdates) {
        await tx
          .update(pvpRatings)
          .set({
            rating: update.rating,
            wins: sql`${pvpRatings.wins} + ${update.outcome === "win" ? 1 : 0}`,
            losses: sql`${pvpRatings.losses} + ${update.outcome === "loss" ? 1 : 0}`,
            draws: sql`${pvpRatings.draws} + ${update.outcome === "draw" ? 1 : 0}`,
            updatedAt: now,
          })
          .where(
            and(
              eq(pvpRatings.userId, update.id),
              eq(pvpRatings.seasonId, season.id),
            ),
          );
      }
    }

    // 11b. 전투 로그(다시보기) — 전체 로그는 전용 테이블에 보관하고 arena-history.v2에는
    // replayId가 든 가벼운 payload만 둔다. 기록 목록 조회로 여러 판의 로그를 한꺼번에
    // 전송하지 않고, 사용자가 다시보기를 열 때 한 판만 불러온다.
    // 양쪽 기록에 그 전투의 상대 세팅을 함께 싣는다. 목록용 가벼운 참조에는 실리지 않는다.
    const replay = await storeBattleReplay(
      tx,
      userId,
      {
        ...toPvpReplayPayload(battle.finalState, oppName),
        ...(opponentSetup ? { opponentSetup } : {}),
      },
      BATTLE_REPLAY_RETENTION_MS.arena,
      now,
    );
    const defenderReplay =
      ranked && oppUserId && defenderArena
        ? await storeBattleReplay(
            tx,
            oppUserId,
            {
              ...toPvpReplayPayloadForSide(battle.finalState, "p2", viewerName),
              opponentSetup: buildArenaOpponentSetup({
                equipmentSave: myArenaEquipment,
                skills: mySkills,
                skillSecretsRaw: myArenaSkillSecrets,
              }),
            },
            BATTLE_REPLAY_RETENTION_MS.arena,
            now,
          )
        : null;
    const historyEntry: ArenaHistoryEntry = {
      id: `${now.getTime().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`,
      at: now.toISOString(),
      role: "attacker",
      outcome,
      opponent: { name: oppName, level: oppLevel, userId: oppUserId, botId: oppBotId },
      scoreBefore: elo.attackerScoreBefore,
      scoreAfter: newScore,
      scoreDelta,
      goldGained: goldGain,
      turns: battle.turns,
      replay,
    };
    const defenderHistoryEntry: ArenaHistoryEntry | null =
      ranked && oppUserId && defenderArena && defenderReplay
        ? {
            id: `${now.getTime().toString(36)}-${Math.floor(
              Math.random() * 1e6,
            ).toString(36)}`,
            at: now.toISOString(),
            role: "defender",
            outcome: oppositeArenaOutcome(outcome),
            opponent: { name: viewerName, level: myLevel, userId },
            scoreBefore: elo.defenderScoreBefore,
            scoreAfter: elo.defenderScoreAfter,
            scoreDelta: elo.defenderDelta,
            goldGained: 0,
            turns: battle.turns,
            replay: defenderReplay,
          }
        : null;

    // 12. 상태 저장.
    const nextArena = {
      ...recordArenaDailyMatch(attackerArena, now),
      score: newScore,
      lastMatchAt: now.toISOString(),
      recentOpponents: pushRecentOpponent(attackerArena.recentOpponents, oppRef),
    };
    await upsertSave(tx, userId, ARENA_STATE_KEY, nextArena);
    if (ranked && oppUserId && defenderArena) {
      await upsertSave(tx, oppUserId, ARENA_STATE_KEY, {
        ...defenderArena,
        score: elo.defenderScoreAfter,
        recentOpponents: pushRecentOpponent(defenderArena.recentOpponents, {
          userId,
          at: now.toISOString(),
        }),
      });
    }

    // 전투 기록 — 최근순 ≤ MAX 저장(리플레이 포함). character.v2 를 먼저 락했으므로 같은 유저
    //   동시 매치는 직렬화 → read-modify-write 안전(lockSaveForUpdate 로 일관 유지).
    const lockedHistories = await lockArenaHistoriesForSettlement(
      ranked && oppUserId ? [userId, oppUserId] : [userId],
    );
    const nextHistory = pushArenaHistory(
      lockedHistories.get(userId) ?? [],
      historyEntry,
    );
    await upsertSave(tx, userId, ARENA_HISTORY_KEY, nextHistory);
    if (defenderHistoryEntry && oppUserId) {
      await upsertSave(
        tx,
        oppUserId,
        ARENA_HISTORY_KEY,
        pushArenaHistory(
          lockedHistories.get(oppUserId) ?? [],
          defenderHistoryEntry,
        ),
      );
    }

    const nextChar = {
      ...charSave,
      gold: Math.max(0, (charSave.gold ?? 0) + goldGain),
      stamina: afterStamina,
    };
    await upsertSave(tx, userId, CHARACTER_STATE_KEY, nextChar);
    if (staminaCost > 0) {
      await recordGrowthLeapStaminaSpendInTx(
        tx,
        userId,
        staminaCost,
        now.getTime(),
      );
    }

    return {
      status: 200,
      body: {
        ok: true as const,
        outcome,
        turns: battle.turns,
        scoreBefore: elo.attackerScoreBefore,
        scoreAfter: newScore,
        scoreDelta,
        goldGained: goldGain,
        stamina: afterStamina,
        staminaCost,
        dailyMatchCount: nextArena.dailyMatchCount,
        nextStaminaCost: arenaStaminaCostForPhase(
          nextArena,
          seasonPhase,
          now,
        ),
        opponent: {
          name: oppName,
          level: oppLevel,
          score: elo.defenderScoreBefore,
          userId: oppUserId,
          botId: oppBotId,
        },
        ranked,
        seasonPhase,
        opponentScoreBefore: elo.defenderScoreBefore,
        opponentScoreAfter: elo.defenderScoreAfter,
        opponentScoreDelta: elo.defenderDelta,
        // 전투 로그 다시보기 + 전투 기록 1판(클라가 즉시 replay 표시 + 기록 목록 prepend).
        historyEntry,
        // 재도전 쿨타임(ms) — 클라가 버튼 카운트다운 시작에 사용.
        cooldownMs: ARENA_MATCH_COOLDOWN_MS,
      },
    };
  });

  return Response.json(result.body, { status: result.status });
}
