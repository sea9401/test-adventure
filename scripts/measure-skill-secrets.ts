// 룬 측정: 종류마다 그 스킬을 쓰는 운영 상위 빌드로 효과 폭을 잰다(스펙 7절).
// 입력은 운영에서 읽기 전용으로 받은 익명 스냅숏(JSON 배열: { key: md5(user_id), saves })이다.
// 이 스크립트는 DB·네트워크에 접근하지 않는다. 분석이 끝나면 스냅숏 파일은 지운다.
//
// 실행(워크트리 루트). 운영과 같은 전투 방식(ATB·스킬 시전)이어야 하므로 플래그를 꼭 준다:
//   export NEXT_PUBLIC_V2_CORE_LOOP_V2=true NEXT_PUBLIC_V2_ATB_SKILLS=true NEXT_PUBLIC_V2_SKILL_PROC_IN_PATTERN=true
//   NODE_PATH=./scripts/server-only-stub npx tsx scripts/measure-skill-secrets.ts power <snapshot.json> <out.json> [kind,kind...]
//   NODE_PATH=./scripts/server-only-stub npx tsx scripts/measure-skill-secrets.ts drops <snapshot.json> <out.json>
//   NODE_PATH=./scripts/server-only-stub npx tsx scripts/measure-skill-secrets.ts branch <snapshot.json> <out.json>
//   NODE_PATH=./scripts/server-only-stub npx tsx scripts/measure-skill-secrets.ts trace|raidtrace <snapshot.json> <kind>
//   NODE_PATH=./scripts/server-only-stub npx tsx scripts/measure-skill-secrets.ts combo <snapshot.json> <out.json> [우선 종류,...]
//     (SECRETS_COMBO_PLAYERS=24 SECRETS_COMBO_MAP=<캐릭터별 순서.json> SECRETS_COMBO_RANGE=0-3 처럼 나눠 돌릴 수 있다)
//   NODE_PATH=./scripts/server-only-stub npx tsx scripts/measure-skill-secrets.ts inject <snapshot.json> <out.json> [우선 종류,...]
//     (세 칸을 채운 룬 저장을 넣은 스냅숏 사본. sim-unexplored-boss-risk.ts의 --snapshot에 넣어 룬 유무를 견준다)
//   NODE_PATH=./scripts/server-only-stub npx tsx scripts/measure-skill-secrets.ts sp <snapshot.json> <out.json>   (SP +3, SP 열매 VII)
//     (SECRETS_SP_BONUS=5: 열매 5개. SECRETS_SP_DISCOUNT=스킬id:n,…: SP 비용을 내린 스킬을 낀 캐릭터의 변화)
//   NODE_PATH=./scripts/server-only-stub npx tsx scripts/measure-skill-secrets.ts hp <snapshot.json> <out.json>   (HP 성장 단계의 사냥·탑 영향)
//
// power: 종류마다 상위 빌드 몇 명 × (룬 없음 / 하급 최솟값 / 등급별 최댓값)으로
//   미개척지 120(한 판 처치 행동 수·승률·받은 피해), 토벌전 피해, 아레나 승률(HP 3배)을 잰다.
//   같은 판 번호는 같은 난수 씨앗을 써서 룬 유무 차이만 남긴다.
// drops: 무리 비중(쓰는 프리셋)과 하루 승수 분포로 드롭·합성·제작 속도를 몬테카를로로 잰다.
import { readFileSync, writeFileSync } from "node:fs";
import { derivePlayerCombatV2FromSaves, type SavedCharacterV2 } from "../src/lib/server/derivePlayerCombatV2";
import { parseV2SkillsState, spCostOf, V2_SKILLS, type V2SkillId, type V2SkillsState } from "../src/adventure/data/v2/v2Skills";
import { resolveElementalResonanceLoadout } from "../src/adventure/data/v2/elementalResonance";
import { MASTERY_TOWER_MAX_FLOOR, masteryTowerGuardianForFloor } from "../src/adventure/data/v2/masteryTower";
import { currentJobSpBudget, sanitizeCombatLoadout } from "../src/lib/server/v2Skills";
import { sanitizeLoadout } from "../src/adventure/data/v2/v2Loadout";
import { codexSpBonusFromRaw } from "../src/lib/server/codexSpBonus";
import { jobUnlockContextFromSaves } from "../src/lib/server/jobUnlockContext";
import { parseClaimed } from "../src/lib/server/v2QuestContext";
import { parseProficiency, totalCumLevel } from "../src/adventure/data/v2/proficiency";
import { jobDisplayName, parseV2Class } from "../src/adventure/data/v2/classes";
import { resolveBattle } from "../src/adventure/v2/combat/engine";
import { resolveBattlePvP } from "../src/adventure/v2/combat/engine-pvp";
import { pickAutoAction } from "../src/adventure/v2/combat/pickAutoAction";
import { autoDuelContext } from "../src/adventure/v2/combat/duelOptions";
import {
  ARENA_DAMAGE_MULTIPLIER,
  ARENA_HEALING_MULTIPLIER,
  ARENA_SUSTAIN_MULTIPLIER,
  withArenaMaxHp,
} from "../src/lib/server/arena";
import { resolveGuildRaidBattle } from "../src/lib/server/guildRaidBattle";
import { V2_CORE_LOOP_V2 } from "../src/adventure/data/v2/coreLoopConfig";
import { withSeededRandom } from "./sim-v2-coop-boss";
import {
  unexploredBaseProxyMonsters,
  unexploredSpecialMonsters,
} from "../src/adventure/data/v2/unexploredSimulationMonsters";
import type { UnexploredSimulationDifficulty } from "../src/adventure/data/v2/unexploredSimulationBalance";
import {
  SKILL_SECRET_CRAFT_FRAGMENTS,
  SKILL_SECRET_DISMANTLE_FRAGMENTS,
  SKILL_SECRET_DROP_CHANCE,
  SKILL_SECRET_GRADES,
  SKILL_SECRET_GRADE_LABEL,
  SKILL_SECRET_GRADE_WEIGHTS,
  SKILL_SECRET_KINDS,
  SKILL_SECRET_MERGE_SUCCESS,
  skillSecretKindSkillIds,
  skillSecretKindTargetName,
  type SkillSecretGrade,
  type SkillSecretKind,
} from "../src/adventure/data/v2/skillSecrets";
import { SECRET_REFINE_WEIGHT_MULT, SECRET_SALVAGE_BONUS, SECRET_TARGET_SHARE } from "../src/adventure/data/v2/skillSecretBranch";
import { SECRET_BRANCH_POINT_CAP, SECRET_MASTERY_SCORE, SECRET_START_POINTS } from "../src/adventure/data/v2/skillSecretMastery";
import { skillSecretGradeWeight } from "../src/adventure/data/v2/skillSecretRolls";
import { SKILL_SECRETS_SAVE_KEY } from "../src/adventure/data/v2/skillSecretSave";
import "./sim-secret-scale";
import { parseUnexploredSave } from "../src/adventure/data/v2/unexploredState";
import { deriveUnexploredEffects } from "../src/adventure/data/v2/unexploredTree";
import { unexploredEncounterShares } from "../src/adventure/data/v2/unexploredEncounters";
import { UNEXPLORED_POOL_BY_ID, UNEXPLORED_POOL_IDS, type UnexploredPoolId } from "../src/adventure/data/v2/unexploredMonsterPools";

type SaveMap = Record<string, unknown>;
type SnapshotRow = { key: string; saves: SaveMap };

/**
 * 종류마다 대상 스킬 사용자 가운데 전투력 순으로 몇 명을 잴지. 3명으로 재면 많이 쓰는 스킬의 4번째 아래 사용자를 놓친다
 * (2026-12-13: 8명으로 넓히니 상한을 넘는 종류가 49개 더 나왔다). 빠르게 훑을 때만 SECRETS_TOP=3으로 줄인다.
 */
const TOP_PER_KIND = Number(process.env.SECRETS_TOP ?? 8);
const UNEXPLORED_MONSTERS = Number(process.env.SECRETS_U_MONSTERS ?? 20);
const UNEXPLORED_TRIALS = Number(process.env.SECRETS_U_TRIALS ?? 6);
const RAID_TRIALS = Number(process.env.SECRETS_R_TRIALS ?? 3);
const ARENA_OPPONENTS = Number(process.env.SECRETS_A_OPP ?? 12);
const ARENA_TRIALS = Number(process.env.SECRETS_A_TRIALS ?? 4);
/** 미개척지 측정 난이도 상한(스펙 7절의 120). 그보다 낮은 난이도를 쓰는 캐릭터는 자기 난이도에서 잰다. */
const MAX_DIFFICULTY = 120;
const SEED = 20261210;

