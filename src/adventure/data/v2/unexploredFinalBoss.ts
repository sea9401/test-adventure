// 미개척지 최종 우두머리 "미답의 왕". 여섯 개인 보스를 모두 잡은 계정이 소환하는 일곱째 개인 보스다.
//   여섯 보스 표(UNEXPLORED_BOSSES)에는 넣지 않는다. 그 표의 키 목록을 업적("6종 모두 처치"), 위험도 칭호 합계,
//   고유 장비 제작법, 무리 재료 보상이 모두 돌기 때문이다. 여기에는 순수 함수와 상수만 둔다.
//   설계: docs/superpowers/specs/2026-12-12-hp-stages-final-boss-design.md 4절.
import type { Monster } from "@/adventure/data/monsters/types";
import {
  UNEXPLORED_BOSSES,
  UNEXPLORED_BOSS_IDS,
  UNEXPLORED_BOSS_SHARED_MAX_HP,
  UNEXPLORED_SUMMON_STONE_MATERIALS,
  type UnexploredBossId,
} from "./unexploredBosses";
import { UNEXPLORED_BOSS_RISK_REWARD_CAP, maxSelectableBossRisk } from "./unexploredBossRisk";
import { SP_FRUIT } from "./spFruit";

export const UNEXPLORED_FINAL_BOSS_ID = "unreached_king";

export const UNEXPLORED_FINAL_BOSS_SUMMON_STONE =
  UNEXPLORED_SUMMON_STONE_MATERIALS.v2_unexplored_unreached_king_summon_stone;

export const UNEXPLORED_FINAL_BOSS = {
  id: UNEXPLORED_FINAL_BOSS_ID,
  name: "미답의 왕",
  /** 목록과 상세 화면의 초상. 전투에서는 구간마다 빌린 보스의 그림이 나온다. */
  image: "/images/monster/v2/unexplored-boss-unreached-king.webp",
  summonMaterialId: UNEXPLORED_FINAL_BOSS_SUMMON_STONE.id,
  titleId: "v2_unexplored_unreached_king",
  // 후반 보스 세션 체력의 2.625배. 처음 값은 1.5배였고, 전투 길이 상한을 6,000틱으로 올리면서
  // 1.75배를 더 곱했다(2026-12-13 측정: 3,000틱·1.5배 때와 처치 인원·공격 수가 같다).
  sharedMaxHp: UNEXPLORED_BOSS_SHARED_MAX_HP * 2.625,
  anchorDepth: 120,
  traits: [
    "체력이 여섯 구간으로 나뉨",
    "구간마다 여섯 우두머리의 모습으로 싸움",
    "추적 병기, 독혈 군주, 빙하 거수, 불괴의 성채, 천공의 수정안, 불멸의 광전왕 순서",
  ],
} as const;

/**
 * 미답의 왕의 위험도 한도. 세션 체력이 정수 열이라 체력 × 위험도 배율(위험도 30에서 16배, 약 17.7억)이
 * 21억을 넘지 않게 여섯 보스의 한도(60)보다 낮게 둔다.
 */
export const UNEXPLORED_FINAL_BOSS_RISK_MAX = 30;

/** 소환석 제작 비용(시작값). 탐사망 노드 조건은 없다. */
export const UNEXPLORED_FINAL_BOSS_STONE_COST = { bossCore: 30, gold: 10_000_000 } as const;

/** 장비 해방 할인(%)을 반영한 소환석 제작 골드. 서버 제작과 화면 표시가 같이 쓴다. */
export function finalBossStoneGoldCost(discountPct: number): number {
  const discount = Number.isFinite(discountPct) ? Math.min(100, Math.max(0, discountPct)) : 0;
  return Math.max(0, Math.floor(UNEXPLORED_FINAL_BOSS_STONE_COST.gold * (1 - discount / 100)));
}

/** 구간 순서. 세션 체력이 줄어드는 순서대로 이 보스들의 수치와 스킬을 빌린다. */
export const UNEXPLORED_FINAL_BOSS_SEGMENT_ORDER = [
  "tracking_weapon",
  "toxic_blood_lord",
  "glacial_colossus",
  "invincible_fortress",
  "skyward_crystal_eye",
  "immortal_berserker",
] as const satisfies readonly UnexploredBossId[];

export type FinalBossSegmentIndex = 0 | 1 | 2 | 3 | 4 | 5;
const SEGMENT_COUNT = UNEXPLORED_FINAL_BOSS_SEGMENT_ORDER.length;

/** 남은 세션 체력 → 구간(0~5). 경계는 그 세션의 최대 체력 기준이라 위험도로 커진 세션에서도 여섯 등분이다. */
export function finalBossSegmentIndex(hp: number, maxHp: number): FinalBossSegmentIndex {
  if (!Number.isFinite(hp) || !Number.isFinite(maxHp) || maxHp <= 0) return 0;
  const lost = 1 - Math.max(0, Math.min(hp, maxHp)) / maxHp;
  // 부동소수 오차로 경계 바로 위가 아래 구간으로 내려가지 않게 아주 작은 값을 더한다.
  return Math.max(0, Math.min(SEGMENT_COUNT - 1, Math.floor(lost * SEGMENT_COUNT + 1e-9))) as FinalBossSegmentIndex;
}