function seededRandom(seed: number): () => number {
  let value = seed >>> 0;
  return () => {
    value = (value + 0x6d2b79f5) >>> 0;
    let mixed = value;
    mixed = Math.imul(mixed ^ (mixed >>> 15), mixed | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4_294_967_296;
  };
}

type Prepared = {
  key: string;
  rank: number;
  /** 쓰는 미개척지 프리셋의 난이도. 전투력 순위와 아레나 상대 고르기에 쓴다. */
  difficulty: number;
  job: string;
  saves: SaveMap;
  character: SavedCharacterV2;
  skills: V2SkillsState;
  combat: NonNullable<ReturnType<typeof derivePlayerCombatV2FromSaves>>;
};

function loadoutOf(saves: SaveMap, character: SavedCharacterV2): V2SkillsState {
  const codexBonus = codexSpBonusFromRaw(saves["fishing-codex.v1"], saves["equipment-codex.v1"]);
  const unlockContext = jobUnlockContextFromSaves({
    farmRaw: saves["farm.v2"],
    cookingRaw: saves["cooking.v2"],
    woodcuttingRaw: saves["woodcutting-log.v1"],
    miningRaw: saves["mining-log.v1"],
    completedQuestIds: parseClaimed(saves["guide-quests.v2"]),
  });
  return sanitizeCombatLoadout(
    parseV2SkillsState(saves["skills.v2"]),
    character,
    saves["proficiency.v2"],
    codexBonus.total,
    unlockContext,
  );
}

function deriveWith(player: Pick<Prepared, "saves" | "character" | "skills">, secretsRaw?: unknown) {
  return derivePlayerCombatV2FromSaves({
    character: player.character,
    equipmentSave: player.saves["equipment.v2"],
    proficiencyRaw: player.saves["proficiency.v2"],
    skillsRaw: player.skills,
    ...(secretsRaw ? { skillSecretsRaw: secretsRaw } : {}),
  });
}

function preparePlayers(rows: readonly SnapshotRow[]): Prepared[] {
  const out: Prepared[] = [];
  for (const row of rows) {
    const character = row.saves["character.v2"] as (SavedCharacterV2 & { specChoice?: unknown }) | undefined;
    if (!character) continue;
    const skills = loadoutOf(row.saves, character);
    const combat = deriveWith({ saves: row.saves, character, skills });
    if (!combat) continue;
    const spec = typeof character.specChoice === "string" ? character.specChoice : null;
    out.push({
      key: row.key,
      rank: totalCumLevel(parseProficiency(row.saves["proficiency.v2"])),
      difficulty: unexploredDifficultyOf(row.saves),
      job: jobDisplayName(parseV2Class(character.class), spec),
      saves: row.saves,
      character,
      skills,
      combat,
    });
  }
  return out.sort((a, b) => b.difficulty - a.difficulty || b.rank - a.rank);
}

function activePresetEffects(saves: SaveMap) {
  const character = saves["character.v2"] as { unexplored?: unknown } | undefined;
  const save = parseUnexploredSave(character?.unexplored);
  const preset = save.nodePresets[save.activePresetIndex] ?? save.selectedNodeIds;
  return deriveUnexploredEffects(preset, save.difficultyCaps[save.activePresetIndex]);
}

function unexploredDifficultyOf(saves: SaveMap): number {
  return activePresetEffects(saves).difficulty;
}

function presetDifficulty(player: Prepared): UnexploredSimulationDifficulty {
  const stepped = Math.floor(Math.min(MAX_DIFFICULTY, player.difficulty) / 5) * 5;
  return Math.max(90, stepped) as UnexploredSimulationDifficulty;
}

const FARM_WIN_RATE = Number(process.env.SECRETS_FARM_WIN_RATE ?? 0.8);
const farmCache = new Map<string, UnexploredSimulationDifficulty | null>();
/**
 * 처치 속도는 이기는 사냥에서만 뜻이 있다. 프리셋 난이도(상한 120)에서 내려가며, 룬 없이 앞쪽 몬스터
 * 10종 × 2판을 FARM_WIN_RATE 이상 이기는 가장 높은 난이도를 쓴다. 90에서도 못 이기면 측정에서 뺀다
 * (생활 직업으로 바꿔 둔 계정 등).
 */
function farmDifficulty(player: Prepared): UnexploredSimulationDifficulty | null {
  const cached = farmCache.get(player.key);
  if (cached !== undefined) return cached;
  let found: UnexploredSimulationDifficulty | null = null;
  for (let difficulty = presetDifficulty(player); difficulty >= 90; difficulty -= 5) {
    const monsters = sampledMonsters(difficulty as UnexploredSimulationDifficulty).slice(0, 10);
    let wins = 0;
    monsters.forEach((entry, monsterIndex) => {
      for (let trial = 0; trial < 2; trial += 1) {
        const result = resolveBattle({ ...player.combat.player, hp: player.combat.maxHp, mp: player.combat.player.maxMp ?? 0 }, entry.monster, "측정", {
          pickAction: (state) => pickAutoAction(state, { rules: [], potions: {} }),
          potions: {},
          v2Skills: player.skills,
          depth: entry.difficulty,
          logMode: "summary",
          random: seededRandom(SEED - 1 - monsterIndex * 10 - trial),
        });
        if (result.outcome === "win") wins += 1;
      }
    });
    if (wins / (monsters.length * 2) >= FARM_WIN_RATE) {
      found = difficulty as UnexploredSimulationDifficulty;
      break;
    }
  }
  farmCache.set(player.key, found);
  return found;
}

function measureDifficulty(player: Prepared): UnexploredSimulationDifficulty {
  return farmDifficulty(player) ?? presetDifficulty(player);
}

const monsterCache = new Map<number, ReturnType<typeof unexploredBaseProxyMonsters>>();
function sampledMonsters(difficulty: UnexploredSimulationDifficulty) {
  const cached = monsterCache.get(difficulty);
  if (cached) return cached;
  const all = [
    ...unexploredBaseProxyMonsters(difficulty),
    ...unexploredSpecialMonsters(difficulty, "stats"),
    ...unexploredSpecialMonsters(difficulty, "mechanics"),
  ];
  const stride = Math.max(1, all.length / UNEXPLORED_MONSTERS);
  const picked = Array.from({ length: Math.min(all.length, UNEXPLORED_MONSTERS) }, (_, index) => all[Math.floor(index * stride)]);
  monsterCache.set(difficulty, picked);
  return picked;
}

/** seedShift: 룬 없이 난수만 바꾼 대조. 이 폭이 잡음의 크기다. */
type Variant = { label: string; grade?: SkillSecretGrade; value?: number; seedShift?: number };

function variantsOf(kind: SkillSecretKind): Variant[] {
  const best = (grade: SkillSecretGrade) => kind.ranges[grade][1];
  const worst = kind.ranges.low[0];
  // SECRETS_PROBE=v1,v2,v3,v4 이면 범위 대신 그 네 지점을 잰다(범위를 정하기 전 탐색용, 이름표는 등급 그대로).
  const probe = process.env.SECRETS_PROBE?.split(",").map(Number);
  if (probe?.length === 4) {
    // 저장 해석이 수치를 등급 범위 안으로 자르므로, 이 실행 동안만 범위를 지점 값으로 바꿔 둔다.
    SKILL_SECRET_GRADES.forEach((grade, index) => {
      (kind.ranges as Record<SkillSecretGrade, [number, number]>)[grade] = [probe[index], probe[index]];
    });
    return [
      { label: "없음" },
      { label: "대조(난수만 바꿈)", seedShift: 7_777_777 },
      ...SKILL_SECRET_GRADES.map((grade, index) => ({ label: `지점 ${probe[index]}`, grade, value: probe[index] })),
    ];
  }
  return [
    { label: "없음" },
    { label: "대조(난수만 바꿈)", seedShift: 7_777_777 },
    { label: "하급 최솟값", grade: "low", value: worst },
    ...(["mid", "high", "apex"] as const).map((grade) => ({ label: `${SKILL_SECRET_GRADE_LABEL[grade]} 최댓값`, grade, value: best(grade) })),
  ];
}

function secretsRawOf(kindIds: readonly { kindId: string; grade: SkillSecretGrade; value: number }[]) {
  return {
    items: kindIds.map((entry, index) => ({
      iid: `m${index}`,
      kindId: entry.kindId,
      grade: entry.grade,
      value: entry.value,
      bound: true,
      locked: false,
      obtainedAt: "",
      seen: true,
    })),
    slots: [0, 1, 2].map((index) => (index < kindIds.length ? `m${index}` : null)),
  };
}

type Metrics = {
  wins: number;
  battles: number;
  winTurns: number;
  /** 이긴 판 행동 수의 로그 합. 긴 판 몇 개가 평균을 흔들지 않게 기하평균으로 처치 속도를 본다. */
  winLogTurns: number;
  hpLostPct: number;
  raidDamage: number;
  arenaWins: number;
  arenaBattles: number;
  arenaDraws: number;
};

const SEED_SETS = Number(process.env.SECRETS_SEEDS ?? 1);

/** 씨앗 SEED_SETS벌을 더한다. 같은 판 번호는 같은 씨앗이라 룬 유무 차이만 남고, 여러 벌을 더해 우연 폭을 줄인다. */
function measure(
  player: Prepared,
  combat: Prepared["combat"],
  opponents: readonly Prepared[],
  playerIndex: number,
  seedShift = 0,
): Metrics {
  const total: Metrics = { wins: 0, battles: 0, winTurns: 0, winLogTurns: 0, hpLostPct: 0, raidDamage: 0, arenaWins: 0, arenaBattles: 0, arenaDraws: 0 };
  for (let set = 0; set < SEED_SETS; set += 1) {
    const once = measureOnce(player, combat, opponents, playerIndex, seedShift + set * 1_000_003);
    for (const key of Object.keys(total) as (keyof Metrics)[]) total[key] += once[key];
  }
  return total;
}

function measureOnce(
  player: Prepared,
  combat: Prepared["combat"],
  opponents: readonly Prepared[],
  playerIndex: number,
  seedShift = 0,
): Metrics {
  const metrics: Metrics = { wins: 0, battles: 0, winTurns: 0, winLogTurns: 0, hpLostPct: 0, raidDamage: 0, arenaWins: 0, arenaBattles: 0, arenaDraws: 0 };
  const maxMp = combat.player.maxMp ?? 0;
  sampledMonsters(measureDifficulty(player)).forEach((entry, monsterIndex) => {
    for (let trial = 0; trial < UNEXPLORED_TRIALS; trial += 1) {
      const result = resolveBattle(
        { ...combat.player, hp: combat.maxHp, mp: maxMp },
        entry.monster,
        "측정",
        {
          pickAction: (state) => pickAutoAction(state, { rules: [], potions: {} }),
          potions: {},
          v2Skills: player.skills,
          depth: entry.difficulty,
          logMode: "summary",
          random: seededRandom(SEED + seedShift + playerIndex * 100_000 + monsterIndex * 1_000 + trial),
        },
      );
      metrics.battles += 1;
      if (result.outcome === "win") {
        metrics.wins += 1;
        metrics.winTurns += result.turns;
        metrics.winLogTurns += Math.log(Math.max(1, result.turns));
        metrics.hpLostPct += Math.max(0, combat.maxHp - result.finalState.playerHp) / Math.max(1, combat.maxHp);
      }
    }
  });
  for (let trial = 0; trial < RAID_TRIALS; trial += 1) {
    const raid = withSeededRandom(SEED + seedShift + playerIndex * 1_000 + trial, () =>
      resolveGuildRaidBattle({
        bossId: "canyon_predator_raid",
        player: combat.player,
        playerMaxHp: combat.maxHp,
        skills: player.skills,
        playerName: "측정",
      }),
    );
    metrics.raidDamage += raid.damageDealt / RAID_TRIALS;
  }
  const self = withArenaMaxHp(combat.player, combat.maxHp);
  opponents.forEach((opponent, opponentIndex) => {
    const foe = withArenaMaxHp(opponent.combat.player, opponent.combat.maxHp);
    for (let trial = 0; trial < ARENA_TRIALS; trial += 1) {
      const selfFirst = trial % 2 === 0;
      const battle = resolveBattlePvP(
        selfFirst ? self : foe,
        selfFirst ? foe : self,
        "가",
        "나",
        {
          ...autoDuelContext(),
          logMode: "summary",
          random: seededRandom(SEED + seedShift + playerIndex * 10_000 + opponentIndex * 100 + trial),
          damageMultiplier: ARENA_DAMAGE_MULTIPLIER,
          sustainMultiplier: ARENA_SUSTAIN_MULTIPLIER,
          healingMultiplier: ARENA_HEALING_MULTIPLIER,
          v2Skills: selfFirst
            ? { p1: player.skills, p2: opponent.skills }
            : { p1: opponent.skills, p2: player.skills },
        },
      );
      metrics.arenaBattles += 1;
      if (battle.outcome === (selfFirst ? "p1_win" : "p2_win")) metrics.arenaWins += 1;
      else if (battle.outcome === "draw") {
        metrics.arenaWins += 0.5;
        metrics.arenaDraws += 1;
      }
    }
  });
  return metrics;
}

type Summary = {
  winRate: number;
  turnsPerWin: number;
  geoTurnsPerWin: number;
  hpLostPerWin: number;
  raidDamage: number;
  arenaWinRate: number;
  arenaDrawRate: number;
};

function summarize(metrics: Metrics): Summary {
  return {
    winRate: metrics.wins / Math.max(1, metrics.battles),
    turnsPerWin: metrics.winTurns / Math.max(1, metrics.wins),
    geoTurnsPerWin: Math.exp(metrics.winLogTurns / Math.max(1, metrics.wins)),
    hpLostPerWin: metrics.hpLostPct / Math.max(1, metrics.wins),
    raidDamage: metrics.raidDamage,
    arenaWinRate: metrics.arenaWins / Math.max(1, metrics.arenaBattles),
    arenaDrawRate: metrics.arenaDraws / Math.max(1, metrics.arenaBattles),
  };
}

/** 룬 없음 대비 폭. 처치 속도는 한 판 행동 수가 줄어든 만큼(+면 빨라짐). */
function gainOf(base: Summary, next: Summary) {
  return {
    killSpeedPct: base.geoTurnsPerWin > 0 ? (base.geoTurnsPerWin / Math.max(1e-9, next.geoTurnsPerWin) - 1) * 100 : 0,
    winRatePp: (next.winRate - base.winRate) * 100,
    hpLostPct: base.hpLostPerWin > 0 ? (next.hpLostPerWin / base.hpLostPerWin - 1) * 100 : 0,
    raidPct: base.raidDamage > 0 ? (next.raidDamage / base.raidDamage - 1) * 100 : 0,
    arenaPp: (next.arenaWinRate - base.arenaWinRate) * 100,
    arenaDrawPp: (next.arenaDrawRate - base.arenaDrawRate) * 100,
  };
}

/**
 * 실제로 쓰는 캐릭터만 잰다. 패시브는 장착이면 되고, 그 밖의 스킬은 패턴에 그 스킬 블록이 있어야 한다
 * (장착만 하고 패턴에 없으면 시전하지 않는다). 패턴이 비어 있으면 자동 순서가 장착 스킬을 쓰므로 장착으로 본다.
 */
/** 측정에 쓰는 대상 스킬. 계열이면 첫 단계다(12-10 측정과 같은 스킬). */
function measuredSkillId(kind: SkillSecretKind): V2SkillId {
  return skillSecretKindSkillIds(kind)[0];
}

/** 이 캐릭터가 실제로 쓰는 대상 스킬. 계열이면 쓰는 것 가운데 가장 높은 단계다. 안 쓰면 null. */
function usedTargetSkillId(player: Prepared, kind: SkillSecretKind): V2SkillId | null {
  return skillSecretKindSkillIds(kind).findLast((skillId) => usesSkill(player, skillId)) ?? null;
}

function usesSkill(player: Prepared, skillId: string): boolean {
  if (!player.skills.equipped.includes(skillId as never)) return false;
  if (V2_SKILLS[skillId as V2SkillId]?.category === "passive") return true;
  const blocks = player.skills.pattern?.blocks ?? [];
  return blocks.length === 0 || blocks.some((block) => block.action.kind === "skill" && block.action.skillId === skillId);
}

/** 앞쪽 몬스터 4종 한 판씩 펼친 기록에서 대상 스킬을 시전한 횟수. */
function probeCasts(player: Prepared, skills: V2SkillsState, skillId: string): number {
  let casts = 0;
  sampledMonsters(measureDifficulty(player)).slice(0, 4).forEach((entry, monsterIndex) => {
    const result = resolveBattle({ ...player.combat.player, hp: player.combat.maxHp, mp: player.combat.player.maxMp ?? 0 }, entry.monster, "측정", {
      pickAction: (state) => pickAutoAction(state, { rules: [], potions: {} }),
      potions: {},
      v2Skills: skills,
      depth: entry.difficulty,
      random: seededRandom(SEED + monsterIndex),
    });
    for (const line of result.finalState.log) {
      if ((line as { skillCast?: { skillId?: string } }).skillCast?.skillId === skillId) casts += 1;
    }
  });
  return casts;
}

/**
 * 운영 패턴이 대상 스킬을 한 번도 쓰지 않으면(앞 블록이 늘 먼저 걸림) 그 블록을 맨 앞으로 올린 패턴으로 잰다.
 * 룬 없음과 룬 있음이 같은 패턴을 쓰므로 폭은 룬 효과만이다. 패시브는 운영 그대로.
 */
function patternFor(player: Prepared, skillId: string): { skills: V2SkillsState; mode: string } {
  if (V2_SKILLS[skillId as V2SkillId]?.category === "passive") return { skills: player.skills, mode: "운영 패턴" };
  if (probeCasts(player, player.skills, skillId) > 0) return { skills: player.skills, mode: "운영 패턴" };
  const blocks = player.skills.pattern?.blocks ?? [];
  const index = blocks.findIndex((block) => block.action.kind === "skill" && block.action.skillId === skillId);
  if (index <= 0) return { skills: player.skills, mode: "운영 패턴(시전 없음)" };
  const moved = [blocks[index], ...blocks.slice(0, index), ...blocks.slice(index + 1)];
  const skills = { ...player.skills, pattern: { ...player.skills.pattern!, blocks: moved } };
  return { skills, mode: probeCasts(player, skills, skillId) > 0 ? "패턴 맨 앞" : "패턴 맨 앞(시전 없음)" };
}

function runPower(rows: readonly SnapshotRow[], outPath: string, only?: Set<string>): void {
  const players = preparePlayers(rows);
  console.log(`준비된 캐릭터 ${players.length}명 · 씨앗 ${SEED_SETS}벌 × (미개척지(자기 난이도, 상한 ${MAX_DIFFICULTY}) 몬스터 ${UNEXPLORED_MONSTERS}종 × ${UNEXPLORED_TRIALS}판 · 토벌 ${RAID_TRIALS}판 · 아레나 난이도가 가까운 상대 ${ARENA_OPPONENTS} × ${ARENA_TRIALS}판)`);
  const report: Record<string, unknown> = {};
  for (const kind of SKILL_SECRET_KINDS) {
    if (only && !only.has(kind.id)) continue;
    const users = players.filter((player) => usedTargetSkillId(player, kind) !== null);
    const picked: Prepared[] = [];
    for (const player of users) {
      if (picked.length >= TOP_PER_KIND) break;
      if (farmDifficulty(player) !== null) picked.push(player);
    }
    const perPlayer = picked.map((player, index) => {
      const opponents = players
        .filter((opponent) => opponent.key !== player.key)
        .sort((a, b) => Math.abs(a.difficulty - player.difficulty) - Math.abs(b.difficulty - player.difficulty) || b.rank - a.rank)
        .slice(0, ARENA_OPPONENTS);
      const { skills, mode } = patternFor(player, usedTargetSkillId(player, kind)!);
      const subject = { ...player, skills };
      const baseCombat = skills === player.skills ? player.combat : deriveWith(subject);
      const rows = variantsOf(kind).map((variant) => {
        const combat = variant.grade
          ? deriveWith(subject, secretsRawOf([{ kindId: kind.id, grade: variant.grade, value: variant.value! }]))
          : baseCombat;
        if (!combat) throw new Error(`derive 실패: ${kind.id}`);
        return { variant: variant.label, value: variant.value ?? null, summary: summarize(measure(subject, combat, opponents, index, variant.seedShift)) };
      });
      const base = rows[0].summary;
      // 패턴을 바꿔 잰 캐릭터는 지금 쓰는 빌드(운영 패턴, 룬 없음)와도 견준다. 그보다 약하면 룬이 힘을 키우지 않는다.
      const own = skills === player.skills ? null : summarize(measure(player, player.combat, opponents, index));
      return {
        player: `전투력 ${players.indexOf(player) + 1}위 · ${player.job} · 프리셋 난이도 ${player.difficulty}(측정 ${measureDifficulty(player)}) · ${mode}`,
        mode,
        rows: rows.map((row) => ({ ...row, gain: gainOf(base, row.summary), ...(own ? { vsOwn: gainOf(own, row.summary) } : {}) })),
      };
    });
    report[kind.id] = { name: kind.name, skillId: measuredSkillId(kind), users: users.length, perPlayer };
    const line = perPlayer
      .map((entry) =>
        `${entry.player}: ` +
        entry.rows
          .slice(1)
          .map((row) => `${row.variant}(${row.value}) 속도 ${row.gain.killSpeedPct.toFixed(1)}% 토벌 ${row.gain.raidPct.toFixed(1)}% 아레나 ${row.gain.arenaPp.toFixed(1)}%p 피해 ${row.gain.hpLostPct.toFixed(1)}%`)
          .join(" | "),
      )
      .join("\n    ");
    console.log(`${kind.name}(${kind.id}) 사용 ${users.length}명\n    ${line || "잴 수 있는 캐릭터 없음(사용자가 없거나 난이도 90에서도 80%를 못 이김)"}`);
    writeFileSync(outPath, JSON.stringify(report, null, 1));
  }
}

// ---- SP +3 (SP 열매 VII 세 개) ----

/**
 * sp: 상위 빌드에 SP 한도 +3을 주고, 그 SP로 새로 낄 수 있는 스킬(배웠지만 안 낀 것) 하나를 더했을 때의 변화를 잰다.
 * 패시브는 그대로 더하고, 액티브는 패턴 맨 앞과 맨 뒤(항상) 두 자리에 넣어 본다. 후보마다 같은 씨앗을 쓴다.
 * SECRETS_SP_TOP: 잴 캐릭터 수(기본 10). SECRETS_SP_DRY=1: 후보 수만 본다. SECRETS_SP_BONUS: 더할 SP(기본 3, 열매 한도 5개면 5).
 */
const SP_BONUS = Number(process.env.SECRETS_SP_BONUS ?? 3);
/**
 * SECRETS_SP_DISCOUNT=스킬id:n,스킬id:n — SP 비용을 n만큼 내린 스킬의 효과를 잰다. 그 스킬을 낀 캐릭터만 골라,
 * 내린 만큼 남는 SP로 새로 낄 수 있게 된 스킬(인하 전 한도로는 못 끼던 것) 하나를 더한다. 한도는 그대로 둔다.
 */
const SP_DISCOUNT = new Map(
  (process.env.SECRETS_SP_DISCOUNT ?? "").split(",").filter(Boolean).map((entry) => {
    const [skillId, amount] = entry.split(":");
    return [skillId, Number(amount)] as const;
  }),
);
function runSp(rows: readonly SnapshotRow[], outPath: string): void {
  const players = preparePlayers(rows);
  const picked = players
    .filter((player) => farmDifficulty(player) !== null)
    .filter((player) => SP_DISCOUNT.size === 0 || player.skills.equipped.some((skillId) => SP_DISCOUNT.has(skillId)))
    .slice(0, Number(process.env.SECRETS_SP_TOP ?? 10));
  const report: unknown[] = [];
  picked.forEach((player, index) => {
    const codexBonus = codexSpBonusFromRaw(player.saves["fishing-codex.v1"], player.saves["equipment-codex.v1"]);
    const unlockContext = jobUnlockContextFromSaves({
      farmRaw: player.saves["farm.v2"],
      cookingRaw: player.saves["cooking.v2"],
      woodcuttingRaw: player.saves["woodcutting-log.v1"],
      miningRaw: player.saves["mining-log.v1"],
      completedQuestIds: parseClaimed(player.saves["guide-quests.v2"]),
    });
    const budget = currentJobSpBudget(player.character, player.saves["proficiency.v2"], codexBonus.total, unlockContext);
    const equipped = player.skills.equipped;
    const used = resolveElementalResonanceLoadout({ learned: player.skills.learned, equipped }).spUsed;
    const freed = equipped.reduce((sum, skillId) => sum + (SP_DISCOUNT.get(skillId) ?? 0), 0);
    // 열매: 한도 +SP_BONUS에서만 낄 수 있는 것. 인하: 지금 한도로는 끼지만 인하 전(한도 - 남는 SP)에는 못 끼던 것.
    const ceiling = SP_DISCOUNT.size > 0 ? budget : budget + SP_BONUS;
    const floor = SP_DISCOUNT.size > 0 ? budget - freed : budget;
    const candidates = player.skills.learned.filter((skillId) => {
      const def = V2_SKILLS[skillId];
      if (!def || equipped.includes(skillId) || spCostOf(def) <= 0) return false;
      const next = sanitizeLoadout([...equipped, skillId], player.skills.learned, ceiling);
      // 기존 장착이 하나도 빠지지 않고 후보가 들어가야 한다. 지금 한도로도 낄 수 있는 스킬(안 끼기로 한 것)은 뺀다.
      if (!next.includes(skillId) || equipped.some((id) => !next.includes(id))) return false;
      return !sanitizeLoadout([...equipped, skillId], player.skills.learned, floor).includes(skillId);
    });
    const label = `전투력 ${players.indexOf(player) + 1}위 · ${player.job} · SP ${used}/${budget}${SP_DISCOUNT.size > 0 ? ` · 인하로 남는 SP ${freed}` : ""} · 후보 ${candidates.length}종`;
    if (process.env.SECRETS_SP_DRY) {
      console.log(`${label}: ${candidates.map((id) => `${V2_SKILLS[id].name}(${spCostOf(V2_SKILLS[id])})`).join(", ")}`);
      return;
    }
    const opponents = players
      .filter((opponent) => opponent.key !== player.key)
      .sort((a, b) => Math.abs(a.difficulty - player.difficulty) - Math.abs(b.difficulty - player.difficulty) || b.rank - a.rank)
      .slice(0, ARENA_OPPONENTS);
    const base = summarize(measure(player, player.combat, opponents, index));
    const results: { skill: string; cost: number; place: string; gain: ReturnType<typeof gainOf> }[] = [];
    for (const skillId of candidates) {
      const def = V2_SKILLS[skillId];
      const withSkill = [...equipped, skillId];
      const blocks = player.skills.pattern?.blocks ?? [];
      const block = { action: { kind: "skill" as const, skillId }, condition: { kind: "always" as const } };
      const variants: { place: string; skills: V2SkillsState }[] =
        def.category === "passive" || blocks.length === 0
          ? [{ place: def.category === "passive" ? "패시브" : "자동", skills: { ...player.skills, equipped: withSkill } }]
          : [
              { place: "패턴 맨 앞", skills: { ...player.skills, equipped: withSkill, pattern: { ...player.skills.pattern!, blocks: [block, ...blocks] } as V2SkillsState["pattern"] } },
              { place: "패턴 맨 뒤", skills: { ...player.skills, equipped: withSkill, pattern: { ...player.skills.pattern!, blocks: [...blocks, block] } as V2SkillsState["pattern"] } },
            ];
      for (const variant of variants) {
        const subject = { ...player, skills: variant.skills };
        const combat = deriveWith(subject);
        if (!combat) continue;
        results.push({ skill: def.name, cost: spCostOf(def), place: variant.place, gain: gainOf(base, summarize(measure(subject, combat, opponents, index))) });
      }
    }
    const best = (pick: (gain: ReturnType<typeof gainOf>) => number) =>
      results.reduce<(typeof results)[number] | null>((top, row) => (!top || pick(row.gain) > pick(top.gain) ? row : top), null);
    const kill = best((gain) => gain.killSpeedPct), raid = best((gain) => gain.raidPct), arena = best((gain) => gain.arenaPp);
    const show = (row: (typeof results)[number] | null, pick: (gain: ReturnType<typeof gainOf>) => number, unit: string) =>
      row ? `${row.skill}(${row.cost}, ${row.place}) ${pick(row.gain).toFixed(1)}${unit}` : "없음";
    console.log(`${label}\n    처치 속도 최고: ${show(kill, (g) => g.killSpeedPct, "%")} · 토벌 최고: ${show(raid, (g) => g.raidPct, "%")} · 아레나 최고: ${show(arena, (g) => g.arenaPp, "%p")}`);
    report.push({ player: label, base, results });
    writeFileSync(outPath, JSON.stringify(report, null, 1));
  });
}

// ---- HP 성장 단계가 사냥·탑에 주는 영향 ----

/**
 * hp: 상위 빌드의 최대 HP에 배율(SECRETS_HP_MULTS, 기본 1,1.065,1.108)을 걸고
 * 미개척지(자기 난이도, 상한 120) 승률·처치 행동 수·받은 피해, 토벌전 피해, 숙련의 탑 도달 층을 잰다.
 * 탑 도달 층: 층마다 세 판 가운데 두 판을 이기면 통과로 보고, 처음 막히는 층의 앞 층이다.
 */
function runHp(rows: readonly SnapshotRow[], outPath: string): void {
  const players = preparePlayers(rows);
  const picked = players.filter((player) => farmDifficulty(player) !== null).slice(0, Number(process.env.SECRETS_HP_TOP ?? 24));
  const mults = (process.env.SECRETS_HP_MULTS ?? "1,1.065,1.108").split(",").map(Number);
  const towerFloor = (player: Prepared, combat: Prepared["combat"], index: number): number => {
    const best = Number((player.saves["mastery-tower.v1"] as { lifetimeBestFloor?: number } | undefined)?.lifetimeBestFloor ?? 0);
    let floor = Math.max(1, best - 20);
    for (; floor <= MASTERY_TOWER_MAX_FLOOR; floor += 1) {
      let wins = 0;
      for (let trial = 0; trial < 3; trial += 1) {
        const battle = resolveBattle(
          { ...combat.player, hp: combat.maxHp, mp: combat.player.maxMp ?? 0 },
          masteryTowerGuardianForFloor(floor),
          "측정",
          {
            pickAction: (state) => pickAutoAction(state, { rules: [], potions: {} }),
            potions: {}, v2Skills: player.skills, maxTurns: 80, logMode: "summary",
            random: seededRandom(SEED + index * 100_000 + floor * 10 + trial),
          },
        );
        if (battle.outcome === "win") wins += 1;
      }
      if (wins < 2) break;
    }
    return floor - 1;
  };
  const report = picked.map((player, index) => {
    const rowsOut = mults.map((mult) => {
      const maxHp = Math.floor(player.combat.maxHp * mult);
      const combat = { ...player.combat, maxHp, player: { ...player.combat.player, maxHp, hp: maxHp } } as Prepared["combat"];
      const summary = summarize(measure(player, combat, [], index));
      return { mult, winRate: summary.winRate, turnsPerWin: summary.turnsPerWin, hpLostPerWin: summary.hpLostPerWin, raidDamage: summary.raidDamage, tower: towerFloor(player, combat, index) };
    });
    console.log(`전투력 ${players.indexOf(player) + 1}위 · ${player.job} · 난이도 ${measureDifficulty(player)}: ` +
      rowsOut.map((row) => `×${row.mult} 승률 ${(row.winRate * 100).toFixed(1)}% 행동 ${row.turnsPerWin.toFixed(1)} 받은 피해 ${(row.hpLostPerWin * 100).toFixed(1)}% 토벌 ${Math.round(row.raidDamage)} 탑 ${row.tower}층`).join(" | "));
    return { player: players.indexOf(player) + 1, job: player.job, rows: rowsOut };
  });
  writeFileSync(outPath, JSON.stringify(report, null, 1));
  const mean = (pick: (row: (typeof report)[number]["rows"][number]) => number, at: number) =>
    report.reduce((sum, entry) => sum + pick(entry.rows[at]), 0) / Math.max(1, report.length);
  mults.forEach((mult, at) => {
    console.log(`[평균 ${report.length}명] ×${mult}: 승률 ${(mean((row) => row.winRate, at) * 100).toFixed(2)}% · 행동 ${mean((row) => row.turnsPerWin, at).toFixed(2)} · 받은 피해 ${(mean((row) => row.hpLostPerWin, at) * 100).toFixed(2)}% · 토벌 ${Math.round(mean((row) => row.raidDamage, at))} · 탑 ${mean((row) => row.tower, at).toFixed(2)}층 (오른 계정 ${report.filter((entry) => entry.rows[at].tower > entry.rows[0].tower).length}명)`);
  });
}

// ---- 드롭 속도 ----

const DAILY_WINS = { p25: 3_900, p50: 7_700, p75: 13_900, p90: 19_300 } as const;

function topPoolShare(saves: SaveMap): { poolId: UnexploredPoolId; share: number } | null {
  const effects = activePresetEffects(saves);
  const shares = unexploredEncounterShares(effects.encounterSelections, { baseMinShare: effects.baseMinShare });
  let best: { poolId: UnexploredPoolId; share: number } | null = null;
  for (const entry of shares) {
    if (entry.kind === "pool" && (!best || entry.share > best.share)) best = { poolId: entry.poolId, share: entry.share };
  }
  return best;
}

function rollGrade(random: () => number): SkillSecretGrade {
  const total = SKILL_SECRET_GRADES.reduce((sum, grade) => sum + SKILL_SECRET_GRADE_WEIGHTS[grade], 0);
  let point = random() * total;
  for (const grade of SKILL_SECRET_GRADES) {
    point -= SKILL_SECRET_GRADE_WEIGHTS[grade];
    if (point < 0) return grade;
  }
  return "low";
}

/**
 * 한 사람(노드 1개, 그 무리 비중 share%)이 하루 wins판 이길 때 목표까지 걸리는 날 수.
 * 전략: 원하는 종류만 남기고 나머지는 분해, 조각이 차면 원하는 종류 상급을 제작한다. 합성은 하지 않는다.
 */
function daysToGoal(args: {
  wins: number;
  share: number;
  goal: "anyHighInPool" | "wantedHigh" | "threeWantedHigh";
  random: () => number;
  maxDays?: number;
}): number {
  const perDay = (args.wins * args.share) / 100;
  let fragments = 0;
  let wanted = 0;
  const need = args.goal === "threeWantedHigh" ? 3 : 1;
  for (let day = 1; day <= (args.maxDays ?? 2_000); day += 1) {
    // 하루 드롭 수는 이항 분포를 푸아송으로 근사한다.
    let drops = 0;
    const threshold = Math.exp(-perDay * SKILL_SECRET_DROP_CHANCE);
    let product = args.random();
    while (product > threshold) {
      drops += 1;
      product *= args.random();
    }
    for (let index = 0; index < drops; index += 1) {
      const grade = rollGrade(args.random);
      const highOrBetter = grade === "high" || grade === "apex";
      if (args.goal === "anyHighInPool" && highOrBetter) return day;
      // 세 칸 목표는 세 종류가 다른 무리일 수 있어 드롭으로는 첫 종류(노드 무리)만 노린다.
      const isWantedKind = args.random() < 1 / 3;
      if (highOrBetter && isWantedKind && wanted < (args.goal === "threeWantedHigh" ? 1 : need)) {
        wanted += 1;
      } else {
        fragments += SKILL_SECRET_DISMANTLE_FRAGMENTS[grade];
      }
    }
    while (fragments >= SKILL_SECRET_CRAFT_FRAGMENTS.high && wanted < need) {
      fragments -= SKILL_SECRET_CRAFT_FRAGMENTS.high;
      wanted += 1;
    }
    if (wanted >= need) return day;
  }
  return Number.POSITIVE_INFINITY;
}

function quantile(values: readonly number[], ratio: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * ratio))] ?? 0;
}

/** 측정 중 후보 수치를 바꿔 보는 환경 변수(SECRETS_CRAFT_HIGH, SECRETS_APEX_WEIGHT). 코드 상수는 그대로다. */
function applyDropOverrides(): void {
  const craftHigh = Number(process.env.SECRETS_CRAFT_HIGH);
  if (craftHigh > 0) (SKILL_SECRET_CRAFT_FRAGMENTS as Record<SkillSecretGrade, number>).high = craftHigh;
  const apexWeight = Number(process.env.SECRETS_APEX_WEIGHT);
  if (apexWeight > 0) (SKILL_SECRET_GRADE_WEIGHTS as Record<SkillSecretGrade, number>).apex = apexWeight;
}

function runDrops(rows: readonly SnapshotRow[], outPath: string): void {
  applyDropOverrides();
  const random = seededRandom(SEED);
  const shares = rows.map((row) => topPoolShare(row.saves)).filter((entry): entry is NonNullable<typeof entry> => entry !== null);
  const shareValues = shares.map((entry) => entry.share);
  const medianShare = quantile(shareValues, 0.5);
  const report: Record<string, unknown> = {
    activeAccounts: rows.length,
    accountsWithPoolFocus: shares.length,
    topPoolShare: { p25: quantile(shareValues, 0.25), p50: medianShare, p75: quantile(shareValues, 0.75) },
    dropChance: SKILL_SECRET_DROP_CHANCE,
  };
  const goals = ["anyHighInPool", "wantedHigh", "threeWantedHigh"] as const;
  const byWins: Record<string, unknown> = {};
  for (const [label, wins] of Object.entries(DAILY_WINS)) {
    const perDay = (wins * medianShare) / 100 * SKILL_SECRET_DROP_CHANCE;
    const goalDays: Record<string, number> = {};
    for (const goal of goals) {
      const days = Array.from({ length: 400 }, () => daysToGoal({ wins, share: medianShare, goal, random }));
      goalDays[goal] = quantile(days, 0.5);
    }
    byWins[label] = { wins, secretsPerDay: Number(perDay.toFixed(2)), medianDays: goalDays };
  }
  report.byDailyWins = byWins;
  // 서버 전체 극의: 노드를 찍을 수 있는 고참(포인트 상한 계정 93명, 5.3절)이 모두 찍었다고 보고, 하루 승수는 사분위 고르게.
  const veterans = 93;
  const apexShare = SKILL_SECRET_GRADE_WEIGHTS.apex / SKILL_SECRET_GRADES.reduce((sum, grade) => sum + SKILL_SECRET_GRADE_WEIGHTS[grade], 0);
  const meanWins = (DAILY_WINS.p25 + DAILY_WINS.p50 + DAILY_WINS.p75 + DAILY_WINS.p90) / 4;
  const dropsPerMonth = veterans * meanWins * (medianShare / 100) * SKILL_SECRET_DROP_CHANCE * 30;
  const highPerMonth = dropsPerMonth * (SKILL_SECRET_GRADE_WEIGHTS.high / SKILL_SECRET_GRADES.reduce((sum, grade) => sum + SKILL_SECRET_GRADE_WEIGHTS[grade], 0));
  report.serverApexPerMonth = {
    fromDrops: Number((dropsPerMonth * apexShare).toFixed(2)),
    fromMergeIfAllHighMerged: Number(((highPerMonth / 3) * SKILL_SECRET_MERGE_SUCCESS.high).toFixed(2)),
    dropsPerMonth: Math.round(dropsPerMonth),
  };
  // 특화 재료 재고와 골드(소지+은행).
  const gold = rows.map((row) => {
    const character = row.saves["character.v2"] as { gold?: unknown; bankedGold?: unknown } | undefined;
    return (Number(character?.gold) || 0) + (Number(character?.bankedGold) || 0);
  });
  report.goldPlusBank = { p25: quantile(gold, 0.25), p50: quantile(gold, 0.5), p75: quantile(gold, 0.75), p90: quantile(gold, 0.9) };
  const materials: Record<string, unknown> = {};
  for (const poolId of UNEXPLORED_POOL_IDS) {
    const materialId = UNEXPLORED_POOL_BY_ID[poolId].materialId;
    const counts = rows.map((row) => {
      const character = row.saves["character.v2"] as { materials?: Record<string, unknown> } | undefined;
      return Number(character?.materials?.[materialId]) || 0;
    });
    materials[poolId] = {
      materialId,
      holdersAtLeast10: counts.filter((count) => count >= 10).length,
      p50: quantile(counts, 0.5),
      p90: quantile(counts, 0.9),
      focusAccounts: shares.filter((entry) => entry.poolId === poolId).length,
    };
  }
  report.specialtyMaterials = materials;
  report.constants = { craftHigh: SKILL_SECRET_CRAFT_FRAGMENTS.high, apexWeight: SKILL_SECRET_GRADE_WEIGHTS.apex };
  writeFileSync(outPath, JSON.stringify(report, null, 1));
  console.log(JSON.stringify({ byDailyWins: report.byDailyWins, serverApexPerMonth: report.serverApexPerMonth, constants: report.constants }));
}