/** 구간의 모습: 그 보스의 몬스터 정의를 이름만 바꿔 돌려준다. 보스별 고유 기믹은 전투 쪽 별도 코드라 따라오지 않는다. */
export function finalBossSegmentMonster(index: number): Monster {
  const safe = Number.isFinite(index) ? Math.max(0, Math.min(SEGMENT_COUNT - 1, Math.floor(index))) : 0;
  return { ...UNEXPLORED_BOSSES[UNEXPLORED_FINAL_BOSS_SEGMENT_ORDER[safe]].monster, name: UNEXPLORED_FINAL_BOSS.name };
}

export function finalBossSegmentSourceName(index: number): string {
  const safe = Number.isFinite(index) ? Math.max(0, Math.min(SEGMENT_COUNT - 1, Math.floor(index))) : 0;
  return UNEXPLORED_BOSSES[UNEXPLORED_FINAL_BOSS_SEGMENT_ORDER[safe]].name;
}

/** 소환 조건: 여섯 개인 보스를 각각 한 번 이상 처치(미개척지 저장의 defeat_<보스 id> 업적). */
export function canSummonFinalBoss(achievementIds: readonly string[]): { ok: boolean; defeated: number } {
  const owned = new Set(achievementIds);
  const defeated = UNEXPLORED_BOSS_IDS.filter((bossId) => owned.has(`defeat_${bossId}`)).length;
  return { ok: defeated === UNEXPLORED_BOSS_IDS.length, defeated };
}

// SP 열매 VII: 처치마다 4%, 위험도 10까지 1마다 +0.4%p(8%), 그 위로는 1마다 +0.2%p씩 한도 30(12%)까지.
// 25번 연속으로 못 얻으면 다음 처치에서 확정. 여섯 보스의 보상은 위험도 10에서 멈추지만(UNEXPLORED_BOSS_RISK_REWARD_CAP),
// 미답의 왕은 위험도를 계속 올릴 이유가 있도록 한도까지 오른다(2026-12-13 위험도 사다리).
export const FINAL_BOSS_FRUIT_BASE_PCT = 4;
export const FINAL_BOSS_FRUIT_PER_RISK_PCT = 0.4;
/** 위험도 10 위에서 위험도 1마다 오르는 확률(%p). */
export const FINAL_BOSS_FRUIT_PER_HIGH_RISK_PCT = 0.2;
/** 확률 기울기가 바뀌는 위험도. */
export const FINAL_BOSS_FRUIT_STEEP_RISK = UNEXPLORED_BOSS_RISK_REWARD_CAP;
export const FINAL_BOSS_FRUIT_RISK_CAP = UNEXPLORED_FINAL_BOSS_RISK_MAX;
export const FINAL_BOSS_FRUIT_PITY = 25;

export function finalBossFruitChancePct(riskTier: number): number {
  const tier = Number.isFinite(riskTier) ? Math.max(0, Math.min(FINAL_BOSS_FRUIT_RISK_CAP, Math.floor(riskTier))) : 0;
  const steep = Math.min(tier, FINAL_BOSS_FRUIT_STEEP_RISK);
  const high = tier - steep;
  return Math.round((FINAL_BOSS_FRUIT_BASE_PCT + FINAL_BOSS_FRUIT_PER_RISK_PCT * steep + FINAL_BOSS_FRUIT_PER_HIGH_RISK_PCT * high) * 100) / 100;
}

// 위험도 사다리: 위험도를 처음 넘을 때마다 한 번씩 주는 보상. 룬을 모아 올라갈 목표를 두려고 넣었다.
//   단계마다 룬 조각 30개, 5단계마다는 상급 룬 제작 한 번 분량(220개)이다. 위험도 10·20·30에서는 칭호를 준다.
export const FINAL_BOSS_LADDER_FRAGMENTS = 30;
export const FINAL_BOSS_LADDER_MILESTONE_EVERY = 5;
export const FINAL_BOSS_LADDER_MILESTONE_FRAGMENTS = 220;
export const FINAL_BOSS_LADDER_TITLES: Readonly<Record<number, string>> = {
  10: "v2_unexplored_king_risk_10",
  20: "v2_unexplored_king_risk_20",
  30: "v2_unexplored_king_risk_30",
};

/** 그 위험도를 처음 넘을 때 받는 룬 조각. 위험도 0과 한도 밖은 0. */
export function finalBossLadderFragments(riskTier: number): number {
  if (!Number.isInteger(riskTier) || riskTier < 1 || riskTier > UNEXPLORED_FINAL_BOSS_RISK_MAX) return 0;
  return riskTier % FINAL_BOSS_LADDER_MILESTONE_EVERY === 0 ? FINAL_BOSS_LADDER_MILESTONE_FRAGMENTS : FINAL_BOSS_LADDER_FRAGMENTS;
}