// ---- 가지와 탐색 숙련 (완성판 설계 7.2·7.3) ----

/** 쓰는 프리셋의 무리 비중(%)을 큰 순서로. 무리를 만나지 않는 프리셋이면 빈 배열. */
function poolSharesOf(saves: SaveMap): number[] {
  const effects = activePresetEffects(saves);
  return unexploredEncounterShares(effects.encounterSelections, { baseMinShare: effects.baseMinShare })
    .filter((entry) => entry.kind === "pool" && entry.share > 0)
    .map((entry) => entry.share)
    .sort((x, y) => y - x);
}

function poisson(mean: number, random: () => number): number {
  if (mean <= 0) return 0;
  const threshold = Math.exp(-mean);
  let count = 0;
  let product = random();
  while (product > threshold) {
    count += 1;
    product *= random();
  }
  return count;
}

function rollGradeWith(random: () => number, refined: boolean): SkillSecretGrade {
  const total = SKILL_SECRET_GRADES.reduce((sum, grade) => sum + skillSecretGradeWeight(grade, refined), 0);
  let point = random() * total;
  for (const grade of SKILL_SECRET_GRADES) {
    point -= skillSecretGradeWeight(grade, refined);
    if (point < 0) return grade;
  }
  return "low";
}

/** k번째 추가 포인트에 드는 숙련. 후보를 SECRETS_MASTERY_BASE·SECRETS_MASTERY_STEP으로 바꿔 본다(코드 상수는 2 + 3k). */
const MASTERY_BASE = Number(process.env.SECRETS_MASTERY_BASE ?? 2);
const MASTERY_STEP = Number(process.env.SECRETS_MASTERY_STEP ?? 3);
const BRANCH_KINDS_PER_POOL = 20;

function pointsForMastery(mastery: number): number {
  let left = mastery;
  let points = SECRET_START_POINTS;
  while (points < SECRET_BRANCH_POINT_CAP) {
    const need = MASTERY_BASE + MASTERY_STEP * (points - SECRET_START_POINTS + 1);
    if (left < need) break;
    left -= need;
    points += 1;
  }
  return points;
}

type BranchPlan = "tall" | "wide";

/**
 * 포인트를 쓰는 순서. 칸은 [무리 순번, 종류]다.
 * tall: 비중이 큰 무리부터 네 칸을 다 찍고 다음 무리로. wide: 만나는 무리의 탐색을 먼저 다 찍고 나머지를 찍는다.
 */
function branchOrder(plan: BranchPlan, pools: number): Array<[number, "search" | "target" | "refine" | "salvage"]> {
  const order: Array<[number, "search" | "target" | "refine" | "salvage"]> = [[0, "search"], [0, "target"]];
  if (plan === "wide") {
    for (let pool = 1; pool < pools; pool += 1) order.push([pool, "search"]);
    for (let pool = 0; pool < 12; pool += 1) {
      if (pool >= pools) order.push([pool, "search"]);
      if (pool > 0) order.push([pool, "target"]);
      order.push([pool, "refine"], [pool, "salvage"]);
    }
  } else {
    order.push([0, "refine"], [0, "salvage"]);
    for (let pool = 1; pool < 12; pool += 1) order.push([pool, "search"], [pool, "target"], [pool, "refine"], [pool, "salvage"]);
  }
  return order;
}