export type FinalBossLadderReward = { fragments: number; titleIds: string[]; tiers: number[] };

/** 이번 처치로 새로 넘은 위험도 단계의 보상. 화면에서는 한 번에 한 단계씩만 오르지만, 여러 단계를 넘으면 모두 준다. */
export function finalBossLadderReward(
  state: Pick<UnexploredFinalBossState, "defeated" | "bestRisk">,
  riskTier: number,
): FinalBossLadderReward {
  const cleared = Number.isFinite(riskTier) ? Math.max(0, Math.min(UNEXPLORED_FINAL_BOSS_RISK_MAX, Math.floor(riskTier))) : 0;
  const from = state.defeated ? Math.max(0, Math.floor(state.bestRisk)) : 0;
  const tiers = Array.from({ length: Math.max(0, cleared - from) }, (_, index) => from + 1 + index);
  return {
    fragments: tiers.reduce((sum, tier) => sum + finalBossLadderFragments(tier), 0),
    titleIds: tiers.flatMap((tier) => (FINAL_BOSS_LADDER_TITLES[tier] ? [FINAL_BOSS_LADDER_TITLES[tier]] : [])),
    tiers,
  };
}

/** pity: 지금까지 연속으로 못 얻은 처치 수. 얻으면 0으로 돌아간다. */
export function rollFinalBossFruit(pity: number, riskTier: number, rng: () => number): { fruit: 0 | 1; pity: number } {
  const missed = Number.isFinite(pity) ? Math.max(0, Math.floor(pity)) : 0;
  if (missed >= FINAL_BOSS_FRUIT_PITY || rng() * 100 < finalBossFruitChancePct(riskTier)) return { fruit: 1, pity: 0 };
  return { fruit: 0, pity: missed + 1 };
}

/** 보상 안내 줄. 소환 카드와 토벌 보상표가 같이 쓴다. */
export function finalBossRewardLines(): string[] {
  return [
    `${SP_FRUIT[7].name} ${FINAL_BOSS_FRUIT_BASE_PCT}% (위험도 ${FINAL_BOSS_FRUIT_STEEP_RISK}까지 1마다 +${FINAL_BOSS_FRUIT_PER_RISK_PCT}%p, 그 위는 +${FINAL_BOSS_FRUIT_PER_HIGH_RISK_PCT}%p, 위험도 ${FINAL_BOSS_FRUIT_RISK_CAP}에서 ${finalBossFruitChancePct(FINAL_BOSS_FRUIT_RISK_CAP)}%)`,
    `${FINAL_BOSS_FRUIT_PITY}번 연속으로 못 얻으면 다음 처치에서 확정`,
    "첫 처치: HP 성장 단계",
    `위험도를 처음 넘을 때마다 룬 조각 ${FINAL_BOSS_LADDER_FRAGMENTS}개 (${FINAL_BOSS_LADDER_MILESTONE_EVERY}단계마다 ${FINAL_BOSS_LADDER_MILESTONE_FRAGMENTS}개)`,
    `위험도 ${Object.keys(FINAL_BOSS_LADDER_TITLES).join(", ")} 첫 처치: 칭호`,
  ];
}

/** 전투 화면의 구간 표시. 예: "구간 2/6 · 독혈 군주의 모습". */
export function finalBossSegmentLabel(hp: number, maxHp: number): string {
  const index = finalBossSegmentIndex(hp, maxHp);
  return `구간 ${index + 1}/${SEGMENT_COUNT} · ${finalBossSegmentSourceName(index)}의 모습`;
}

export type UnexploredFinalBossState = {
  defeated: boolean;
  /** 처치한 최고 위험도. 다음 소환에서 고를 수 있는 위험도 한도에 쓴다. */
  bestRisk: number;
  /** SP 열매 VII를 연속으로 못 얻은 처치 수(천장 계산). */
  fruitPity: number;
};

/** 다음 소환에서 고를 수 있는 가장 높은 위험도. 처치한 적이 없으면 0, 한도는 30. */
export function maxSelectableFinalBossRisk(state: Pick<UnexploredFinalBossState, "defeated" | "bestRisk">): number {
  return Math.min(
    UNEXPLORED_FINAL_BOSS_RISK_MAX,
    maxSelectableBossRisk({ defeated: state.defeated, best: state.bestRisk }),
  );
}

export function parseUnexploredFinalBoss(raw: unknown): UnexploredFinalBossState {
  const source = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const clamp = (value: unknown, max: number) => {
    const number = Number(value);
    return Number.isFinite(number) ? Math.max(0, Math.min(max, Math.floor(number))) : 0;
  };
  return {
    defeated: source.defeated === true,
    bestRisk: clamp(source.bestRisk, UNEXPLORED_FINAL_BOSS_RISK_MAX),
    fruitPity: clamp(source.fruitPity, FINAL_BOSS_FRUIT_PITY),
  };
}