type BranchRun = {
  /** 포인트가 처음 그 수에 닿은 날. */
  pointDay: Record<number, number>;
  pointsAt: Record<number, number>;
  dropsPerDay: number;
  firstHighDay: number;
  wantedHighDay: number;
  threeWantedHighDay: number;
  fragmentsPerDay: number;
};

/**
 * 한 사람을 days일 굴린다. 첫 무리의 표적 스킬에서 원하는 종류 하나를 노리고(표적이면 표적 몫의 절반 + 나머지의 1/종류 수),
 * 쓸 룬만 남기고 나머지는 분해해 조각으로 원하는 종류 상급을 만든다(12-10 측정과 같은 전략). useBranch가 false면
 * 탐색과 표적만 찍은 채로 둔다(7.3의 기준 상태).
 */
function simulateBranch(args: { wins: number; shares: readonly number[]; plan: BranchPlan; useBranch: boolean; days: number; random: () => number }): BranchRun {
  const { wins, shares, random } = args;
  const order = branchOrder(args.plan, shares.length);
  const has = Array.from({ length: 12 }, () => ({ search: false, target: false, refine: false, salvage: false }));
  let spent = 0;
  let mastery = 0;
  let drops = 0;
  let fragments = 0;
  let fragmentsEarned = 0;
  let wanted = 0;
  const run: BranchRun = { pointDay: {}, pointsAt: {}, dropsPerDay: 0, firstHighDay: Infinity, wantedHighDay: Infinity, threeWantedHighDay: Infinity, fragmentsPerDay: 0 };
  const allocate = () => {
    const points = args.useBranch ? pointsForMastery(mastery) : SECRET_START_POINTS;
    while (spent < points && spent < order.length) {
      const [pool, kind] = order[spent];
      has[pool][kind] = true;
      spent += 1;
    }
    return pointsForMastery(mastery);
  };
  allocate();
  for (let day = 1; day <= args.days; day += 1) {
    for (let pool = 0; pool < shares.length; pool += 1) {
      if (!has[pool].search) continue;
      const count = poisson(((wins * shares[pool]) / 100) * SKILL_SECRET_DROP_CHANCE, random);
      for (let index = 0; index < count; index += 1) {
        drops += 1;
        const grade = rollGradeWith(random, has[pool].refine);
        mastery += SECRET_MASTERY_SCORE[grade];
        const highOrBetter = grade === "high" || grade === "apex";
        if (pool === 0 && highOrBetter && run.firstHighDay === Infinity) run.firstHighDay = day;
        const wantedChance = pool !== 0
          ? 0
          : has[0].target
            ? SECRET_TARGET_SHARE / 2 + (1 - SECRET_TARGET_SHARE) / BRANCH_KINDS_PER_POOL
            : 1 / BRANCH_KINDS_PER_POOL;
        if (highOrBetter && wanted < 1 && random() < wantedChance) {
          wanted += 1;
        } else {
          const gained = SKILL_SECRET_DISMANTLE_FRAGMENTS[grade] * (has[pool].salvage ? 1 + SECRET_SALVAGE_BONUS : 1);
          fragments += gained;
          fragmentsEarned += gained;
        }
      }
    }
    while (fragments >= SKILL_SECRET_CRAFT_FRAGMENTS.high && wanted < 3) {
      fragments -= SKILL_SECRET_CRAFT_FRAGMENTS.high;
      wanted += 1;
    }
    if (wanted >= 1 && run.wantedHighDay === Infinity) run.wantedHighDay = day;
    if (wanted >= 3 && run.threeWantedHighDay === Infinity) run.threeWantedHighDay = day;
    const points = allocate();
    for (const mark of [5, 10, 20, 30, 48]) if (points >= mark && run.pointDay[mark] === undefined) run.pointDay[mark] = day;
    if (day === 7 || day === 30 || day === 90 || day === 180 || day === 365) run.pointsAt[day] = points;
  }
  run.dropsPerDay = drops / args.days;
  run.fragmentsPerDay = fragmentsEarned / args.days;
  return run;
}

function runBranch(rows: readonly SnapshotRow[], outPath: string): void {
  applyDropOverrides();
  const random = seededRandom(SEED);
  const vectors = rows.map((row) => poolSharesOf(row.saves)).filter((shares) => shares.length > 0);
  const median = (index: number) => quantile(vectors.map((shares) => shares[index] ?? 0), 0.5);
  // 중앙 고참의 무리 비중: 순번마다 중앙값. 0이 되는 순번부터는 만나지 않는 무리다.
  const medianShares = Array.from({ length: 12 }, (_, index) => median(index)).filter((share) => share > 0);
  const report: Record<string, unknown> = {
    accountsWithPoolFocus: vectors.length,
    poolsMet: { p25: quantile(vectors.map((shares) => shares.length), 0.25), p50: quantile(vectors.map((shares) => shares.length), 0.5), p75: quantile(vectors.map((shares) => shares.length), 0.75) },
    medianShares,
    totalShare: { p25: quantile(vectors.map((shares) => shares.reduce((sum, share) => sum + share, 0)), 0.25), p50: quantile(vectors.map((shares) => shares.reduce((sum, share) => sum + share, 0)), 0.5), p75: quantile(vectors.map((shares) => shares.reduce((sum, share) => sum + share, 0)), 0.75) },
    constants: { masteryBase: MASTERY_BASE, masteryStep: MASTERY_STEP, targetShare: SECRET_TARGET_SHARE, refine: SECRET_REFINE_WEIGHT_MULT, salvage: SECRET_SALVAGE_BONUS, craftHigh: SKILL_SECRET_CRAFT_FRAGMENTS.high },
  };
  const RUNS = 300;
  const finite = (values: number[]) => values.map((value) => (Number.isFinite(value) ? value : 99_999));
  const summarizeRuns = (runs: BranchRun[]) => ({
    dropsPerDay: Number((runs.reduce((sum, run) => sum + run.dropsPerDay, 0) / runs.length).toFixed(2)),
    fragmentsPerDay: Number((runs.reduce((sum, run) => sum + run.fragmentsPerDay, 0) / runs.length).toFixed(1)),
    pointsAt: Object.fromEntries([7, 30, 90, 180, 365].map((day) => [day, quantile(runs.map((run) => run.pointsAt[day] ?? 0), 0.5)])),
    pointDay: Object.fromEntries([5, 10, 20, 30, 48].map((mark) => [mark, quantile(finite(runs.map((run) => run.pointDay[mark] ?? Infinity)), 0.5)])),
    firstHighDay: quantile(finite(runs.map((run) => run.firstHighDay)), 0.5),
    wantedHighDay: quantile(finite(runs.map((run) => run.wantedHighDay)), 0.5),
    threeWantedHighDay: quantile(finite(runs.map((run) => run.threeWantedHighDay)), 0.5),
  });
  const table: Record<string, unknown> = {};
  for (const [label, wins] of Object.entries(DAILY_WINS)) {
    const cell: Record<string, unknown> = {};
    for (const [name, plan, useBranch] of [["기준(탐색+표적만)", "tall", false], ["한 무리부터", "tall", true], ["탐색 먼저", "wide", true]] as const) {
      cell[name] = summarizeRuns(Array.from({ length: RUNS }, () => simulateBranch({ wins, shares: medianShares, plan, useBranch, days: 1_500, random })));
    }
    table[label] = { wins, ...cell };
  }
  report.medianVeteran = table;
  // 실제 계정마다(무리 비중은 자기 프리셋, 하루 승수는 사분위를 고르게) 굴린 분포.
  const winsCycle = Object.values(DAILY_WINS);
  const population = vectors.map((shares, index) => simulateBranch({ wins: winsCycle[index % winsCycle.length], shares, plan: "wide", useBranch: true, days: 1_500, random }));
  report.population = {
    pointsAt: Object.fromEntries([7, 30, 90, 180, 365].map((day) => [day, {
      p25: quantile(population.map((run) => run.pointsAt[day] ?? 0), 0.25),
      p50: quantile(population.map((run) => run.pointsAt[day] ?? 0), 0.5),
      p75: quantile(population.map((run) => run.pointsAt[day] ?? 0), 0.75),
    }])),
    pointDay: Object.fromEntries([5, 10, 20, 30, 48].map((mark) => [mark, {
      p25: quantile(finite(population.map((run) => run.pointDay[mark] ?? Infinity)), 0.25),
      p50: quantile(finite(population.map((run) => run.pointDay[mark] ?? Infinity)), 0.5),
      p75: quantile(finite(population.map((run) => run.pointDay[mark] ?? Infinity)), 0.75),
    }])),
    dropsPerDay: { p25: quantile(population.map((run) => run.dropsPerDay), 0.25), p50: quantile(population.map((run) => run.dropsPerDay), 0.5), p75: quantile(population.map((run) => run.dropsPerDay), 0.75) },
    wantedHighDay: quantile(finite(population.map((run) => run.wantedHighDay)), 0.5),
    threeWantedHighDay: quantile(finite(population.map((run) => run.threeWantedHighDay)), 0.5),
  };
  // 서버 전체 극의(드롭): 계정마다 탐색 먼저 계획으로 한 달.
  const apexWeight = (refined: boolean) => skillSecretGradeWeight("apex", refined) / SKILL_SECRET_GRADES.reduce((sum, grade) => sum + skillSecretGradeWeight(grade, refined), 0);
  const monthlyDrops = population.reduce((sum, run) => sum + run.dropsPerDay * 30, 0);
  if (process.env.SECRETS_BRIEF) {
    const pop = report.population as { pointsAt: Record<number, { p50: number }>; pointDay: Record<number, { p25: number; p50: number; p75: number }> };
    const med = (table.p50 as Record<string, { pointsAt: Record<number, number>; pointDay: Record<number, number> }>)["탐색 먼저"];
    console.log(`need = ${MASTERY_BASE} + ${MASTERY_STEP}k | 실제 계정 중앙: 7일 ${pop.pointsAt[7].p50} · 30일 ${pop.pointsAt[30].p50} · 90일 ${pop.pointsAt[90].p50} · 180일 ${pop.pointsAt[180].p50} · 365일 ${pop.pointsAt[365].p50} · 48까지 ${pop.pointDay[48].p25}/${pop.pointDay[48].p50}/${pop.pointDay[48].p75}일 | 중앙 비중: 7일 ${med.pointsAt[7]} · 30일 ${med.pointsAt[30]} · 90일 ${med.pointsAt[90]} · 48까지 ${med.pointDay[48]}일`);
    return;
  }
  // 가지를 찍지 않은 첫 상태(탐색 1개)의 서버 합계와, 조각·합성으로 극의를 만드는 길의 상한(모든 조각·상급을 극의에 넣을 때).
  const baseline = vectors.map((shares, index) => simulateBranch({ wins: winsCycle[index % winsCycle.length], shares, plan: "tall", useBranch: false, days: 1_500, random }));
  const baselineDrops = baseline.reduce((sum, run) => sum + run.dropsPerDay * 30, 0);
  const highShare = (refined: boolean) => skillSecretGradeWeight("high", refined) / SKILL_SECRET_GRADES.reduce((sum, grade) => sum + skillSecretGradeWeight(grade, refined), 0);
  const monthlyFragments = (runs: readonly BranchRun[]) => runs.reduce((sum, run) => sum + run.fragmentsPerDay * 30, 0);
  report.serverApexPerMonth = {
    dropsPerMonth: Math.round(monthlyDrops),
    plain: Number((monthlyDrops * apexWeight(false)).toFixed(2)),
    allRefined: Number((monthlyDrops * apexWeight(true)).toFixed(2)),
    startState: { dropsPerMonth: Math.round(baselineDrops), apex: Number((baselineDrops * apexWeight(false)).toFixed(2)) },
    craftIfAllFragments: { start: Number((monthlyFragments(baseline) / SKILL_SECRET_CRAFT_FRAGMENTS.apex).toFixed(2)), full: Number((monthlyFragments(population) / SKILL_SECRET_CRAFT_FRAGMENTS.apex).toFixed(2)) },
    mergeIfAllHighMerged: { start: Number(((baselineDrops * highShare(false)) / 3 * SKILL_SECRET_MERGE_SUCCESS.high).toFixed(2)), full: Number(((monthlyDrops * highShare(true)) / 3 * SKILL_SECRET_MERGE_SUCCESS.high).toFixed(2)) },
    fragmentsPerDay: { p25: quantile(population.map((run) => run.fragmentsPerDay), 0.25), p50: quantile(population.map((run) => run.fragmentsPerDay), 0.5), p75: quantile(population.map((run) => run.fragmentsPerDay), 0.75), p90: quantile(population.map((run) => run.fragmentsPerDay), 0.9) },
  };
  writeFileSync(outPath, JSON.stringify(report, null, 1));
  console.log(JSON.stringify(report, null, 1));
}

/**
 * 한 종류를 한 판씩 펼쳐 본다: 측정 1위 사용자가 첫 몬스터와 싸운 기록에서 대상 스킬 시전 수, 룬 기록 줄 수,
 * 행동 수를 "없음"과 "극의 최댓값"으로 비교한다. 효과가 0으로 나온 종류가 정말 안 걸리는지 확인용.
 */
function runTrace(rows: readonly SnapshotRow[], kindId: string): void {
  const players = preparePlayers(rows);
  const kind = SKILL_SECRET_KINDS.find((entry) => entry.id === kindId);
  if (!kind) throw new Error(`종류 없음: ${kindId}`);
  const skillName = skillSecretKindTargetName(kind);
  const apex = variantsOf(kind).at(-1)!;
  for (const player of players.filter((entry) => usesSkill(entry, measuredSkillId(kind)) && farmDifficulty(entry) !== null).slice(0, TOP_PER_KIND)) {
    const withSecret = deriveWith(player, secretsRawOf([{ kindId: kind.id, grade: "apex", value: apex.value! }]))!;
    const monsters = sampledMonsters(measureDifficulty(player)).slice(0, 4);
    if (process.env.SECRETS_TRACE_PATTERN) console.log(JSON.stringify(player.skills.pattern?.blocks ?? []));
    // SECRETS_TRACE_UNEQUIP=스킬 id: 그 스킬을 장착에서 뺀 경우를 함께 본다(룬의 효과가 "스킬을 빼는 것"과 같은지 확인용).
    const unequipId = process.env.SECRETS_TRACE_UNEQUIP;
    const bareSkills = unequipId ? { ...player.skills, equipped: player.skills.equipped.filter((id) => id !== unequipId) } : null;
    const bare = bareSkills ? deriveWith({ ...player, skills: bareSkills }) : null;
    const cases: [string, typeof player.combat, V2SkillsState][] = [["없음", player.combat, player.skills], ["극의", withSecret, player.skills]];
    if (bare && bareSkills) cases.push(["스킬 뺌", bare, bareSkills]);
    for (const [label, combat, skills] of cases) {
      const parts = monsters.map((entry, monsterIndex) => {
        const result = resolveBattle({ ...combat.player, hp: combat.maxHp, mp: combat.player.maxMp ?? 0 }, entry.monster, "측정", {
          pickAction: (state) => pickAutoAction(state, { rules: [], potions: {} }),
          potions: {},
          v2Skills: skills,
          depth: entry.difficulty,
          random: seededRandom(SEED + monsterIndex),
        });
        const texts = result.finalState.log.map((line) => JSON.stringify(line));
        if (process.env.SECRETS_TRACE_DUMP && monsterIndex === Number(process.env.SECRETS_TRACE_DUMP)) console.log((process.env.SECRETS_TRACE_GREP ? texts.map((text, index) => `${index} ${text}`).filter((text) => text.includes(process.env.SECRETS_TRACE_GREP!)) : texts.slice(0, 40)).join("\n"));
        return `${result.outcome}/${result.turns}행동/시전 ${texts.filter((text) => text.includes(skillName)).length}/룬 ${texts.filter((text) => text.includes("룬")).length}`;
      });
      console.log(`${player.job} 난이도 ${measureDifficulty(player)} ${label}: ${parts.join(" · ")}`);
    }
  }
}

/**
 * 세 칸 합: 상위 캐릭터 COMBO_PLAYERS명에게 그 캐릭터가 쓰는 스킬의 룬 셋을 극의 최댓값으로 함께 끼워 잰다.
 * 고르는 순서는 우선순위 목록(단일 측정에서 폭이 컸던 순서, 목록에 없는 종류는 쓰지 않음) → 목록이 없으면 종류표 순서. 대상 스킬은 서로 달라야 한다.
 */
/** 순서대로 훑어, 이 캐릭터가 실제로 쓰는 스킬의 룬을 대상이 겹치지 않게 세 개까지 고른다. */
function comboKindsFor(player: Prepared, order: readonly string[]): SkillSecretKind[] {
  const chosen: SkillSecretKind[] = [];
  for (const id of order) {
    const kind = SKILL_SECRET_KINDS.find((entry) => entry.id === id)!;
    if (chosen.length >= 3 || chosen.some((entry) => entry.targetId === kind.targetId)) continue;
    if (usesSkill(player, measuredSkillId(kind)) && (V2_SKILLS[measuredSkillId(kind)]?.category === "passive" || probeCasts(player, player.skills, measuredSkillId(kind)) > 0)) chosen.push(kind);
  }
  return chosen;
}

/**
 * inject: 캐릭터마다 세 칸을 채운 룬 저장(`skill-secrets.v1`)을 넣은 스냅숏 사본을 쓴다(보스 시뮬 입력용, `{ user_id, saves }` 배열).
 * 고르는 순서는 combo와 같다. SECRETS_INJECT_GRADE=low|mid|high|apex(기본 apex): 하급은 최솟값, 나머지는 그 등급 최댓값.
 */
function runInject(rows: readonly SnapshotRow[], outPath: string, priority: readonly string[]): void {
  const order = priority.length > 0 ? [...priority] : SKILL_SECRET_KINDS.map((kind) => kind.id);
  const grade = (process.env.SECRETS_INJECT_GRADE ?? "apex") as SkillSecretGrade;
  const byKey = new Map(preparePlayers(rows).map((player) => [player.key, player]));
  let filled = 0;
  const out = rows.map((row) => {
    const player = byKey.get(row.key);
    const chosen = player ? comboKindsFor(player, order) : [];
    if (chosen.length === 3) filled += 1;
    const secrets = chosen.map((kind) => ({ kindId: kind.id, grade, value: grade === "low" ? kind.ranges.low[0] : kind.ranges[grade][1] }));
    return { user_id: row.key, saves: chosen.length > 0 ? { ...row.saves, [SKILL_SECRETS_SAVE_KEY]: secretsRawOf(secrets) } : row.saves };
  });
  writeFileSync(outPath, JSON.stringify(out));
  console.log(`${rows.length}명 가운데 세 칸을 채운 캐릭터 ${filled}명 · 등급 ${SKILL_SECRET_GRADE_LABEL[grade]}`);
}

function runCombo(rows: readonly SnapshotRow[], outPath: string, priority: readonly string[]): void {
  const players = preparePlayers(rows);
  const order = priority.length > 0 ? [...priority] : SKILL_SECRET_KINDS.map((kind) => kind.id);
  const picked = players.filter((player) => farmDifficulty(player) !== null).slice(0, Number(process.env.SECRETS_COMBO_PLAYERS ?? 5));
  // SECRETS_COMBO_MAP=파일: { "전투력 N위 · 직업": [종류 id, …] } 캐릭터마다 단일 측정에서 폭이 컸던 순서. 없는 캐릭터는 공용 순서를 쓴다.
  const ownOrder: Record<string, string[]> = process.env.SECRETS_COMBO_MAP ? JSON.parse(readFileSync(process.env.SECRETS_COMBO_MAP, "utf8")) : {};
  // SECRETS_COMBO_RANGE=a-b: 고른 캐릭터 가운데 a번째부터 b번째(0부터, b 포함)만 잰다. 여러 프로세스로 나눠 돌릴 때 쓴다(씨앗은 원래 순번 그대로).
  const [rangeFrom, rangeTo] = (process.env.SECRETS_COMBO_RANGE ?? "").split("-").map(Number);
  const inRange = (index: number) => !process.env.SECRETS_COMBO_RANGE || (index >= rangeFrom && index <= rangeTo);
  const report = picked.map((player, index) => ({ player, index })).filter(({ index }) => inRange(index)).map(({ player, index }) => {
    const own = ownOrder[`전투력 ${players.indexOf(player) + 1}위 · ${player.job}`];
    const chosen = comboKindsFor(player, own ? [...own, ...order.filter((entry) => !own.includes(entry))] : order);
    const opponents = players
      .filter((opponent) => opponent.key !== player.key)
      .sort((a, b) => Math.abs(a.difficulty - player.difficulty) - Math.abs(b.difficulty - player.difficulty) || b.rank - a.rank)
      .slice(0, ARENA_OPPONENTS);
    const secrets = chosen.map((kind) => ({ kindId: kind.id, grade: "apex" as const, value: variantsOf(kind).at(-1)!.value! }));
    const base = summarize(measure(player, player.combat, opponents, index));
    const control = summarize(measure(player, player.combat, opponents, index, 7_777_777));
    const withAll = summarize(measure(player, deriveWith(player, secretsRawOf(secrets))!, opponents, index));
    const entry = {
      player: `전투력 ${players.indexOf(player) + 1}위 · ${player.job} · 측정 ${measureDifficulty(player)}`,
      secrets: chosen.map((kind) => kind.name),
      control: gainOf(base, control),
      gain: gainOf(base, withAll),
    };
    console.log(`${entry.player} [${entry.secrets.join("·")}] 속도 ${entry.gain.killSpeedPct.toFixed(1)}% 토벌 ${entry.gain.raidPct.toFixed(1)}% 아레나 ${entry.gain.arenaPp.toFixed(1)}%p (대조 ${entry.control.killSpeedPct.toFixed(1)}/${entry.control.raidPct.toFixed(1)}/${entry.control.arenaPp.toFixed(1)})`);
    return entry;
  });
  writeFileSync(outPath, JSON.stringify(report, null, 1));
}

/** 토벌 한 판을 룬 없음·극의로 쳐서 대상 스킬 시전 수와 피해를 본다. */
function runRaidTrace(rows: readonly SnapshotRow[], kindId: string): void {
  const players = preparePlayers(rows);
  const kind = SKILL_SECRET_KINDS.find((entry) => entry.id === kindId)!;
  const apex = variantsOf(kind).at(-1)!;
  for (const player of players.filter((entry) => usesSkill(entry, measuredSkillId(kind)) && farmDifficulty(entry) !== null).slice(0, 2)) {
    const { skills, mode } = process.env.SECRETS_RAW_PATTERN ? { skills: player.skills, mode: "운영 패턴" } : patternFor(player, measuredSkillId(kind));
    const subject = { ...player, skills };
    for (const [label, combat] of [["없음", deriveWith(subject)!], ["극의", deriveWith(subject, secretsRawOf([{ kindId: kind.id, grade: "apex", value: apex.value! }]))!]] as const) {
      const raid = withSeededRandom(SEED, () => resolveGuildRaidBattle({ bossId: "canyon_predator_raid", player: combat.player, playerMaxHp: combat.maxHp, skills, playerName: "측정" }));
      const log = (raid.replay as { log?: unknown[] } | undefined)?.log ?? [];
      const skillName = skillSecretKindTargetName(kind);
      const casts = log.filter((line) => JSON.stringify(line).includes(skillName)).length;
      if (process.env.SECRETS_TRACE_NAMES) {
        const names = new Map<string, number>();
        for (const line of log) {
          const text = String((line as { text?: unknown }).text ?? "");
          const name = text.match(/^([^!\[]+)!/)?.[1]?.trim();
          if (name) names.set(name, (names.get(name) ?? 0) + 1);
        }
        console.log([...names.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([name, count]) => `${name} ${count}`).join(" · "));
      }
      if (process.env.SECRETS_TRACE_DUMP && label === "없음") console.log(log.slice(0, 30).map((line) => JSON.stringify(line).slice(0, 200)).join("\n"));
      console.log(`${player.job} ${mode} ${label}: 피해 ${raid.damageDealt} 행동 ${raid.turns} 시전 ${casts} 기록 ${log.length} 룬 ${JSON.stringify(combat.player.skillSecrets ?? null)}`);
    }
  }
}

const [mode, snapshotPath, outPath, kindsArg] = process.argv.slice(2);
if (mode !== "drops" && mode !== "branch" && !V2_CORE_LOOP_V2) {
  console.error("운영 전투 방식으로 재려면 NEXT_PUBLIC_V2_CORE_LOOP_V2=true NEXT_PUBLIC_V2_ATB_SKILLS=true NEXT_PUBLIC_V2_SKILL_PROC_IN_PATTERN=true 가 필요합니다.");
  process.exitCode = 1;
} else if (!mode || !snapshotPath || !outPath) {
  console.error("사용법: measure-skill-secrets.ts <power|drops> <snapshot.json> <out.json> [kind,kind]");
  process.exitCode = 1;
} else {
  const rows = JSON.parse(readFileSync(snapshotPath, "utf8")) as SnapshotRow[];
  if (mode === "drops") runDrops(rows, outPath);
  else if (mode === "branch") runBranch(rows, outPath);
  else if (mode === "trace") runTrace(rows, outPath);
  else if (mode === "raidtrace") runRaidTrace(rows, outPath);
  else if (mode === "sp") runSp(rows, outPath);
  else if (mode === "hp") runHp(rows, outPath);
  else if (mode === "combo") runCombo(rows, outPath, kindsArg ? kindsArg.split(",") : []);
  else if (mode === "inject") runInject(rows, outPath, kindsArg ? kindsArg.split(",") : []);
  else runPower(rows, outPath, kindsArg ? new Set(kindsArg.split(",")) : undefined);
}
