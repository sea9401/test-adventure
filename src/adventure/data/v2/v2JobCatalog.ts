// v2 직업 시스템 재설계 PR-1 — 직업 카탈로그(데이터 only, 기존 코드 0 배선).
// 설계 문서: docs/v2-skill-job-redesign.md
//
// 직업 정체성은 세 축뿐이다:
//   1) cultivateProfile — 수행으로 cap 을 올릴 수 있는 스탯(개념상 V2_CULTIVATE_PROFILE 와 동일 축).
//   2) jobBonus        — 전직해 있는 동안 항상 적용되는 플랫 스탯 보너스(옛 계파 % 트레이트 대체).
//   3) unlock          — 트리 위치(어떤 직업을 cumLevel 만큼 쌓아야 해금되는가).
//
// 스킬 역학은 별도 레이어(SP 로드아웃)이며 이 재설계 범위 밖이다.
// ⚠️ 이 파일은 의도적으로 어떤 라우트/엔진도 아직 import 하지 않는다(PR-1 = 데이터 신설만).
//    타입 전용 import 만 사용하므로 런타임 의존성은 0.

import type { V2StatKey } from "./v2StatKeys";
import {
  jobUnlockSpForCount,
  type JobSpRebalanceState,
} from "./jobSpPolicy";
import type { V2ProficiencyState } from "./proficiency";
import { V2_LEVEL_CAP } from "./coreLoopConfig";
import {
  TIER7_COMBAT_JOB_NAMES,
  TIER7_COMBAT_JOB_PREREQS,
  isTier7CombatJobId,
  type Tier7CombatJobId,
} from "./tier7Jobs";
import { TIER7_PREREQUISITE_MASTERY } from "./tier7Advancement";

/**
 * 추가 해금 조건(cumLevel prereqs 외). isJobUnlocked 가 평가(#818 배선). 현 카탈로그 직업은
 * 아직 미사용 — 미래 직업(예: 퀘스트로 여는 히든 직업)이 선택적으로 단다.
 *  - statThreshold: 그 스탯의 cultivation cap(proficiency.caps) ≥ min. proficiency 만으로 평가(ctx 불요).
 *  - questCompleted: 수령 완료 가이드 퀘스트 집합에 포함(ctx.completedQuestIds 필요).
 *  - monsterKilled: per-monster 킬수 ≥ min(ctx.killCounts 필요). ⚠️ 킬 트래커 미신설 — 데이터
 *    소스 없어 현재 항상 미충족. 트래커 신설은 별도 작업.
 *  - jobUnlocked: 특정 선행 직업이 이미 해금돼 있어야 함. 숙련도 숫자 없이 계보만 유지할 때 사용.
 */
export type ExtraJobCondition =
  | { type: "questCompleted"; questId: string }
  | { type: "monsterKilled"; monsterId: string; minCount: number }
  | { type: "statThreshold"; stat: V2StatKey; min: number }
  | { type: "farmingLevel"; min: number }
  | { type: "cookingLevel"; min: number }
  | { type: "woodcuttingLevel"; min: number }
  | { type: "miningLevel"; min: number }
  | { type: "jobUnlocked"; jobId: string };

/** isJobUnlocked 의 추가 조건 평가용 컨텍스트(없으면 quest/kill 조건은 미충족 처리). */
export type JobUnlockContext = {
  /** 수령 완료 가이드 퀘스트 id 집합(questCompleted 용). */
  completedQuestIds?: ReadonlySet<string>;
  /** per-monster 킬수(monsterKilled 용). ⚠️ 킬 트래커 미신설 — 현재 미제공(별도 작업). */
  killCounts?: Readonly<Record<string, number>>;
  /** 농장 콘텐츠 전체 숙련 레벨(farm.v2 stats.farmingXp 에서 파생). */
  farmingLevel?: number;
  /** 개인 요리 콘텐츠 숙련 레벨(cooking.v2 xp 에서 파생). */
  cookingLevel?: number;
  /** 벌목 콘텐츠 레벨(woodcutting-log.v1 XP에서 파생). */
  woodcuttingLevel?: number;
  /** 채광 콘텐츠 레벨(mining-log.v1 XP에서 파생). */
  miningLevel?: number;
  /** 직업 SP 산식 전환 유예 상태(서버 ops 설정에서 파생). */
  jobSpRebalance?: JobSpRebalanceState;
};

/** 직업 해금 조건. */
export type V2JobUnlock = {
  /** 선행 직업별 최소 cumLevel. 빈 객체 = 전제 없음(모험가·기본 직업). */
  prereqs: Partial<Record<string, number>>;
  /** 선택적 추가 조건(퀘스트·킬수·스탯). isJobUnlocked 가 평가(#818). 현 카탈로그는 비어 있음. */
  extraConditions?: ExtraJobCondition[];
};

/** 직업 정의. id 는 proficiency.groups 의 키이기도 하다. */
export type V2JobDefinition = {
  id: string;
  name: string;
  /** 0=모험가, 1=기본, 2=상위, 3=고차, 4=심화, 5=상급 심화, 6=초월 심화, 7=최상위. */
  tier: 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;
  cultivateProfile: Partial<Record<V2StatKey, number>>;
  jobBonus: Partial<Record<V2StatKey, number>>;
  unlock: V2JobUnlock;
};

/**
 * 상위(Tier 2) 해금 임계 — 부모 "기본 직업의 직군 숙련도"(groups[base].cumLevel). 첫 전직이라
 * 베이스 직군 숙련도로 게이트(예: 견습 병사 숙련도 1000 → 방패병/견습 기사). prereq 키 = tier-1 base id.
 * 숙련도는 사냥 승리당 +1 이므로, 초반 체감은 살리되 즉시 전직 속도는 늦춘다.
 */
export const TIER2_UNLOCK_CUMLEVEL = 1000;

/** 변이자 루트의 세 1차 변이가 동시에 열리는 직군 숙련도. */
export const MUTANT_TIER1_UNLOCK_CUMLEVEL = 1000;

/**
 * 고차(Tier 3) 해금 임계 — 🔑 2026-06-21 계보 게이팅 전환: 직군(base) 숙련도가 아니라 "그 직업의 바로
 *   아래 2차 직업"의 jobCumLevel 을 본다(예: 대사제 ← 사제 숙련도 2500, 마도사 ← 마법사 숙련도 2500).
 *   prereq 키 = tier-2 부모 직업 id → isJobUnlocked 가 jobCumLevel 로 분기. 조건 표시도 계보 직업명으로
 *   자연스러워짐. 값 2500 ≈ 그 2차 직업 장기 루프. (옛 직군 게이팅 #925 supersede.)
 */
export const TIER3_UNLOCK_CUMLEVEL = 2500;

/**
 * 심화(Tier 4) 해금 임계 — 계보 게이팅(위 참조): "그 직업의 바로 아래 3차 직업"의 jobCumLevel
 *   (예: 정예 기사 ← 기사 숙련도 4500, 대마법사·원소 마법사 ← 마도사 숙련도 4500). prereq 키 = tier-3 부모 직업
 *   id. 4차부터는 장기 성장 궤도라 요구치를 확실히 올리고, 부가 콘텐츠 보조 수급으로 완화한다.
 */
export const TIER4_UNLOCK_CUMLEVEL = 4500;

/**
 * 낚시 직업 라인 전용 해금 임계 — 낚시 숙련도는 사냥 승리 +1 루프가 아니라
 * reel 성공으로 오른다. 일반 직업 성장속도 조정의 영향을 그대로 받으면 생활 직업만
 * 과하게 느려지므로, 2026-07 숙련도 상향 전 수치를 유지한다.
 */
export const FISHING_TIER2_UNLOCK_CUMLEVEL = 900;
export const FISHING_TIER3_UNLOCK_CUMLEVEL = 1800;
export const FISHING_TIER4_UNLOCK_CUMLEVEL = 2700;
export const FISHING_TIER5_UNLOCK_CUMLEVEL = 5400;
export const FISHING_TIER6_UNLOCK_CUMLEVEL = 9000;

/**
 * 농부 2차 해금 임계. 상위 농부 직업은 선행 직업 해금과 농사 레벨을 본다.
 */
export const FARMING_TIER2_UNLOCK_CUMLEVEL = 900;
export const WOODCUTTING_TIER2_UNLOCK_CUMLEVEL = 900;
export const MINING_TIER2_UNLOCK_CUMLEVEL = 900;
export const WOODCUTTING_LEVEL_REQUIREMENTS = {
  foresttechnician: 10,
  masterlumberjack: 20,
  forestmaster: 35,
  legendarylumberjack: 50,
} as const;
export const MINING_LEVEL_REQUIREMENTS = {
  miningtechnician: 10,
  masterminer: 20,
  minemaster: 35,
  legendaryminer: 50,
} as const;
export const FARMING_LEVEL_REQUIREMENTS = {
  horticulturist: 10,
  masterfarmer: 20,
  harvestking: 35,
  earthartisan: 50,
} as const;
export const COOKING_LEVEL_REQUIREMENTS = {
  cook: 5,
  professionalcook: 10,
  headchef: 20,
  masterchef: 35,
  legendarychef: 50,
} as const;

/**
 * 5차 해금 임계 — 바로 아래 4차 직업의 jobCumLevel. 5차는 빠른 전직 계단이 아니라 장기 엔드
 * 성장 목표라 4차보다 간격을 크게 둔다.
 */
export const TIER5_UNLOCK_CUMLEVEL = 18000;

/**
 * 6차 해금 임계 — 바로 아래 5차 직업의 jobCumLevel. 아이템 강화가 아니라 직업 숙련도 자체로
 * 스펙업하는 장기 목표.
 */
export const TIER6_UNLOCK_CUMLEVEL = 35000;

function tier7Prerequisites(
  jobId: Tier7CombatJobId,
): Record<string, number> {
  const [first, second] = TIER7_COMBAT_JOB_PREREQS[jobId];
  return {
    [first]: TIER7_PREREQUISITE_MASTERY,
    [second]: TIER7_PREREQUISITE_MASTERY,
  };
}

// 모험가의 HP +10% 패시브는 플랫 스탯이 아니라 별도(전투 derive)에서 적용되므로 jobBonus 에 담지 않는다.
// 기본 직업(tier 1)의 cultivateProfile 은 V2_CULTIVATE_PROFILE(proficiency.ts)과 동일해야 하며,
// 동기화 여부는 v2JobCatalog.test.ts 가 deep-equal 로 보증한다.
export const V2_JOB_CATALOG: Record<string, V2JobDefinition> = {
  // ─── Tier 0: 모험가(시작 직업) ───
  none: {
    id: "none",
    name: "모험가",
    tier: 0,
    cultivateProfile: { str: 1, vit: 1, dex: 1, int: 1, spi: 1, luk: 1 }, // 균등(명목값)
    jobBonus: {}, // HP +10% 패시브는 별도 적용
    unlock: { prereqs: {} },
  },
  survivor: {
    id: "survivor",
    name: "생존자",
    tier: 0,
    cultivateProfile: { vit: 2, spi: 1, str: 1 },
    jobBonus: {}, // HP/회복 정체성은 착용형 패시브로 제공
    unlock: { prereqs: {} },
  },
  mutant: {
    id: "mutant",
    name: "변이자",
    tier: 0,
    cultivateProfile: { vit: 2, str: 1, int: 1 },
    jobBonus: {},
    unlock: { prereqs: {} },
  },

  // ─── Tier 1: 기본 직업(견습) — 모험가/생존자 루트가 레벨 한계에 도달하면 전직 패널에 노출 ───
  beastkin: {
    id: "beastkin",
    name: "수인",
    tier: 1,
    cultivateProfile: { str: 2, dex: 1, vit: 1 },
    jobBonus: { str: 5 },
    unlock: { prereqs: { mutant: MUTANT_TIER1_UNLOCK_CUMLEVEL } },
  },
  golem: {
    id: "golem",
    name: "골렘",
    tier: 1,
    cultivateProfile: { vit: 2, str: 1, spi: 1 },
    jobBonus: { vit: 5 },
    unlock: { prereqs: { mutant: MUTANT_TIER1_UNLOCK_CUMLEVEL } },
  },
  alraune: {
    id: "alraune",
    name: "알라우네",
    tier: 1,
    cultivateProfile: { spi: 2, int: 1, vit: 1 },
    jobBonus: { spi: 5 },
    unlock: { prereqs: { mutant: MUTANT_TIER1_UNLOCK_CUMLEVEL } },
  },
  insectkin: {
    id: "insectkin",
    name: "충인",
    tier: 1,
    cultivateProfile: { dex: 2, vit: 1, str: 1 },
    jobBonus: { dex: 5 },
    unlock: { prereqs: { mutant: MUTANT_TIER1_UNLOCK_CUMLEVEL } },
  },
  symbiote: {
    id: "symbiote",
    name: "공생자",
    tier: 1,
    cultivateProfile: { luk: 2, vit: 1, str: 1 },
    jobBonus: { luk: 5 },
    unlock: { prereqs: { mutant: MUTANT_TIER1_UNLOCK_CUMLEVEL } },
  },
  warrior: {
    id: "warrior",
    name: "견습 병사",
    tier: 1,
    cultivateProfile: { str: 2, vit: 1, dex: 1 },
    jobBonus: { str: 5 }, // 내장 보너스(현재 직업 1개분, 소량) — 패시브 근력과 별개 누적
    unlock: { prereqs: {} },
  },
  martial: {
    id: "martial",
    name: "견습 무인",
    tier: 1,
    cultivateProfile: { vit: 2, str: 1, spi: 1 },
    jobBonus: { vit: 5 },
    unlock: { prereqs: {} },
  },
  mage: {
    id: "mage",
    name: "견습 마법사",
    tier: 1,
    cultivateProfile: { int: 2, spi: 2 },
    jobBonus: { int: 5 },
    unlock: { prereqs: {} },
  },
  rogue: {
    id: "rogue",
    name: "견습 도적",
    tier: 1,
    cultivateProfile: { dex: 2, luk: 2 },
    jobBonus: { dex: 5 }, // 내장 보너스(소량) — 예기 패시브(DEX→공격력)와 별개
    unlock: { prereqs: {} },
  },
  camper: {
    id: "camper",
    name: "야영꾼",
    tier: 2,
    cultivateProfile: { vit: 2, spi: 1, str: 1 },
    jobBonus: { spi: 3, vit: 2 }, // 회복/휴식 루트 입문 — 딜 보너스 없이 생존 보강
    unlock: { prereqs: { survivor: TIER2_UNLOCK_CUMLEVEL } },
  },
  ironman: {
    id: "ironman",
    name: "철인",
    tier: 2,
    cultivateProfile: { vit: 2, spi: 1, str: 1 },
    jobBonus: { vit: 5 }, // 최대 HP·보호막 루트 입문
    unlock: { prereqs: { survivor: TIER2_UNLOCK_CUMLEVEL } },
  },
  fisher: {
    id: "fisher",
    name: "낚시꾼",
    tier: 2,
    cultivateProfile: { luk: 2, spi: 1, vit: 1 },
    jobBonus: { luk: 3, spi: 2 }, // 생활 루트 입문 — 낚시 보너스는 장착 패시브가 담당
    unlock: { prereqs: { survivor: FISHING_TIER2_UNLOCK_CUMLEVEL } },
  },
  healthtrainer: {
    id: "healthtrainer",
    name: "헬스 트레이너",
    tier: 2,
    cultivateProfile: { vit: 2, str: 1, spi: 1 },
    jobBonus: { vit: 3, str: 2 }, // 훈련장 생활 루트 입문 — 훈련 보너스는 장착 패시브가 담당
    unlock: { prereqs: { survivor: TIER2_UNLOCK_CUMLEVEL } },
  },
  farmer: {
    id: "farmer",
    name: "농부",
    tier: 2,
    cultivateProfile: { vit: 2, spi: 1, luk: 1 },
    jobBonus: { vit: 3, luk: 2 }, // 농장 생활 루트 입문 — 수확 보너스는 장착 패시브가 담당
    unlock: { prereqs: { survivor: FARMING_TIER2_UNLOCK_CUMLEVEL } },
  },
  cook: {
    id: "cook",
    name: "요리사",
    tier: 2,
    cultivateProfile: { int: 2, spi: 1, luk: 1 },
    jobBonus: { int: 3, spi: 2 },
    unlock: {
      prereqs: { survivor: FARMING_TIER2_UNLOCK_CUMLEVEL },
      extraConditions: [
        { type: "cookingLevel", min: COOKING_LEVEL_REQUIREMENTS.cook },
      ],
    },
  },
  lumberjack: {
    id: "lumberjack",
    name: "나무꾼",
    tier: 2,
    cultivateProfile: { str: 2, vit: 1, dex: 1 },
    jobBonus: { str: 3, vit: 2 },
    unlock: { prereqs: { survivor: WOODCUTTING_TIER2_UNLOCK_CUMLEVEL } },
  },
  miner: {
    id: "miner",
    name: "광부",
    tier: 2,
    cultivateProfile: { vit: 2, str: 1, dex: 1 },
    jobBonus: { vit: 3, str: 2 },
    unlock: { prereqs: { survivor: MINING_TIER2_UNLOCK_CUMLEVEL } },
  },

  // ─── Tier 2: 상위 직업 — 부모 cumLevel ≥ TIER2_UNLOCK_CUMLEVEL ───
  // 전사 갈래
  shieldman: {
    id: "shieldman",
    name: "방패병",
    tier: 2,
    cultivateProfile: { vit: 3, str: 1 },
    jobBonus: { vit: 12, str: 6 }, // 방어 탱 (← 옛 knight)
    unlock: { prereqs: { warrior: TIER2_UNLOCK_CUMLEVEL } },
  },
  squire: {
    id: "squire",
    name: "견습 기사",
    tier: 2,
    cultivateProfile: { str: 2, dex: 1, vit: 1 },
    jobBonus: { str: 12, dex: 5 }, // 돌격 딜 (← 옛 gwang)
    unlock: { prereqs: { warrior: TIER2_UNLOCK_CUMLEVEL } },
  },
  // 무도가 갈래
  boxer: {
    id: "boxer",
    name: "권사",
    tier: 2,
    cultivateProfile: { str: 2, dex: 1, vit: 1 },
    jobBonus: { str: 11, dex: 5, vit: 4 }, // 연격 입문 — 때리고 피하는 권법 라인
    unlock: { prereqs: { martial: TIER2_UNLOCK_CUMLEVEL } },
  },
  monk: {
    id: "monk",
    name: "수도승",
    tier: 2,
    cultivateProfile: { vit: 2, str: 1, spi: 1 },
    jobBonus: { vit: 14, spi: 4 }, // 회피 지속탱 (← 옛 cheolsan)
    unlock: { prereqs: { martial: TIER2_UNLOCK_CUMLEVEL } },
  },
  // 마법사 갈래
  caster: {
    id: "caster",
    name: "마법사",
    tier: 2,
    cultivateProfile: { int: 3, spi: 1 },
    jobBonus: { int: 14, spi: 4 }, // 버스트 원소 (← 옛 arcane)
    unlock: { prereqs: { mage: TIER2_UNLOCK_CUMLEVEL } },
  },
  acolyte: {
    id: "acolyte",
    name: "사제",
    tier: 2,
    cultivateProfile: { int: 1, spi: 2, vit: 1 },
    jobBonus: { int: 7, vit: 7, spi: 5 }, // 자힐 탱 (← 옛 cleric)
    unlock: { prereqs: { mage: TIER2_UNLOCK_CUMLEVEL } },
  },
  warder: {
    id: "warder",
    name: "결계사",
    tier: 2,
    cultivateProfile: { spi: 2, vit: 1, int: 1 },
    jobBonus: { spi: 12, vit: 5, int: 3 }, // 마법 피해 대응 축 — 정신 방어형
    unlock: { prereqs: { mage: TIER2_UNLOCK_CUMLEVEL } },
  },
  // 도적 갈래
  assassin: {
    id: "assassin",
    name: "자객",
    tier: 2,
    cultivateProfile: { luk: 3, dex: 1 },
    jobBonus: { dex: 10, luk: 10 }, // 크리 폭발 (id 유지)
    unlock: { prereqs: { rogue: TIER2_UNLOCK_CUMLEVEL } },
  },
  archer: {
    id: "archer",
    name: "궁수",
    tier: 2,
    cultivateProfile: { dex: 3, luk: 1 },
    jobBonus: { dex: 12, str: 5 }, // 다단 물량 (← 옛 archery)
    unlock: { prereqs: { rogue: TIER2_UNLOCK_CUMLEVEL } },
  },
  venomist: {
    id: "venomist",
    name: "독술사",
    tier: 2,
    cultivateProfile: { dex: 2, luk: 2 },
    jobBonus: { luk: 12, dex: 8 }, // 중독 누적·부식 특화
    unlock: { prereqs: { rogue: TIER2_UNLOCK_CUMLEVEL } },
  },
  beastwarrior: {
    id: "beastwarrior",
    name: "야수전사",
    tier: 2,
    cultivateProfile: { str: 2, dex: 2 },
    jobBonus: { str: 12, dex: 6 },
    unlock: { prereqs: { beastkin: TIER2_UNLOCK_CUMLEVEL } },
  },
  rockbrawler: {
    id: "rockbrawler",
    name: "바위투사",
    tier: 2,
    cultivateProfile: { vit: 2, str: 2 },
    jobBonus: { vit: 12, str: 6 },
    unlock: { prereqs: { golem: TIER2_UNLOCK_CUMLEVEL } },
  },
  vinemancer: {
    id: "vinemancer",
    name: "덩굴술사",
    tier: 2,
    cultivateProfile: { spi: 2, int: 2 },
    jobBonus: { spi: 12, int: 6 },
    unlock: { prereqs: { alraune: TIER2_UNLOCK_CUMLEVEL } },
  },
  beetlewarrior: {
    id: "beetlewarrior",
    name: "갑충투사",
    tier: 2,
    cultivateProfile: { dex: 2, vit: 2 },
    jobBonus: { dex: 12, vit: 6 },
    unlock: { prereqs: { insectkin: TIER2_UNLOCK_CUMLEVEL } },
  },
  twinborn: {
    id: "twinborn",
    name: "쌍생자",
    tier: 2,
    cultivateProfile: { luk: 2, vit: 2 },
    jobBonus: { luk: 12, vit: 6 },
    unlock: { prereqs: { symbiote: TIER2_UNLOCK_CUMLEVEL } },
  },

  // ─── Tier 3: 고차 직업 — 🔑 계보 게이팅: 바로 아래 2차 직업의 jobCumLevel ≥ TIER3_UNLOCK_CUMLEVEL ───
  dragonknight: {
    id: "dragonknight", name: "용기사", tier: 3,
    cultivateProfile: { str: 2, vit: 1, dex: 1 },
    jobBonus: { str: 11, vit: 7, dex: 2 },
    unlock: { prereqs: { paladin: TIER3_UNLOCK_CUMLEVEL, beastkin: TIER3_UNLOCK_CUMLEVEL } },
  },
  //   (견습 기사→기사·마법사→마도사·사제→대사제 …). 직군 단일풀이 아니라 계보 직업을 키워야 열린다.
  //   트리 성장(A 메타 PR-3). 작은 이중 내장 보너스 + 액티브 1(강) + III티어 % 패시브(직군 축).
  paladin: {
    id: "paladin",
    name: "기사",
    tier: 3,
    cultivateProfile: { str: 2, vit: 1, dex: 1 },
    jobBonus: { str: 10, vit: 10 }, // 전사 고차 — 힘·활력 균형
    unlock: { prereqs: { squire: TIER3_UNLOCK_CUMLEVEL } }, // 견습 기사 계보
  },
  duelist: {
    id: "duelist",
    name: "결투가",
    tier: 3,
    cultivateProfile: { str: 2, luk: 1, dex: 1 },
    jobBonus: { str: 8, luk: 7, dex: 5 },
    unlock: {
      prereqs: {
        paladin: TIER3_UNLOCK_CUMLEVEL,
        assassin: TIER3_UNLOCK_CUMLEVEL,
      },
    },
  },
  brawler: {
    id: "brawler",
    name: "격투가",
    tier: 3,
    cultivateProfile: { str: 2, dex: 1, vit: 1 },
    jobBonus: { str: 12, dex: 6, vit: 4 }, // 권사 계승 — 연격·보법 심화
    unlock: { prereqs: { boxer: TIER3_UNLOCK_CUMLEVEL } }, // 권사 계보
  },
  magus: {
    id: "magus",
    name: "마도사",
    tier: 3,
    cultivateProfile: { int: 3, spi: 1 },
    jobBonus: { int: 13, spi: 7 }, // 마법 고차 — 지능 중심
    unlock: { prereqs: { caster: TIER3_UNLOCK_CUMLEVEL } }, // 마법사 계보
  },
  shaman: {
    id: "shaman",
    name: "주술사",
    tier: 3,
    cultivateProfile: { int: 2, spi: 1, luk: 1 },
    jobBonus: { int: 14, spi: 4, luk: 2 }, // 마법 고차(마법사 분기) — 저주·취약 누적
    unlock: { prereqs: { caster: TIER3_UNLOCK_CUMLEVEL } }, // 마법사 계보의 저주 분기
  },
  ranger: {
    id: "ranger",
    name: "궁사",
    tier: 3,
    cultivateProfile: { dex: 3, luk: 1 },
    jobBonus: { dex: 13, luk: 7 }, // 도적 고차 — 민첩 중심
    unlock: { prereqs: { archer: TIER3_UNLOCK_CUMLEVEL } }, // 궁수 계보
  },
  // 3차 두 번째 갈래 — 방패병/수도승/사제/자객 계보. 각자 자기 2차 부모의 jobCumLevel TIER3 해금,
  //   정체성은 형제와 다른 축(받피감/회피/회복/치명피해)으로 차별.
  guardian: {
    id: "guardian",
    name: "가디언",
    tier: 3,
    cultivateProfile: { vit: 3, str: 1 },
    jobBonus: { vit: 15, str: 5 }, // 전사 고차(방패병 계승) — 활력 탱
    unlock: { prereqs: { shieldman: TIER3_UNLOCK_CUMLEVEL } }, // 방패병 계보
  },
  berserker: {
    id: "berserker",
    name: "광전사",
    tier: 3,
    cultivateProfile: { str: 2, vit: 1, luk: 1 },
    jobBonus: { str: 16, vit: 4 }, // 전사 고차(견습 기사 분기) — 저HP 화력
    unlock: { prereqs: { squire: TIER3_UNLOCK_CUMLEVEL } }, // 견습 기사 계보의 공격 분기
  },
  warmonk: {
    id: "warmonk",
    name: "무승",
    tier: 3,
    cultivateProfile: { vit: 2, spi: 1, str: 1 },
    jobBonus: { vit: 13, spi: 7 }, // 무도 고차(수도승 계승) — 회피/유연
    unlock: { prereqs: { monk: TIER3_UNLOCK_CUMLEVEL } }, // 수도승 계보
  },
  bishop: {
    id: "bishop",
    name: "대사제",
    tier: 3,
    cultivateProfile: { spi: 2, int: 2 },
    jobBonus: { spi: 15, int: 5 }, // 마법 고차(사제 계승) — 정신/지원
    unlock: { prereqs: { acolyte: TIER3_UNLOCK_CUMLEVEL } }, // 사제 계보
  },
  ritualist: {
    id: "ritualist",
    name: "진법사",
    tier: 3,
    cultivateProfile: { spi: 2, vit: 1, int: 1 },
    jobBonus: { spi: 15, vit: 6, int: 3 }, // 결계사 계승 — 정신 중심 마법 방어
    unlock: { prereqs: { warder: TIER3_UNLOCK_CUMLEVEL } }, // 결계사 계보
  },
  shadow: {
    id: "shadow",
    name: "그림자",
    tier: 3,
    cultivateProfile: { luk: 3, dex: 1 },
    jobBonus: { luk: 15, dex: 5 }, // 도적 고차(자객 계승) — 행운/치명
    unlock: { prereqs: { assassin: TIER3_UNLOCK_CUMLEVEL } }, // 자객 계보
  },
  venomancer: {
    id: "venomancer",
    name: "맹독술사",
    tier: 3,
    cultivateProfile: { luk: 2, dex: 2 },
    jobBonus: { luk: 15, dex: 7 }, // 독술사 계승 — 중독 누적·부식 심화
    unlock: { prereqs: { venomist: TIER3_UNLOCK_CUMLEVEL } }, // 독술사 계보
  },
  // 생존자 갈래
  fieldmedic: {
    id: "fieldmedic",
    name: "탐험대 의무병",
    tier: 3,
    cultivateProfile: { vit: 2, spi: 1, int: 1 },
    jobBonus: { spi: 8, vit: 7 },
    unlock: { prereqs: { camper: TIER3_UNLOCK_CUMLEVEL } },
  },
  extremesurvivor: {
    id: "extremesurvivor",
    name: "극한 생존가",
    tier: 3,
    cultivateProfile: { vit: 2, str: 1, luk: 1 },
    jobBonus: { vit: 12, str: 3 },
    unlock: { prereqs: { ironman: TIER3_UNLOCK_CUMLEVEL } },
  },
  angler: {
    id: "angler",
    name: "명인 낚시꾼",
    tier: 3,
    cultivateProfile: { luk: 2, spi: 1, vit: 1 },
    jobBonus: { luk: 10, spi: 5 },
    unlock: { prereqs: { fisher: FISHING_TIER3_UNLOCK_CUMLEVEL } },
  },
  physicalcoach: {
    id: "physicalcoach",
    name: "피지컬 코치",
    tier: 3,
    cultivateProfile: { vit: 2, str: 1, spi: 1 },
    jobBonus: { vit: 10, str: 5 },
    unlock: { prereqs: { healthtrainer: TIER3_UNLOCK_CUMLEVEL } },
  },
  horticulturist: {
    id: "horticulturist",
    name: "원예가",
    tier: 3,
    cultivateProfile: { vit: 2, spi: 1, luk: 1 },
    jobBonus: { vit: 8, luk: 7 },
    unlock: {
      prereqs: {},
      extraConditions: [
        { type: "jobUnlocked", jobId: "farmer" },
        { type: "farmingLevel", min: FARMING_LEVEL_REQUIREMENTS.horticulturist },
      ],
    },
  },
  professionalcook: {
    id: "professionalcook",
    name: "전문 요리사",
    tier: 3,
    cultivateProfile: { int: 2, luk: 1, spi: 1 },
    jobBonus: { int: 8, luk: 7 },
    unlock: {
      prereqs: {},
      extraConditions: [
        { type: "jobUnlocked", jobId: "cook" },
        {
          type: "cookingLevel",
          min: COOKING_LEVEL_REQUIREMENTS.professionalcook,
        },
      ],
    },
  },
  foresttechnician: {
    id: "foresttechnician",
    name: "산림 기술자",
    tier: 3,
    cultivateProfile: { str: 2, vit: 1, dex: 1 },
    jobBonus: { str: 8, dex: 7 },
    unlock: {
      prereqs: {},
      extraConditions: [
        { type: "jobUnlocked", jobId: "lumberjack" },
        { type: "woodcuttingLevel", min: WOODCUTTING_LEVEL_REQUIREMENTS.foresttechnician },
      ],
    },
  },
  miningtechnician: {
    id: "miningtechnician",
    name: "광산 기술자",
    tier: 3,
    cultivateProfile: { vit: 2, str: 1, dex: 1 },
    jobBonus: { vit: 8, str: 7 },
    unlock: {
      prereqs: {},
      extraConditions: [
        { type: "jobUnlocked", jobId: "miner" },
        { type: "miningLevel", min: MINING_LEVEL_REQUIREMENTS.miningtechnician },
      ],
    },
  },
  // 하이브리드(tier 3·교차 직업) — 단일 3차와 달리 부모가 둘. ⚠️ 직군이 아니라 특정 상위 직업
  //   (기사·사제)을 각각 jobCumLevel ≥ TIER3_UNLOCK_CUMLEVEL 키워야 열린다. 직업별 숙련도
  //   (jobCumLevel)을 본다 — isJobUnlocked 가 prereq 키의 tier 로 분기(tier1=직군 groups, 상위=
  //   jobCumLevel). 기사·사제 중 한쪽만 TIER3 채워선 안 열림(둘 다 거쳐야).
  //   class 저장은 첫 prereq 의 직군(기사→전사), spec 은 고유 id — jobIdFromLegacy 가 왕복. 정체성=양쪽 결합.
  templar: {
    id: "templar",
    name: "성기사",
    tier: 3,
    cultivateProfile: { str: 2, vit: 1, spi: 1 }, // 기사의 힘·활력 + 사제의 정신
    // 이중 내장(기사+사제 결합). 3축으로 분산해 단일 3차(주스탯 8~12)보다 축당 영향은 낮다(파워크립
    //   차단). 합 18 — 프레스티지 게이트(기사 + 사제) 보정.
    jobBonus: { str: 7, vit: 7, spi: 6 },
    unlock: {
      prereqs: {
        paladin: TIER3_UNLOCK_CUMLEVEL, // 기사(전사 3차) — 첫 키 = 저장 class(전사)의 직업
        acolyte: TIER3_UNLOCK_CUMLEVEL, // 사제(마법 2차)
      },
    },
  },
  // 하이브리드 2호 마검사 — 기사(전사 3차) + 마도사(마법 3차). 검(str)+마법(int) 이중 딜러.
  //   성기사와 동일 구조(직업별 jobCumLevel 게이트). 둘 다 3차라 기사·마도사를 각각 TIER3 키워야.
  spellblade: {
    id: "spellblade",
    name: "마검사",
    tier: 3,
    cultivateProfile: { str: 2, int: 2 }, // 검(str) + 마법(int)
    // 이중 내장(검+마법) 합 20 — 성기사(하이브리드, 합 18)와 정렬 + 이중 공격축(str·int 둘 다 오펜스)
    //   분산 세금 보상. 두 축에 다 투자해야 양쪽 딜이 살아 자연 throttle(파워크립 차단). 오너 결정
    //   2026-06-20(STR+10·INT+10): 단일 3차(합 16)·성기사(합 18)보다 +프리미엄(더 어려운 해금·2오펜스축).
    jobBonus: { str: 10, int: 10 },
    unlock: {
      prereqs: {
        paladin: TIER3_UNLOCK_CUMLEVEL, // 기사(전사 3차) — 첫 키 = 저장 class(전사)의 직업
        magus: TIER3_UNLOCK_CUMLEVEL, // 마도사(마법 3차)
      },
    },
  },
  bloodtemplar: {
    id: "bloodtemplar",
    name: "혈성기사",
    tier: 3,
    cultivateProfile: { str: 2, vit: 1, spi: 1 },
    jobBonus: { str: 9, vit: 6, spi: 5 }, // 광전사+사제 — HP 소모·방벽·약화 탱딜
    unlock: {
      prereqs: {
        berserker: TIER3_UNLOCK_CUMLEVEL, // 광전사(전사 3차) — 첫 키 = 저장 class(전사)
        acolyte: TIER3_UNLOCK_CUMLEVEL, // 사제(마법 2차)
      },
    },
  },
  confessor: { id: "confessor", name: "고해사제", tier: 4, cultivateProfile: { luk: 2, spi: 2 }, jobBonus: { luk: 13, spi: 10 }, unlock: { prereqs: { darkpriest: TIER4_UNLOCK_CUMLEVEL } } },
  atonementbishop: { id: "atonementbishop", name: "속죄주교", tier: 5, cultivateProfile: { luk: 3, spi: 2 }, jobBonus: { luk: 16, spi: 12 }, unlock: { prereqs: { confessor: TIER5_UNLOCK_CUMLEVEL } } },
  darksaint: { id: "darksaint", name: "검은 성자", tier: 6, cultivateProfile: { luk: 3, spi: 3 }, jobBonus: { luk: 22, spi: 18 }, unlock: { prereqs: { atonementbishop: TIER6_UNLOCK_CUMLEVEL } } },
  darkpriest: {
    id: "darkpriest",
    name: "암흑사제",
    tier: 3,
    cultivateProfile: { luk: 2, spi: 1, int: 1 },
    jobBonus: { luk: 9, spi: 6, int: 5 }, // 그림자+사제 — 행운 공격·고통 의식
    unlock: {
      prereqs: {
        shadow: TIER3_UNLOCK_CUMLEVEL, // 그림자(도적 3차) — 첫 키 = 저장 class(도적)
        acolyte: TIER3_UNLOCK_CUMLEVEL, // 사제(마법 2차)
      },
    },
  },
  tracker: {
    id: "tracker",
    name: "추적자",
    tier: 3,
    cultivateProfile: { str: 2, dex: 2 },
    jobBonus: { str: 13, dex: 7 },
    unlock: { prereqs: { beastwarrior: TIER3_UNLOCK_CUMLEVEL } },
  },
  rockgiant: {
    id: "rockgiant",
    name: "암석거인",
    tier: 3,
    cultivateProfile: { vit: 2, str: 2 },
    jobBonus: { vit: 13, str: 7 },
    unlock: { prereqs: { rockbrawler: TIER3_UNLOCK_CUMLEVEL } },
  },
  thornmancer: {
    id: "thornmancer",
    name: "가시술사",
    tier: 3,
    cultivateProfile: { spi: 2, int: 2 },
    jobBonus: { spi: 13, int: 7 },
    unlock: { prereqs: { vinemancer: TIER3_UNLOCK_CUMLEVEL } },
  },
  molter: {
    id: "molter",
    name: "탈피자",
    tier: 3,
    cultivateProfile: { dex: 2, vit: 2 },
    jobBonus: { dex: 13, vit: 7 },
    unlock: { prereqs: { beetlewarrior: TIER3_UNLOCK_CUMLEVEL } },
  },
  aberranthunter: {
    id: "aberranthunter",
    name: "이형사냥꾼",
    tier: 3,
    cultivateProfile: { luk: 2, vit: 2 },
    jobBonus: { luk: 13, vit: 7 },
    unlock: { prereqs: { twinborn: TIER3_UNLOCK_CUMLEVEL } },
  },

  // ─── Tier 4: 심화 직업 — 🔑 계보 게이팅: 바로 아래 3차 직업의 jobCumLevel ≥ TIER4_UNLOCK_CUMLEVEL ───
  drakeblood: {
    id: "drakeblood", name: "용혈기사", tier: 4,
    cultivateProfile: { str: 2, vit: 2 },
    jobBonus: { str: 13, vit: 11 },
    unlock: { prereqs: { dragonknight: TIER4_UNLOCK_CUMLEVEL } },
  },
  //   (기사→정예 기사·마도사→대마법사/원소별 마법사·궁사→신궁 …).
  //   이중 내장 보너스 + 액티브 1(강) + 패시브. 새 derive 배선 없음 — 기존 효과 어휘 재사용.
  veteran: {
    id: "veteran",
    name: "정예 기사",
    tier: 4,
    cultivateProfile: { str: 2, vit: 1, dex: 1 },
    jobBonus: { str: 11, vit: 11 }, // 전사 심화(기사 라인 정점)
    unlock: { prereqs: { paladin: TIER4_UNLOCK_CUMLEVEL } }, // 기사 계보
  },
  bloodtracker: {
    id: "bloodtracker",
    name: "혈흔추적자",
    tier: 4,
    cultivateProfile: { str: 2, dex: 2 },
    jobBonus: { str: 14, dex: 8 },
    unlock: { prereqs: { tracker: TIER4_UNLOCK_CUMLEVEL } },
  },
  irongolem: {
    id: "irongolem",
    name: "강철골렘",
    tier: 4,
    cultivateProfile: { vit: 2, str: 2 },
    jobBonus: { vit: 14, str: 8 },
    unlock: { prereqs: { rockgiant: TIER4_UNLOCK_CUMLEVEL } },
  },
  bloommancer: {
    id: "bloommancer",
    name: "만개술사",
    tier: 4,
    cultivateProfile: { spi: 2, int: 2 },
    jobBonus: { spi: 14, int: 8 },
    unlock: { prereqs: { thornmancer: TIER4_UNLOCK_CUMLEVEL } },
  },
  mantisblade: {
    id: "mantisblade",
    name: "사마귀검사",
    tier: 4,
    cultivateProfile: { dex: 2, vit: 2 },
    jobBonus: { dex: 14, vit: 8 },
    unlock: { prereqs: { molter: TIER4_UNLOCK_CUMLEVEL } },
  },
  fusionwarrior: {
    id: "fusionwarrior",
    name: "융합전사",
    tier: 4,
    cultivateProfile: { luk: 2, vit: 2 },
    jobBonus: { luk: 14, vit: 8 },
    unlock: { prereqs: { aberranthunter: TIER4_UNLOCK_CUMLEVEL } },
  },
  sensei: {
    id: "sensei",
    name: "권룡",
    tier: 4,
    cultivateProfile: { str: 2, dex: 1, vit: 1 },
    jobBonus: { str: 15, dex: 7, vit: 4 }, // 권룡 — 회피 연격 딜러 정점
    unlock: { prereqs: { brawler: TIER4_UNLOCK_CUMLEVEL } }, // 격투가 계보
  },
  sage: {
    id: "sage",
    name: "대마법사",
    tier: 4,
    cultivateProfile: { int: 3, spi: 1 },
    jobBonus: { int: 15, spi: 7 }, // 마법 심화(마도사 라인 정점)
    unlock: { prereqs: { magus: TIER4_UNLOCK_CUMLEVEL } }, // 마도사 계보
  },
  // 마법 직군 4차 원소 계통 — 캐릭터 속성 상성이 아니라 각 직업의 스킬 기믹으로 정체성을 분리한다.
  firemage: {
    id: "firemage",
    name: "화염 마법사",
    tier: 4,
    cultivateProfile: { int: 2, spi: 2 },
    jobBonus: { int: 17, spi: 5 },
    unlock: { prereqs: { magus: TIER4_UNLOCK_CUMLEVEL } },
  },
  frostmage: {
    id: "frostmage",
    name: "냉기 마법사",
    tier: 4,
    cultivateProfile: { int: 2, spi: 2 },
    jobBonus: { int: 13, spi: 9 },
    unlock: { prereqs: { magus: TIER4_UNLOCK_CUMLEVEL } },
  },
  lightningmage: {
    id: "lightningmage",
    name: "전격 마법사",
    tier: 4,
    cultivateProfile: { int: 2, spi: 2 },
    jobBonus: { int: 18, spi: 4 },
    unlock: { prereqs: { magus: TIER4_UNLOCK_CUMLEVEL } },
  },
  windmage: {
    id: "windmage",
    name: "바람 마법사",
    tier: 4,
    cultivateProfile: { int: 2, spi: 2 },
    jobBonus: { int: 14, spi: 8 },
    unlock: { prereqs: { magus: TIER4_UNLOCK_CUMLEVEL } },
  },
  earthmage: {
    id: "earthmage",
    name: "대지 마법사",
    tier: 4,
    cultivateProfile: { int: 2, spi: 2 },
    jobBonus: { int: 12, spi: 10 },
    unlock: { prereqs: { magus: TIER4_UNLOCK_CUMLEVEL } },
  },
  runecaster: {
    id: "runecaster",
    name: "문장술사",
    tier: 4,
    cultivateProfile: { int: 2, spi: 2 },
    jobBonus: { int: 14, spi: 8 }, // 마법 심화(문장 라인) — 저차 패시브 장착 보상
    unlock: { prereqs: { magus: TIER4_UNLOCK_CUMLEVEL } }, // 마도사 계보
  },
  archshaman: {
    id: "archshaman",
    name: "대주술사",
    tier: 4,
    cultivateProfile: { int: 2, spi: 1, luk: 1 },
    jobBonus: { int: 17, spi: 4, luk: 3 }, // 마법 심화(주술사 계승) — 취약 누적·폭발
    unlock: { prereqs: { shaman: TIER4_UNLOCK_CUMLEVEL } }, // 주술사 계보
  },
  archbishop: {
    id: "archbishop",
    name: "주교",
    tier: 4,
    cultivateProfile: { spi: 2, int: 1, vit: 1 },
    jobBonus: { spi: 15, vit: 5, int: 2 }, // 사제 심화(대사제 계승) — 낮은 회복 + 보호 축
    unlock: { prereqs: { bishop: TIER4_UNLOCK_CUMLEVEL } }, // 대사제 계보
  },
  spellsealer: {
    id: "spellsealer",
    name: "봉마사",
    tier: 4,
    cultivateProfile: { spi: 2, vit: 1, int: 1 },
    jobBonus: { spi: 17, vit: 7, int: 2 }, // 진법사 계승 — 결계·봉마 라인 정점
    unlock: { prereqs: { ritualist: TIER4_UNLOCK_CUMLEVEL } }, // 진법사 계보
  },
  chief: {
    id: "chief",
    name: "신궁",
    tier: 4,
    cultivateProfile: { dex: 3, luk: 1 },
    jobBonus: { dex: 15, luk: 7 }, // 도적 심화(궁술 라인 정점)
    unlock: { prereqs: { ranger: TIER4_UNLOCK_CUMLEVEL } }, // 궁사 계보
  },
  // 전사 직군 4차 두 번째 갈래 — 가디언(전사 3차 두 번째 갈래) 계승. 방어 탱 정점.
  //   액티브=도발(공격 유도), 패시브=HP 피해 시 방어력만큼 반사(방어=딜 전환). 가디언 jobCumLevel TIER4 해금.
  warden: {
    id: "warden",
    name: "수호자",
    tier: 4,
    cultivateProfile: { vit: 3, str: 1 },
    jobBonus: { vit: 15, str: 7 }, // 전사 심화(가디언 계승) — 방어 탱 라인 정점
    unlock: { prereqs: { guardian: TIER4_UNLOCK_CUMLEVEL } }, // 가디언 계보
  },
  warlord: {
    id: "warlord",
    name: "광왕",
    tier: 4,
    cultivateProfile: { str: 2, vit: 1, luk: 1 },
    jobBonus: { str: 17, vit: 5 }, // 전사 심화(광전사 계승) — HP를 걸고 밀어붙이는 딜 정점
    unlock: { prereqs: { berserker: TIER4_UNLOCK_CUMLEVEL } }, // 광전사 계보
  },
  // 도적 직군 4차 두 번째 갈래 — 그림자 계보(자객→그림자 행운/크리 라인의 정점). 신궁(궁술·DEX)과
  //   같은 도적 4차지만 축이 다르다: 신궁=DEX 정조준, 암살자=LUK 행운/기습. 액티브 "기습"은 처형의
  //   역(풀피 적에게 큰 오프너)·패시브 "은신"은 회피(은신 정체성).
  phantom: {
    id: "phantom",
    name: "암살자",
    tier: 4,
    cultivateProfile: { luk: 3, dex: 1 },
    jobBonus: { luk: 15, dex: 7 }, // 도적 심화(암살 라인 정점) — 행운 중심(신궁의 DEX 거울상)
    unlock: { prereqs: { shadow: TIER4_UNLOCK_CUMLEVEL } }, // 그림자 계보
  },
  venomlord: {
    id: "venomlord",
    name: "독왕",
    tier: 4,
    cultivateProfile: { luk: 2, dex: 2 },
    jobBonus: { luk: 15, dex: 7 }, // 도적 심화(독술 라인 정점) — 조건부 부식·중독 폭발
    unlock: { prereqs: { venomancer: TIER4_UNLOCK_CUMLEVEL } }, // 맹독술사 계보
  },
  // 무도 직군 4차 두 번째 갈래 — 무승(무도 3차 두 번째 갈래·수도승 계승) 계보. 권룡(격투가 라인)과
  //   같은 무도 4차지만 정체성이 다르다: 권룡=회피·연격(보법·권룡연파), 투승=순수 탱(강건·반격·철신).
  //   무승 jobCumLevel TIER4 해금. 옛 절정 탱 킷(반격+철신)을 상속.
  battlemonk: {
    id: "battlemonk",
    name: "투승",
    tier: 4,
    cultivateProfile: { vit: 2, spi: 1, str: 1 },
    jobBonus: { vit: 15, spi: 7 }, // 무도 심화(무승 계승) — 탱 라인 정점(권룡과 동급·spi/str 갈래 차이)
    unlock: { prereqs: { warmonk: TIER4_UNLOCK_CUMLEVEL } }, // 무승 계보
  },
  rescueexpert: {
    id: "rescueexpert",
    name: "구조 전문가",
    tier: 4,
    cultivateProfile: { vit: 2, spi: 1, int: 1 },
    jobBonus: { spi: 12, vit: 10 },
    unlock: { prereqs: { fieldmedic: TIER4_UNLOCK_CUMLEVEL } },
  },
  returner: {
    id: "returner",
    name: "불굴의 생환자",
    tier: 4,
    cultivateProfile: { vit: 2, str: 1, luk: 1 },
    jobBonus: { vit: 17, str: 5 },
    unlock: { prereqs: { extremesurvivor: TIER4_UNLOCK_CUMLEVEL } },
  },
  masterangler: {
    id: "masterangler",
    name: "강태공",
    tier: 4,
    cultivateProfile: { luk: 2, spi: 1, vit: 1 },
    jobBonus: { luk: 15, spi: 7 },
    unlock: { prereqs: { angler: FISHING_TIER4_UNLOCK_CUMLEVEL } },
  },
  mastertrainer: {
    id: "mastertrainer",
    name: "마스터 트레이너",
    tier: 4,
    cultivateProfile: { vit: 2, str: 1, spi: 1 },
    jobBonus: { vit: 15, str: 7 },
    unlock: { prereqs: { physicalcoach: TIER4_UNLOCK_CUMLEVEL } },
  },
  masterfarmer: {
    id: "masterfarmer",
    name: "숙련 농부",
    tier: 4,
    cultivateProfile: { vit: 2, spi: 1, luk: 1 },
    jobBonus: { vit: 12, luk: 10 },
    unlock: {
      prereqs: {},
      extraConditions: [
        { type: "jobUnlocked", jobId: "horticulturist" },
        { type: "farmingLevel", min: FARMING_LEVEL_REQUIREMENTS.masterfarmer },
      ],
    },
  },
  headchef: {
    id: "headchef",
    name: "수석 요리사",
    tier: 4,
    cultivateProfile: { int: 2, spi: 1, luk: 1 },
    jobBonus: { int: 12, spi: 10 },
    unlock: {
      prereqs: {},
      extraConditions: [
        { type: "jobUnlocked", jobId: "professionalcook" },
        {
          type: "cookingLevel",
          min: COOKING_LEVEL_REQUIREMENTS.headchef,
        },
      ],
    },
  },
  masterlumberjack: {
    id: "masterlumberjack",
    name: "벌목 명인",
    tier: 4,
    cultivateProfile: { str: 2, vit: 1, dex: 1 },
    jobBonus: { str: 12, vit: 10 },
    unlock: {
      prereqs: {},
      extraConditions: [
        { type: "jobUnlocked", jobId: "foresttechnician" },
        { type: "woodcuttingLevel", min: WOODCUTTING_LEVEL_REQUIREMENTS.masterlumberjack },
      ],
    },
  },
  masterminer: {
    id: "masterminer",
    name: "채광 명인",
    tier: 4,
    cultivateProfile: { vit: 2, str: 1, dex: 1 },
    jobBonus: { vit: 12, str: 10 },
    unlock: {
      prereqs: {},
      extraConditions: [
        { type: "jobUnlocked", jobId: "miningtechnician" },
        { type: "miningLevel", min: MINING_LEVEL_REQUIREMENTS.masterminer },
      ],
    },
  },
  crusader: {
    id: "crusader",
    name: "성전사",
    tier: 4,
    cultivateProfile: { str: 2, vit: 1, spi: 1 },
    jobBonus: { str: 8, vit: 8, spi: 7 }, // 성기사 심화 — 방어·회복 축을 유지한 탱딜
    unlock: { prereqs: { templar: TIER4_UNLOCK_CUMLEVEL } },
  },
  runeknight: {
    id: "runeknight",
    name: "룬 기사",
    tier: 4,
    cultivateProfile: { str: 2, int: 2 },
    jobBonus: { str: 12, int: 12 }, // 마검사 심화 — 검+마법 이중 공격축 강화
    unlock: { prereqs: { spellblade: TIER4_UNLOCK_CUMLEVEL } },
  },
  crimsontemplar: {
    id: "crimsontemplar",
    name: "진홍성기사",
    tier: 4,
    cultivateProfile: { str: 2, vit: 1, spi: 1 },
    jobBonus: { str: 10, vit: 9, spi: 5 }, // 혈성기사 심화 — 방어로 누르고 회복을 억제하는 탱딜
    unlock: { prereqs: { bloodtemplar: TIER4_UNLOCK_CUMLEVEL } },
  },

  contender: {
    id: "contender",
    name: "승부사",
    tier: 4,
    cultivateProfile: { str: 2, luk: 1, dex: 1 },
    jobBonus: { str: 10, luk: 8, dex: 6 },
    unlock: { prereqs: { duelist: TIER4_UNLOCK_CUMLEVEL } },
  },

  // ─── Tier 5: 상급 심화 직업 — 4차 직업 숙련도 TIER5_UNLOCK_CUMLEVEL + 도감 요건으로 여는 장기 목표 ───
  aeromancer: {
    id: "aeromancer", name: "에어로맨서", tier: 5,
    cultivateProfile: { int: 3, spi: 2 },
    jobBonus: { int: 20, spi: 8 },
    unlock: { prereqs: { windmage: TIER5_UNLOCK_CUMLEVEL } },
  },
  geomancer: {
    id: "geomancer", name: "지맥술사", tier: 5,
    cultivateProfile: { int: 2, spi: 3 },
    jobBonus: { int: 16, spi: 12 },
    unlock: { prereqs: { earthmage: TIER5_UNLOCK_CUMLEVEL } },
  },
  pyromancer: {
    id: "pyromancer", name: "홍염술사", tier: 5,
    cultivateProfile: { int: 3, spi: 2 },
    jobBonus: { int: 20, spi: 8 },
    unlock: { prereqs: { firemage: TIER5_UNLOCK_CUMLEVEL } },
  },
  // 전격 단일 계보 — 원소군주(원소 5종)와 별도로 전격만으로 6차까지 잇는다.
  electromancer: {
    id: "electromancer", name: "뇌전술사", tier: 5,
    cultivateProfile: { int: 3, spi: 2 },
    jobBonus: { int: 20, spi: 8 },
    unlock: { prereqs: { lightningmage: TIER5_UNLOCK_CUMLEVEL } },
  },
  // 룬 기사 단일 계보 — 초월자(성전사 + 룬 기사)와 별도로 마검만으로 6차까지 잇는다.
  spellswordmaster: {
    id: "spellswordmaster", name: "마검호", tier: 5,
    cultivateProfile: { str: 3, int: 2 },
    jobBonus: { str: 13, int: 13 },
    unlock: { prereqs: { runeknight: TIER5_UNLOCK_CUMLEVEL } },
  },
  dragonwing: {
    id: "dragonwing", name: "용익기사", tier: 5,
    cultivateProfile: { str: 3, vit: 2 },
    jobBonus: { str: 16, vit: 12 },
    unlock: { prereqs: { drakeblood: TIER5_UNLOCK_CUMLEVEL } },
  },
  radiantknight: {
    id: "radiantknight",
    name: "성휘기사",
    tier: 5,
    cultivateProfile: { str: 2, vit: 2, spi: 1 },
    jobBonus: { str: 10, vit: 10, spi: 8 },
    unlock: { prereqs: { crusader: TIER5_UNLOCK_CUMLEVEL } },
  },
  swordmaster: {
    id: "swordmaster",
    name: "검호",
    tier: 5,
    cultivateProfile: { str: 3, vit: 1, dex: 1 },
    jobBonus: { str: 18, vit: 8 },
    unlock: { prereqs: { veteran: TIER5_UNLOCK_CUMLEVEL } },
  },
  undefeated: {
    id: "undefeated",
    name: "무패자",
    tier: 5,
    cultivateProfile: { str: 2, luk: 2, dex: 1 },
    jobBonus: { str: 11, luk: 9, dex: 6 },
    unlock: { prereqs: { contender: TIER5_UNLOCK_CUMLEVEL } },
  },
  ironknight: {
    id: "ironknight",
    name: "철벽기사",
    tier: 5,
    cultivateProfile: { vit: 4, str: 1 },
    jobBonus: { vit: 18, str: 8 },
    unlock: { prereqs: { warden: TIER5_UNLOCK_CUMLEVEL } },
  },
  overlord: {
    id: "overlord",
    name: "패왕",
    tier: 5,
    cultivateProfile: { str: 3, vit: 1, luk: 1 },
    jobBonus: { str: 22, vit: 4 },
    unlock: { prereqs: { warlord: TIER5_UNLOCK_CUMLEVEL } },
  },
  arcanist: {
    id: "arcanist",
    name: "비전술사",
    tier: 5,
    cultivateProfile: { int: 4, spi: 1 },
    jobBonus: { int: 18, spi: 8 },
    unlock: { prereqs: { sage: TIER5_UNLOCK_CUMLEVEL } },
  },
  elementallord: {
    id: "elementallord",
    name: "원소군주",
    tier: 5,
    cultivateProfile: { int: 3, spi: 2 },
    jobBonus: { int: 22, spi: 10 },
    unlock: {
      prereqs: {
        firemage: TIER5_UNLOCK_CUMLEVEL,
        frostmage: TIER5_UNLOCK_CUMLEVEL,
        lightningmage: TIER5_UNLOCK_CUMLEVEL,
        windmage: TIER5_UNLOCK_CUMLEVEL,
        earthmage: TIER5_UNLOCK_CUMLEVEL,
      },
    },
  },
  cryomancer: {
    id: "cryomancer",
    name: "빙결술사",
    tier: 5,
    cultivateProfile: { int: 3, spi: 2 },
    jobBonus: { int: 18, spi: 8 },
    unlock: { prereqs: { frostmage: TIER5_UNLOCK_CUMLEVEL } },
  },
  inscriber: {
    id: "inscriber",
    name: "각인술사",
    tier: 5,
    cultivateProfile: { int: 3, spi: 2 },
    jobBonus: { int: 18, spi: 8 },
    unlock: { prereqs: { runecaster: TIER5_UNLOCK_CUMLEVEL } },
  },
  marksman: {
    id: "marksman",
    name: "명궁",
    tier: 5,
    cultivateProfile: { dex: 4, luk: 1 },
    jobBonus: { dex: 18, luk: 8 },
    unlock: { prereqs: { chief: TIER5_UNLOCK_CUMLEVEL } },
  },
  nightshade: {
    id: "nightshade",
    name: "밤그림자",
    tier: 5,
    cultivateProfile: { luk: 4, dex: 1 },
    jobBonus: { luk: 18, dex: 8 },
    unlock: { prereqs: { phantom: TIER5_UNLOCK_CUMLEVEL } },
  },
  saint: {
    id: "saint",
    name: "성자",
    tier: 5,
    cultivateProfile: { spi: 3, int: 1, vit: 1 },
    jobBonus: { spi: 18, vit: 6, int: 2 },
    unlock: { prereqs: { archbishop: TIER5_UNLOCK_CUMLEVEL } },
  },
  grandwarder: {
    id: "grandwarder",
    name: "대결계사",
    tier: 5,
    cultivateProfile: { spi: 3, vit: 2 },
    jobBonus: { spi: 20, vit: 8 },
    unlock: { prereqs: { spellsealer: TIER5_UNLOCK_CUMLEVEL } },
  },
  plaguebringer: {
    id: "plaguebringer",
    name: "역병 군주",
    tier: 5,
    cultivateProfile: { luk: 3, dex: 2 },
    jobBonus: { luk: 19, dex: 7 },
    unlock: { prereqs: { venomlord: TIER5_UNLOCK_CUMLEVEL } },
  },
  dragonfist: {
    id: "dragonfist",
    name: "권황",
    tier: 5,
    cultivateProfile: { str: 3, dex: 1, vit: 1 },
    jobBonus: { str: 20, dex: 6, vit: 4 },
    unlock: { prereqs: { sensei: TIER5_UNLOCK_CUMLEVEL } },
  },
  adamantmonk: {
    id: "adamantmonk",
    name: "금강승",
    tier: 5,
    cultivateProfile: { vit: 3, spi: 1, str: 1 },
    jobBonus: { vit: 20, spi: 6 },
    unlock: { prereqs: { battlemonk: TIER5_UNLOCK_CUMLEVEL } },
  },
  immortal: {
    id: "immortal",
    name: "불멸자",
    tier: 5,
    cultivateProfile: { vit: 3, str: 1, spi: 1 },
    jobBonus: { vit: 22, str: 4 },
    unlock: { prereqs: { returner: TIER5_UNLOCK_CUMLEVEL } },
  },
  championmaker: {
    id: "championmaker",
    name: "챔피언 메이커",
    tier: 5,
    cultivateProfile: { vit: 3, str: 1, spi: 1 },
    jobBonus: { vit: 18, str: 8 },
    unlock: { prereqs: { mastertrainer: TIER5_UNLOCK_CUMLEVEL } },
  },
  fullcatchking: {
    id: "fullcatchking",
    name: "만선왕",
    tier: 5,
    cultivateProfile: { luk: 3, spi: 1, vit: 1 },
    jobBonus: { luk: 20, spi: 8 },
    unlock: { prereqs: { masterangler: FISHING_TIER5_UNLOCK_CUMLEVEL } },
  },
  harvestking: {
    id: "harvestking",
    name: "농업 장인",
    tier: 5,
    cultivateProfile: { vit: 3, spi: 1, luk: 1 },
    jobBonus: { vit: 16, luk: 12 },
    unlock: {
      prereqs: {},
      extraConditions: [
        { type: "jobUnlocked", jobId: "masterfarmer" },
        { type: "farmingLevel", min: FARMING_LEVEL_REQUIREMENTS.harvestking },
      ],
    },
  },
  masterchef: {
    id: "masterchef",
    name: "요리 명장",
    tier: 5,
    cultivateProfile: { int: 3, luk: 1, spi: 1 },
    jobBonus: { int: 16, luk: 12 },
    unlock: {
      prereqs: {},
      extraConditions: [
        { type: "jobUnlocked", jobId: "headchef" },
        {
          type: "cookingLevel",
          min: COOKING_LEVEL_REQUIREMENTS.masterchef,
        },
      ],
    },
  },
  forestmaster: {
    id: "forestmaster",
    name: "산림 대가",
    tier: 5,
    cultivateProfile: { str: 3, vit: 1, dex: 1 },
    jobBonus: { str: 16, dex: 12 },
    unlock: {
      prereqs: {},
      extraConditions: [
        { type: "jobUnlocked", jobId: "masterlumberjack" },
        { type: "woodcuttingLevel", min: WOODCUTTING_LEVEL_REQUIREMENTS.forestmaster },
      ],
    },
  },
  minemaster: {
    id: "minemaster",
    name: "광산 대가",
    tier: 5,
    cultivateProfile: { vit: 3, str: 1, dex: 1 },
    jobBonus: { vit: 16, str: 12 },
    unlock: {
      prereqs: {},
      extraConditions: [
        { type: "jobUnlocked", jobId: "masterminer" },
        { type: "miningLevel", min: MINING_LEVEL_REQUIREMENTS.minemaster },
      ],
    },
  },
  transcendent: {
    id: "transcendent",
    name: "초월자",
    tier: 5,
    cultivateProfile: { str: 1, vit: 1, dex: 1, int: 1, spi: 1 },
    jobBonus: { str: 4, vit: 4, dex: 4, int: 4, spi: 4, luk: 4 },
    unlock: {
      prereqs: {
        crusader: TIER5_UNLOCK_CUMLEVEL,
        runeknight: TIER5_UNLOCK_CUMLEVEL,
      },
    },
  },
  bloodlord: {
    id: "bloodlord",
    name: "혈성군주",
    tier: 5,
    cultivateProfile: { str: 3, vit: 1, spi: 1 },
    jobBonus: { str: 13, vit: 9, spi: 4 },
    unlock: { prereqs: { crimsontemplar: TIER5_UNLOCK_CUMLEVEL } },
  },
  calamitycaller: {
    id: "calamitycaller",
    name: "재앙술사",
    tier: 5,
    cultivateProfile: { int: 3, spi: 1, luk: 1 },
    jobBonus: { int: 18, spi: 6, luk: 4 },
    unlock: { prereqs: { archshaman: TIER5_UNLOCK_CUMLEVEL } },
  },
  predator: {
    id: "predator",
    name: "포식자",
    tier: 5,
    cultivateProfile: { str: 3, dex: 2 },
    jobBonus: { str: 17, dex: 9 },
    unlock: { prereqs: { bloodtracker: TIER5_UNLOCK_CUMLEVEL } },
  },
  mountaingolem: {
    id: "mountaingolem",
    name: "산맥골렘",
    tier: 5,
    cultivateProfile: { vit: 3, str: 2 },
    jobBonus: { vit: 17, str: 9 },
    unlock: { prereqs: { irongolem: TIER5_UNLOCK_CUMLEVEL } },
  },
  flowerlord: {
    id: "flowerlord",
    name: "꽃의 군주",
    tier: 5,
    cultivateProfile: { spi: 3, int: 2 },
    jobBonus: { spi: 17, int: 9 },
    unlock: { prereqs: { bloommancer: TIER5_UNLOCK_CUMLEVEL } },
  },
  insectking: {
    id: "insectking",
    name: "충왕",
    tier: 5,
    cultivateProfile: { dex: 3, vit: 2 },
    jobBonus: { dex: 17, vit: 9 },
    unlock: { prereqs: { mantisblade: TIER5_UNLOCK_CUMLEVEL } },
  },
  abysshost: {
    id: "abysshost",
    name: "심연숙주",
    tier: 5,
    cultivateProfile: { luk: 3, vit: 2 },
    jobBonus: { luk: 17, vit: 9 },
    unlock: { prereqs: { fusionwarrior: TIER5_UNLOCK_CUMLEVEL } },
  },

  // ─── Tier 6: 초월 심화 직업 — 5차 직업 숙련도 기반 엔드 성장 ───
  stormbringer: {
    id: "stormbringer", name: "스톰브링어", tier: 6,
    cultivateProfile: { int: 4, spi: 2 },
    jobBonus: { int: 28, spi: 12 },
    unlock: { prereqs: { aeromancer: TIER6_UNLOCK_CUMLEVEL } },
  },
  tectomancer: {
    id: "tectomancer", name: "지각술사", tier: 6,
    cultivateProfile: { int: 3, spi: 3 },
    jobBonus: { int: 22, spi: 18 },
    unlock: { prereqs: { geomancer: TIER6_UNLOCK_CUMLEVEL } },
  },
  infernomancer: {
    id: "infernomancer", name: "겁화술사", tier: 6,
    cultivateProfile: { int: 4, spi: 2 },
    jobBonus: { int: 28, spi: 12 },
    unlock: { prereqs: { pyromancer: TIER6_UNLOCK_CUMLEVEL } },
  },
  thundersovereign: {
    id: "thundersovereign", name: "뇌천제", tier: 6,
    cultivateProfile: { int: 4, spi: 2 },
    jobBonus: { int: 28, spi: 12 },
    unlock: { prereqs: { electromancer: TIER6_UNLOCK_CUMLEVEL } },
  },
  spellswordemperor: {
    id: "spellswordemperor", name: "마검황", tier: 6,
    cultivateProfile: { str: 3, int: 3 },
    jobBonus: { str: 20, int: 20 },
    unlock: { prereqs: { spellswordmaster: TIER6_UNLOCK_CUMLEVEL } },
  },
  dragonsovereign: {
    id: "dragonsovereign", name: "용왕기사", tier: 6,
    cultivateProfile: { str: 3, vit: 3 },
    jobBonus: { str: 23, vit: 17 },
    unlock: { prereqs: { dragonwing: TIER6_UNLOCK_CUMLEVEL } },
  },
  dawnpaladin: {
    id: "dawnpaladin",
    name: "여명성기사",
    tier: 6,
    cultivateProfile: { str: 2, vit: 2, spi: 2 },
    jobBonus: { str: 14, vit: 14, spi: 12 },
    unlock: { prereqs: { radiantknight: TIER6_UNLOCK_CUMLEVEL } },
  },
  fortressknight: {
    id: "fortressknight",
    name: "성채기사",
    tier: 6,
    cultivateProfile: { vit: 4, str: 2 },
    jobBonus: { vit: 28, str: 8 },
    unlock: { prereqs: { ironknight: TIER6_UNLOCK_CUMLEVEL } },
  },
  swordsaint: {
    id: "swordsaint",
    name: "검성",
    tier: 6,
    cultivateProfile: { str: 3, dex: 2, vit: 1 },
    jobBonus: { str: 28, dex: 8 },
    unlock: { prereqs: { swordmaster: TIER6_UNLOCK_CUMLEVEL } },
  },
  grandchampion: {
    id: "grandchampion",
    name: "그랜드 챔피언",
    tier: 6,
    cultivateProfile: { str: 2, luk: 2, dex: 2 },
    jobBonus: { str: 16, luk: 14, dex: 10 },
    unlock: { prereqs: { undefeated: TIER6_UNLOCK_CUMLEVEL } },
  },
  hegemon: {
    id: "hegemon",
    name: "패황",
    tier: 6,
    cultivateProfile: { str: 3, vit: 2, luk: 1 },
    jobBonus: { str: 30, vit: 6 },
    unlock: { prereqs: { overlord: TIER6_UNLOCK_CUMLEVEL } },
  },
  archmage: {
    id: "archmage",
    name: "대마도사",
    tier: 6,
    cultivateProfile: { int: 4, spi: 2 },
    jobBonus: { int: 28, spi: 12 },
    unlock: { prereqs: { arcanist: TIER6_UNLOCK_CUMLEVEL } },
  },
  primordialmage: {
    id: "primordialmage",
    name: "태초술사",
    tier: 6,
    cultivateProfile: { int: 3, spi: 3 },
    jobBonus: { int: 32, spi: 14 },
    unlock: { prereqs: { elementallord: TIER6_UNLOCK_CUMLEVEL } },
  },
  frostsovereign: {
    id: "frostsovereign",
    name: "빙천제",
    tier: 6,
    cultivateProfile: { int: 3, spi: 3 },
    jobBonus: { int: 28, spi: 12 },
    unlock: { prereqs: { cryomancer: TIER6_UNLOCK_CUMLEVEL } },
  },
  lawweaver: {
    id: "lawweaver",
    name: "법칙술사",
    tier: 6,
    cultivateProfile: { int: 3, spi: 3 },
    jobBonus: { int: 28, spi: 12 },
    unlock: { prereqs: { inscriber: TIER6_UNLOCK_CUMLEVEL } },
  },
  savior: {
    id: "savior",
    name: "구원자",
    tier: 6,
    cultivateProfile: { spi: 3, int: 2, vit: 1 },
    jobBonus: { spi: 28, vit: 10, int: 4 },
    unlock: { prereqs: { saint: TIER6_UNLOCK_CUMLEVEL } },
  },
  lawguardian: {
    id: "lawguardian",
    name: "만법수호자",
    tier: 6,
    cultivateProfile: { spi: 3, vit: 2, int: 1 },
    jobBonus: { spi: 30, vit: 12 },
    unlock: { prereqs: { grandwarder: TIER6_UNLOCK_CUMLEVEL } },
  },
  doomprophet: {
    id: "doomprophet",
    name: "종말예언자",
    tier: 6,
    cultivateProfile: { int: 3, spi: 2, luk: 1 },
    jobBonus: { int: 28, spi: 8, luk: 6 },
    unlock: { prereqs: { calamitycaller: TIER6_UNLOCK_CUMLEVEL } },
  },
  heavenlybow: {
    id: "heavenlybow",
    name: "천궁",
    tier: 6,
    cultivateProfile: { dex: 4, luk: 2 },
    jobBonus: { dex: 28, luk: 12 },
    unlock: { prereqs: { marksman: TIER6_UNLOCK_CUMLEVEL } },
  },
  blackmoon: {
    id: "blackmoon",
    name: "흑월",
    tier: 6,
    cultivateProfile: { luk: 4, dex: 2 },
    jobBonus: { luk: 28, dex: 12 },
    unlock: { prereqs: { nightshade: TIER6_UNLOCK_CUMLEVEL } },
  },
  myriadvenom: {
    id: "myriadvenom",
    name: "독황",
    tier: 6,
    cultivateProfile: { luk: 3, dex: 2, vit: 1 },
    jobBonus: { luk: 28, dex: 8, vit: 4 },
    unlock: { prereqs: { plaguebringer: TIER6_UNLOCK_CUMLEVEL } },
  },
  celestialdragon: {
    id: "celestialdragon",
    name: "천룡권성",
    tier: 6,
    cultivateProfile: { str: 3, dex: 2, vit: 1 },
    jobBonus: { str: 27, dex: 9, vit: 4 },
    unlock: { prereqs: { dragonfist: TIER6_UNLOCK_CUMLEVEL } },
  },
  vajraarhat: {
    id: "vajraarhat",
    name: "금강나한",
    tier: 6,
    cultivateProfile: { vit: 3, spi: 2, str: 1 },
    jobBonus: { vit: 28, spi: 8 },
    unlock: { prereqs: { adamantmonk: TIER6_UNLOCK_CUMLEVEL } },
  },
  eternal: {
    id: "eternal",
    name: "영겁자",
    tier: 6,
    cultivateProfile: { vit: 3, spi: 2, str: 1 },
    jobBonus: { vit: 30, spi: 8, str: 4 },
    unlock: { prereqs: { immortal: TIER6_UNLOCK_CUMLEVEL } },
  },
  legendarytrainer: {
    id: "legendarytrainer",
    name: "전설의 트레이너",
    tier: 6,
    cultivateProfile: { vit: 3, str: 2, spi: 1 },
    jobBonus: { vit: 28, str: 12 },
    unlock: { prereqs: { championmaker: TIER6_UNLOCK_CUMLEVEL } },
  },
  seagod: {
    id: "seagod",
    name: "해신",
    tier: 6,
    cultivateProfile: { luk: 3, spi: 3 },
    jobBonus: { luk: 28, spi: 12 },
    unlock: { prereqs: { fullcatchking: FISHING_TIER6_UNLOCK_CUMLEVEL } },
  },
  earthartisan: {
    id: "earthartisan",
    name: "전설의 농부",
    tier: 6,
    cultivateProfile: { vit: 3, spi: 2, luk: 1 },
    jobBonus: { vit: 24, luk: 16 },
    unlock: {
      prereqs: {},
      extraConditions: [
        { type: "jobUnlocked", jobId: "harvestking" },
        { type: "farmingLevel", min: FARMING_LEVEL_REQUIREMENTS.earthartisan },
      ],
    },
  },
  legendarychef: {
    id: "legendarychef",
    name: "전설의 요리사",
    tier: 6,
    cultivateProfile: { int: 3, spi: 2, luk: 1 },
    jobBonus: { int: 24, spi: 16 },
    unlock: {
      prereqs: {},
      extraConditions: [
        { type: "jobUnlocked", jobId: "masterchef" },
        {
          type: "cookingLevel",
          min: COOKING_LEVEL_REQUIREMENTS.legendarychef,
        },
      ],
    },
  },
  legendarylumberjack: {
    id: "legendarylumberjack",
    name: "전설의 나무꾼",
    tier: 6,
    cultivateProfile: { str: 3, vit: 2, dex: 1 },
    jobBonus: { str: 24, vit: 16 },
    unlock: {
      prereqs: {},
      extraConditions: [
        { type: "jobUnlocked", jobId: "forestmaster" },
        { type: "woodcuttingLevel", min: WOODCUTTING_LEVEL_REQUIREMENTS.legendarylumberjack },
      ],
    },
  },
  legendaryminer: {
    id: "legendaryminer",
    name: "전설의 광부",
    tier: 6,
    cultivateProfile: { vit: 3, str: 2, dex: 1 },
    jobBonus: { vit: 24, str: 16 },
    unlock: {
      prereqs: {},
      extraConditions: [
        { type: "jobUnlocked", jobId: "minemaster" },
        { type: "miningLevel", min: MINING_LEVEL_REQUIREMENTS.legendaryminer },
      ],
    },
  },
  blooddemon: {
    id: "blooddemon",
    name: "혈마",
    tier: 6,
    cultivateProfile: { str: 3, vit: 2, spi: 1 },
    jobBonus: { str: 22, vit: 14, spi: 6 },
    unlock: { prereqs: { bloodlord: TIER6_UNLOCK_CUMLEVEL } },
  },
  primalpredator: {
    id: "primalpredator",
    name: "원시 포식자",
    tier: 6,
    cultivateProfile: { str: 3, dex: 2, vit: 1 },
    jobBonus: { str: 26, dex: 10, vit: 4 },
    unlock: { prereqs: { predator: TIER6_UNLOCK_CUMLEVEL } },
  },
  primevalgolem: {
    id: "primevalgolem",
    name: "태고골렘",
    tier: 6,
    cultivateProfile: { vit: 3, str: 2, spi: 1 },
    jobBonus: { vit: 26, str: 10, spi: 4 },
    unlock: { prereqs: { mountaingolem: TIER6_UNLOCK_CUMLEVEL } },
  },
  sacredtree: {
    id: "sacredtree",
    name: "신목",
    tier: 6,
    cultivateProfile: { spi: 3, int: 2, vit: 1 },
    jobBonus: { spi: 26, int: 10, vit: 4 },
    unlock: { prereqs: { flowerlord: TIER6_UNLOCK_CUMLEVEL } },
  },
  imago: {
    id: "imago",
    name: "우화선",
    tier: 6,
    cultivateProfile: { dex: 3, vit: 2, str: 1 },
    jobBonus: { dex: 26, vit: 10, str: 4 },
    unlock: { prereqs: { insectking: TIER6_UNLOCK_CUMLEVEL } },
  },
  perfectsymbiote: {
    id: "perfectsymbiote",
    name: "완전공생체",
    tier: 6,
    cultivateProfile: { luk: 3, vit: 2, str: 1 },
    jobBonus: { luk: 26, vit: 10, str: 4 },
    unlock: { prereqs: { abysshost: TIER6_UNLOCK_CUMLEVEL } },
  },
  absolute: {
    id: "absolute",
    name: "절대자",
    tier: 6,
    cultivateProfile: { str: 1, vit: 1, dex: 1, int: 1, spi: 1, luk: 1 },
    jobBonus: { str: 6, vit: 6, dex: 6, int: 6, spi: 6, luk: 6 },
    unlock: { prereqs: { transcendent: TIER6_UNLOCK_CUMLEVEL } },
  },

  // ─── Tier 7: 두 6차 계보를 결합한 최상위 전투 직업 ───
  dreadnought: {
    id: "dreadnought", name: TIER7_COMBAT_JOB_NAMES.dreadnought, tier: 7,
    cultivateProfile: { vit: 4, str: 2, spi: 1 },
    jobBonus: { vit: 32, str: 10, spi: 6 },
    unlock: { prereqs: tier7Prerequisites("dreadnought") },
  },
  shadowblade: {
    id: "shadowblade",
    name: TIER7_COMBAT_JOB_NAMES.shadowblade,
    tier: 7,
    cultivateProfile: { luk: 4, dex: 2, str: 1 },
    jobBonus: { luk: 32, dex: 10, str: 6 },
    unlock: { prereqs: tier7Prerequisites("shadowblade") },
  },
  ruinblade: {
    id: "ruinblade",
    name: TIER7_COMBAT_JOB_NAMES.ruinblade,
    tier: 7,
    cultivateProfile: { str: 4, vit: 2, luk: 1 },
    jobBonus: { str: 34, vit: 10, luk: 4 },
    unlock: { prereqs: tier7Prerequisites("ruinblade") },
  },
  skyascendant: {
    id: "skyascendant",
    name: TIER7_COMBAT_JOB_NAMES.skyascendant,
    tier: 7,
    cultivateProfile: { dex: 4, str: 2, luk: 1 },
    jobBonus: { dex: 32, str: 10, luk: 6 },
    unlock: { prereqs: tier7Prerequisites("skyascendant") },
  },
  primordialsage: {
    id: "primordialsage",
    name: TIER7_COMBAT_JOB_NAMES.primordialsage,
    tier: 7,
    cultivateProfile: { int: 4, spi: 3 },
    jobBonus: { int: 32, spi: 16 },
    unlock: { prereqs: tier7Prerequisites("primordialsage") },
  },
  paragon: {
    id: "paragon", name: TIER7_COMBAT_JOB_NAMES.paragon, tier: 7,
    cultivateProfile: { str: 2, vit: 1, dex: 1, int: 1, spi: 1, luk: 1 },
    jobBonus: { str: 8, vit: 8, dex: 8, int: 8, spi: 8, luk: 8 },
    unlock: { prereqs: tier7Prerequisites("paragon") },
  },
  aegis: {
    id: "aegis", name: TIER7_COMBAT_JOB_NAMES.aegis, tier: 7,
    cultivateProfile: { vit: 4, spi: 3 },
    jobBonus: { vit: 28, spi: 20 },
    unlock: { prereqs: tier7Prerequisites("aegis") },
  },
  seraphim: {
    id: "seraphim", name: TIER7_COMBAT_JOB_NAMES.seraphim, tier: 7,
    cultivateProfile: { spi: 4, int: 2, vit: 1 },
    jobBonus: { spi: 32, int: 10, vit: 6 },
    unlock: { prereqs: tier7Prerequisites("seraphim") },
  },
  dragonlord: {
    id: "dragonlord", name: TIER7_COMBAT_JOB_NAMES.dragonlord, tier: 7,
    cultivateProfile: { str: 3, int: 3, vit: 1 },
    jobBonus: { str: 20, int: 20, vit: 8 },
    unlock: { prereqs: tier7Prerequisites("dragonlord") },
  },
  tempest: {
    id: "tempest", name: TIER7_COMBAT_JOB_NAMES.tempest, tier: 7,
    cultivateProfile: { int: 4, spi: 2, dex: 1 },
    jobBonus: { int: 32, spi: 10, dex: 6 },
    unlock: { prereqs: tier7Prerequisites("tempest") },
  },
  titan: {
    id: "titan", name: TIER7_COMBAT_JOB_NAMES.titan, tier: 7,
    cultivateProfile: { vit: 4, int: 2, spi: 1 },
    jobBonus: { vit: 28, int: 14, spi: 6 },
    unlock: { prereqs: tier7Prerequisites("titan") },
  },
  runelord: {
    id: "runelord", name: TIER7_COMBAT_JOB_NAMES.runelord, tier: 7,
    cultivateProfile: { int: 5, spi: 2 },
    jobBonus: { int: 34, spi: 14 },
    unlock: { prereqs: tier7Prerequisites("runelord") },
  },
  bloodheaven: {
    id: "bloodheaven", name: TIER7_COMBAT_JOB_NAMES.bloodheaven, tier: 7,
    cultivateProfile: { str: 4, vit: 2, spi: 1 },
    jobBonus: { str: 30, vit: 12, spi: 6 },
    unlock: { prereqs: tier7Prerequisites("bloodheaven") },
  },
  behemoth: {
    id: "behemoth", name: TIER7_COMBAT_JOB_NAMES.behemoth, tier: 7,
    cultivateProfile: { str: 4, dex: 2, vit: 1 },
    jobBonus: { str: 30, dex: 12, vit: 6 },
    unlock: { prereqs: tier7Prerequisites("behemoth") },
  },
  abaddon: {
    id: "abaddon", name: TIER7_COMBAT_JOB_NAMES.abaddon, tier: 7,
    cultivateProfile: { luk: 4, int: 2, spi: 1 },
    jobBonus: { luk: 30, int: 12, spi: 6 },
    unlock: { prereqs: tier7Prerequisites("abaddon") },
  },
  thunderblade: {
    id: "thunderblade", name: TIER7_COMBAT_JOB_NAMES.thunderblade, tier: 7,
    cultivateProfile: { str: 3, int: 3, vit: 1 },
    jobBonus: { str: 20, int: 20, vit: 8 },
    unlock: { prereqs: tier7Prerequisites("thunderblade") },
  },
};

/** 카탈로그의 모든 직업(정의 순서). */
export const V2_JOB_LIST: V2JobDefinition[] = Object.values(V2_JOB_CATALOG);

/**
 * 카탈로그에 questCompleted 추가조건을 쓰는 직업이 하나라도 있나. false 면 호출부가 quest
 * 세이브를 읽을 필요 없음(현 카탈로그=false → 핫패스 state/codex 에 추가 쿼리 0). 미래 직업이
 * questCompleted 를 다는 순간 자동 true → 호출부가 ctx.completedQuestIds 를 로드.
 */
export const CATALOG_USES_QUEST_CONDITION: boolean = V2_JOB_LIST.some((job) =>
  (job.unlock.extraConditions ?? []).some((c) => c.type === "questCompleted"),
);

export const CATALOG_USES_FARMING_LEVEL_CONDITION: boolean = V2_JOB_LIST.some(
  (job) =>
    (job.unlock.extraConditions ?? []).some((c) => c.type === "farmingLevel"),
);

export const CATALOG_USES_COOKING_LEVEL_CONDITION: boolean = V2_JOB_LIST.some(
  (job) =>
    (job.unlock.extraConditions ?? []).some((c) => c.type === "cookingLevel"),
);

export const CATALOG_USES_WOODCUTTING_LEVEL_CONDITION: boolean = V2_JOB_LIST.some(
  (job) =>
    (job.unlock.extraConditions ?? []).some((c) => c.type === "woodcuttingLevel"),
);

export const CATALOG_USES_MINING_LEVEL_CONDITION: boolean = V2_JOB_LIST.some(
  (job) =>
    (job.unlock.extraConditions ?? []).some((c) => c.type === "miningLevel"),
);

/** id → 정의 조회(없으면 undefined). */
export function jobById(id: string): V2JobDefinition | undefined {
  return V2_JOB_CATALOG[id];
}

/**
 * 카탈로그 직업이 현재 숙련도로 해금됐는지 — cumLevel prereqs + extraConditions(stat/quest/kill)
 * 둘 다 검사(#818). 현 카탈로그 직업은 extraConditions 가 비어 prereqs 만 실질 작동.
 */
// 추가 조건 1개 충족 여부(순수). statThreshold=proficiency 만으로, quest/kill=ctx 필요(없으면 미충족).
function extraConditionMet(
  cond: ExtraJobCondition,
  proficiency: V2ProficiencyState,
  ctx: JobUnlockContext | undefined,
  seen: ReadonlySet<string>,
): boolean {
  switch (cond.type) {
    case "statThreshold":
      // 그 스탯의 cultivation cap(투자 천장) — 장비/버프 무관·안정적 해금 게이트.
      return (proficiency.caps[cond.stat] ?? 0) >= cond.min;
    case "questCompleted":
      return ctx?.completedQuestIds?.has(cond.questId) ?? false;
    case "monsterKilled":
      return (ctx?.killCounts?.[cond.monsterId] ?? 0) >= cond.minCount;
    case "farmingLevel":
      return (ctx?.farmingLevel ?? 1) >= cond.min;
    case "cookingLevel":
      return (ctx?.cookingLevel ?? 1) >= cond.min;
    case "woodcuttingLevel":
      return (ctx?.woodcuttingLevel ?? 1) >= cond.min;
    case "miningLevel":
      return (ctx?.miningLevel ?? 1) >= cond.min;
    case "jobUnlocked": {
      if (seen.has(cond.jobId)) return false;
      const prereqJob = V2_JOB_CATALOG[cond.jobId];
      if (!prereqJob) return false;
      return isJobUnlockedInternal(
        prereqJob,
        proficiency,
        ctx,
        new Set([...seen, cond.jobId]),
      );
    }
  }
}

export function isJobUnlocked(
  job: V2JobDefinition,
  proficiency: V2ProficiencyState,
  ctx?: JobUnlockContext,
): boolean {
  return isJobUnlockedInternal(job, proficiency, ctx, new Set([job.id]));
}

/**
 * 해금된 직업에 영구 보상이나 반복 콘텐츠 권한을 부여해도 되는지 판정한다.
 * 7차는 선행 숙련도 충족과 최초 전직 성공이 분리되어 있으므로 jobHistory를
 * 진실 출처로 사용한다. 0~6차는 기존 해금 판정을 그대로 유지한다.
 */
export function isJobContentUnlocked(
  job: V2JobDefinition,
  proficiency: V2ProficiencyState,
  ctx?: JobUnlockContext,
): boolean {
  if (isTier7CombatJobId(job.id)) {
    return (proficiency.jobHistory ?? []).includes(job.id);
  }
  return isJobUnlocked(job, proficiency, ctx);
}

function isJobUnlockedInternal(
  job: V2JobDefinition,
  proficiency: V2ProficiencyState,
  ctx: JobUnlockContext | undefined,
  seen: ReadonlySet<string>,
): boolean {
  for (const [prereqJobId, minCumLevel] of Object.entries(job.unlock.prereqs)) {
    const prerequisite = V2_JOB_CATALOG[prereqJobId];
    const actual = prerequisite
      ? cumLevelForJob(proficiency, prerequisite)
      : (proficiency.groups[prereqJobId]?.cumLevel ?? 0);
    if (actual < (minCumLevel ?? 0)) return false;
  }
  // 추가 조건(quest/stat/kill/farming/jobUnlocked).
  for (const cond of job.unlock.extraConditions ?? []) {
    if (!extraConditionMet(cond, proficiency, ctx, seen)) return false;
  }
  return true;
}

export function unlockedJobCount(
  proficiency: V2ProficiencyState,
  ctx?: JobUnlockContext,
): number {
  return V2_JOB_LIST.filter(
    (job) => job.tier > 0 && isJobContentUnlocked(job, proficiency, ctx),
  ).length;
}

export function unlockedTier7JobCount(
  proficiency: V2ProficiencyState,
  ctx?: JobUnlockContext,
): number {
  return V2_JOB_LIST.filter(
    (job) =>
      isTier7CombatJobId(job.id) && isJobContentUnlocked(job, proficiency, ctx),
  ).length;
}

export function jobUnlockSpBonus(
  proficiency: V2ProficiencyState,
  ctx?: JobUnlockContext,
): number {
  return jobUnlockSpForCount(
    unlockedJobCount(proficiency, ctx),
    unlockedTier7JobCount(proficiency, ctx),
  );
}

// 직업 해금 조건 텍스트(공유 — 전직 화면·직업 도감). 기본 직업=Lv 캡 달성, 상위/하이브리드=부모 숙련도 임계.
//   예: "Lv 100 달성" / "사제 숙련도 1800" / "기사 숙련도 1800, 사제 숙련도 1800"(하이브리드).
export function jobUnlockConditionText(job: V2JobDefinition): string {
  return unlockConditionText(
    job,
    (pid, required) => `${V2_JOB_CATALOG[pid]?.name ?? pid} 숙련도 ${required}`,
  );
}

// 전직 화면·직업 도감의 진행도 표기. 예: "사제 숙련도 640/1,000". 판정은 isJobUnlocked 와 같은 값을 읽는다.
export function jobUnlockProgressText(
  job: V2JobDefinition,
  proficiency: V2ProficiencyState,
): string {
  return unlockConditionText(job, (pid, required) => {
    const prerequisite = V2_JOB_CATALOG[pid];
    const actual = prerequisite
      ? cumLevelForJob(proficiency, prerequisite)
      : (proficiency.groups[pid]?.cumLevel ?? 0);
    return `${prerequisite?.name ?? pid} 숙련도 ${actual.toLocaleString("ko-KR")}/${required.toLocaleString("ko-KR")}`;
  });
}

export type NextAdvanceProficiencyTarget = {
  required: number;
  jobNames: string[];
};

// 사냥 화면 캐릭터 카드의 "다음 전직" 표기. 현재 직업을 선행으로 둔 직업을 현재 직업 숙련도
//   필요값별로 묶어 낮은 값부터 돌려준다. 다른 선행 직업·추가 조건은 전직 화면에서 확인한다.
export function nextAdvanceProficiencyTargets(
  currentJobId: string | null | undefined,
): NextAdvanceProficiencyTarget[] {
  if (!currentJobId) return [];
  const byRequired = new Map<number, string[]>();
  for (const job of V2_JOB_LIST) {
    if (!Object.prototype.hasOwnProperty.call(job.unlock.prereqs, currentJobId)) {
      continue;
    }
    const required = job.unlock.prereqs[currentJobId] ?? 0;
    byRequired.set(required, [...(byRequired.get(required) ?? []), job.name]);
  }
  return [...byRequired.entries()]
    .sort(([a], [b]) => a - b)
    .map(([required, jobNames]) => ({ required, jobNames }));
}

// "다음 전직 4,110/18,000 · 속죄주교". 직업이 셋 이상 묶이면 "대마법사 외 6"으로 줄인다.
export function nextAdvanceLineText(
  target: NextAdvanceProficiencyTarget,
  proficiency: number,
): string {
  const [first, ...rest] = target.jobNames;
  const names =
    rest.length === 0
      ? first
      : rest.length === 1
        ? `${first}·${rest[0]}`
        : `${first} 외 ${rest.length}`;
  const required = target.required.toLocaleString("ko-KR");
  const progress =
    proficiency >= target.required
      ? `${required} 달성`
      : `${proficiency.toLocaleString("ko-KR")}/${required}`;
  return `다음 전직 ${progress} · ${names}`;
}

function unlockConditionText(
  job: V2JobDefinition,
  formatPrereq: (prereqJobId: string, required: number) => string,
): string {
  const prereqs = Object.entries(job.unlock.prereqs);
  const conditions = prereqs.map(([pid, lv]) => formatPrereq(pid, lv ?? 0));
  for (const cond of job.unlock.extraConditions ?? []) {
    if (cond.type === "farmingLevel") conditions.push(`농사 Lv ${cond.min}`);
    if (cond.type === "cookingLevel") conditions.push(`요리 Lv ${cond.min}`);
    if (cond.type === "woodcuttingLevel") conditions.push(`벌목 Lv ${cond.min}`);
    if (cond.type === "miningLevel") conditions.push(`채광 Lv ${cond.min}`);
    if (cond.type === "jobUnlocked") {
      conditions.push(`${V2_JOB_CATALOG[cond.jobId]?.name ?? cond.jobId} 전직`);
    }
  }
  if (conditions.length === 0) return `Lv ${V2_LEVEL_CAP} 달성`;
  return conditions.join(", ");
}

export function isDirectNextJob(
  currentJobId: string | null | undefined,
  job: V2JobDefinition,
): boolean {
  if (!currentJobId || job.id === currentJobId) return false;
  return (
    Object.prototype.hasOwnProperty.call(job.unlock.prereqs, currentJobId) ||
    (job.unlock.extraConditions ?? []).some(
      (cond) => cond.type === "jobUnlocked" && cond.jobId === currentJobId,
    )
  );
}

/**
 * 잠긴 직업의 해금 조건을 공개해도 되는지 판정한다.
 *
 * 현재 선행 직업뿐 아니라 과거에 전직했거나 숙련도를 쌓은 바로 아래 직업도 인정한다.
 * 따라서 다른 직업으로 옮긴 뒤에도 이미 도달한 계보의 다음 조건이 다시 숨지 않는다.
 */
export function isJobUnlockConditionRevealed(
  job: V2JobDefinition,
  proficiency: V2ProficiencyState,
  currentJobId: string | null | undefined,
  unlocked: boolean,
): boolean {
  if (unlocked || job.id === currentJobId) return true;

  const prerequisiteIds = new Set(Object.keys(job.unlock.prereqs));
  for (const condition of job.unlock.extraConditions ?? []) {
    if (condition.type === "jobUnlocked") {
      prerequisiteIds.add(condition.jobId);
    }
  }

  const history = new Set(proficiency.jobHistory ?? []);
  return [...prerequisiteIds].some((prerequisiteId) => {
    if (prerequisiteId === currentJobId || history.has(prerequisiteId)) {
      return true;
    }
    const prerequisite = V2_JOB_CATALOG[prerequisiteId];
    return prerequisite
      ? cumLevelForJob(proficiency, prerequisite) > 0
      : false;
  });
}

// 그 직업에 쌓은 숙련도(표시용) — 직군 자체인 기본 직업은 groups, 직군 아래 별도 전문 직업은
// jobCumLevel. 대부분 tier1=groups/tier2+=jobCumLevel 이지만 수인·골렘은 tier1 이면서
// mutant 직군의 전문 직업이므로 jobCumLevel 을 사용한다. 미적립=0.
export function cumLevelForJob(
  prof: V2ProficiencyState,
  job: V2JobDefinition,
): number {
  const legacyMapping = LEGACY_CLASS_SPEC_BY_JOB[job.id];
  const usesGroupMastery = job.tier <= 1 && legacyMapping?.spec == null;
  return usesGroupMastery
    ? (prof.groups[job.id]?.cumLevel ?? 0)
    : (prof.jobCumLevel?.[job.id] ?? 0);
}

export const V2_FISHING_JOB_IDS = [
  "fisher",
  "angler",
  "masterangler",
  "fullcatchking",
  "seagod",
] as const;
const V2_FISHING_JOB_ID_SET = new Set<string>(V2_FISHING_JOB_IDS);

export function isFishingJobId(jobId: string): boolean {
  return V2_FISHING_JOB_ID_SET.has(jobId);
}

// 전직 이력상 가장 높은 차수의 낚시 직업. 이력 필드 도입 전 캐릭터는
// 기존 jobCumLevel 기록을 전직 증거로 소급 인정하고, 현재 낚시 직업도 항상 인정한다.
export function highestVisitedFishingJobId(
  prof: V2ProficiencyState,
  currentJobId?: string | null,
): string | null {
  const visited = new Set(prof.jobHistory ?? []);
  if (currentJobId && isFishingJobId(currentJobId)) visited.add(currentJobId);
  for (const jobId of V2_FISHING_JOB_IDS) {
    if ((prof.jobCumLevel?.[jobId] ?? 0) > 0) visited.add(jobId);
  }
  return V2_FISHING_JOB_IDS.reduce<string | null>((highest, jobId) => {
    if (!visited.has(jobId)) return highest;
    if (!highest) return jobId;
    return V2_JOB_CATALOG[jobId].tier > V2_JOB_CATALOG[highest].tier
      ? jobId
      : highest;
  }, null);
}

const V2_FARMING_JOB_IDS = new Set([
  "farmer",
  "horticulturist",
  "masterfarmer",
  "harvestking",
  "earthartisan",
]);

export function isFarmingJobId(jobId: string): boolean {
  return V2_FARMING_JOB_IDS.has(jobId);
}

const V2_WOODCUTTING_JOB_IDS = new Set([
  "lumberjack",
  "foresttechnician",
  "masterlumberjack",
  "forestmaster",
  "legendarylumberjack",
]);

export function isWoodcuttingJobId(jobId: string): boolean {
  return V2_WOODCUTTING_JOB_IDS.has(jobId);
}

const V2_MINING_JOB_IDS = new Set([
  "miner",
  "miningtechnician",
  "masterminer",
  "minemaster",
  "legendaryminer",
]);

export function isMiningJobId(jobId: string): boolean {
  return V2_MINING_JOB_IDS.has(jobId);
}

export const V2_COOKING_JOB_IDS = [
  "cook",
  "professionalcook",
  "headchef",
  "masterchef",
  "legendarychef",
] as const;
const V2_COOKING_JOB_ID_SET = new Set<string>(V2_COOKING_JOB_IDS);

export function isCookingJobId(jobId: string): boolean {
  return V2_COOKING_JOB_ID_SET.has(jobId);
}

export function isLifestyleMasteryJobId(jobId: string): boolean {
  return (
    isFishingJobId(jobId) ||
    isFarmingJobId(jobId) ||
    isWoodcuttingJobId(jobId) ||
    isMiningJobId(jobId) ||
    isCookingJobId(jobId)
  );
}

/**
 * 현재 직업에서 재전직할 수 있는 캐릭터 레벨.
 * 생산 직업은 생활 콘텐츠 자체로 숙련도를 쌓으므로 캐릭터 전투 레벨을 요구하지 않는다.
 */
export function rejobRequiredLevel(jobId: string): number {
  return isLifestyleMasteryJobId(jobId) ? 1 : V2_LEVEL_CAP;
}

export function isRootJobSelectable(job: V2JobDefinition): boolean {
  return (
    job.tier > 0 ||
    job.id === "none" ||
    job.id === "survivor" ||
    job.id === "mutant"
  );
}

/** 현재 숙련도로 전직 가능한 직업 목록(전직 UI 용). */
export function unlockedJobs(
  proficiency: V2ProficiencyState,
  ctx?: JobUnlockContext,
): V2JobDefinition[] {
  return V2_JOB_LIST.filter(
    (job) =>
      isRootJobSelectable(job) &&
      isJobContentUnlocked(job, proficiency, ctx),
  );
}

/**
 * 전환 브리지 — 새 직업 id → 옛 (class, specChoice) 저장쌍.
 * 새 카탈로그로 해금 게이트(isJobUnlocked)는 하되, 세이브와 스킬 체인
 * (elementalSkillsForClass)은 PR-5 마이그레이션 전까지 옛 class+specChoice 모델을 그대로
 * 쓰므로 그 변환을 담는다. 옛 spec id 들은 specChoice 브리지 토큰으로만 쓰여 기존 write
 * 경로가 그대로 처리한다. PR-5(마이그레이션)에서 제거 대상.
 *  - tier 1(기본): spec = null (id 동일, warrior/martial/mage/rogue)
 *  - tier 2(상위): 옛 계파 spec id 로 매핑(방패병→knight, 견습기사→gwang …)
 */
export const LEGACY_CLASS_SPEC_BY_JOB: Record<
  string,
  { class: string; spec: string | null }
> = {
  dragonknight: { class: "warrior", spec: "dragonknight" },
  drakeblood: { class: "warrior", spec: "drakeblood" },
  dragonwing: { class: "warrior", spec: "dragonwing" },
  dragonsovereign: { class: "warrior", spec: "dragonsovereign" },
  warrior: { class: "warrior", spec: null },
  martial: { class: "martial", spec: null },
  mage: { class: "mage", spec: null },
  rogue: { class: "rogue", spec: null },
  survivor: { class: "survivor", spec: null },
  mutant: { class: "mutant", spec: null },
  beastkin: { class: "mutant", spec: "beastkin" },
  golem: { class: "mutant", spec: "golem" },
  beastwarrior: { class: "mutant", spec: "beastwarrior" },
  tracker: { class: "mutant", spec: "tracker" },
  bloodtracker: { class: "mutant", spec: "bloodtracker" },
  predator: { class: "mutant", spec: "predator" },
  primalpredator: { class: "mutant", spec: "primalpredator" },
  rockbrawler: { class: "mutant", spec: "rockbrawler" },
  rockgiant: { class: "mutant", spec: "rockgiant" },
  irongolem: { class: "mutant", spec: "irongolem" },
  mountaingolem: { class: "mutant", spec: "mountaingolem" },
  primevalgolem: { class: "mutant", spec: "primevalgolem" },
  alraune: { class: "mutant", spec: "alraune" },
  vinemancer: { class: "mutant", spec: "vinemancer" },
  thornmancer: { class: "mutant", spec: "thornmancer" },
  bloommancer: { class: "mutant", spec: "bloommancer" },
  flowerlord: { class: "mutant", spec: "flowerlord" },
  sacredtree: { class: "mutant", spec: "sacredtree" },
  insectkin: { class: "mutant", spec: "insectkin" },
  beetlewarrior: { class: "mutant", spec: "beetlewarrior" },
  molter: { class: "mutant", spec: "molter" },
  mantisblade: { class: "mutant", spec: "mantisblade" },
  insectking: { class: "mutant", spec: "insectking" },
  imago: { class: "mutant", spec: "imago" },
  symbiote: { class: "mutant", spec: "symbiote" },
  twinborn: { class: "mutant", spec: "twinborn" },
  aberranthunter: { class: "mutant", spec: "aberranthunter" },
  fusionwarrior: { class: "mutant", spec: "fusionwarrior" },
  abysshost: { class: "mutant", spec: "abysshost" },
  perfectsymbiote: { class: "mutant", spec: "perfectsymbiote" },
  camper: { class: "survivor", spec: "camper" },
  ironman: { class: "survivor", spec: "ironman" },
  fisher: { class: "survivor", spec: "fisher" },
  healthtrainer: { class: "survivor", spec: "healthtrainer" },
  farmer: { class: "survivor", spec: "farmer" },
  cook: { class: "survivor", spec: "cook" },
  lumberjack: { class: "survivor", spec: "lumberjack" },
  miner: { class: "survivor", spec: "miner" },
  fieldmedic: { class: "survivor", spec: "fieldmedic" },
  extremesurvivor: { class: "survivor", spec: "extremesurvivor" },
  angler: { class: "survivor", spec: "angler" },
  physicalcoach: { class: "survivor", spec: "physicalcoach" },
  horticulturist: { class: "survivor", spec: "horticulturist" },
  professionalcook: { class: "survivor", spec: "professionalcook" },
  foresttechnician: { class: "survivor", spec: "foresttechnician" },
  miningtechnician: { class: "survivor", spec: "miningtechnician" },
  shieldman: { class: "warrior", spec: "knight" },
  squire: { class: "warrior", spec: "gwang" },
  boxer: { class: "martial", spec: "gigong" },
  monk: { class: "martial", spec: "cheolsan" },
  caster: { class: "mage", spec: "arcane" },
  acolyte: { class: "mage", spec: "cleric" },
  warder: { class: "mage", spec: "warder" },
  assassin: { class: "rogue", spec: "assassin" },
  archer: { class: "rogue", spec: "archery" },
  venomist: { class: "rogue", spec: "venomist" },
  // tier 3 — 새 spec id(옛 계파 아님, 식별 전용). jobIdFromLegacy 가 (class,spec)→jobId 로 왕복.
  paladin: { class: "warrior", spec: "paladin" },
  duelist: { class: "warrior", spec: "duelist" },
  brawler: { class: "martial", spec: "brawler" },
  magus: { class: "mage", spec: "magus" },
  shaman: { class: "mage", spec: "shaman" },
  ranger: { class: "rogue", spec: "ranger" },
  // tier 3 두 번째 갈래 — 새 unique spec id(= jobId).
  guardian: { class: "warrior", spec: "guardian" },
  berserker: { class: "warrior", spec: "berserker" },
  warmonk: { class: "martial", spec: "warmonk" },
  bishop: { class: "mage", spec: "bishop" },
  ritualist: { class: "mage", spec: "ritualist" },
  shadow: { class: "rogue", spec: "shadow" },
  venomancer: { class: "rogue", spec: "venomancer" },
  // tier 3 하이브리드(전사×마법) — 저장 class=전사(첫 prereq), spec=고유 id. 마법 prereq 은
  //   해금 게이트일 뿐 저장 class 가 아니다(왕복 = jobIdFromLegacy("warrior","templar")→templar).
  templar: { class: "warrior", spec: "templar" },
  // 하이브리드 2호 마검사 — 저장 class=전사(첫 prereq=기사의 직군), spec=고유 id. magus prereq 은
  //   해금 게이트일 뿐 저장 class 아님. 왕복 = jobIdFromLegacy("warrior","spellblade")→spellblade.
  spellblade: { class: "warrior", spec: "spellblade" },
  bloodtemplar: { class: "warrior", spec: "bloodtemplar" }, // 광전사×사제 하이브리드
  confessor: { class: "rogue", spec: "confessor" },
  atonementbishop: { class: "rogue", spec: "atonementbishop" },
  darksaint: { class: "rogue", spec: "darksaint" },
  darkpriest: { class: "rogue", spec: "darkpriest" }, // 그림자×사제 하이브리드
  // tier 4 — 새 unique spec id.
  veteran: { class: "warrior", spec: "veteran" },
  sensei: { class: "martial", spec: "sensei" },
  sage: { class: "mage", spec: "sage" },
  firemage: { class: "mage", spec: "firemage" },
  geomancer: { class: "mage", spec: "geomancer" },
  tectomancer: { class: "mage", spec: "tectomancer" },
  pyromancer: { class: "mage", spec: "pyromancer" },
  infernomancer: { class: "mage", spec: "infernomancer" },
  electromancer: { class: "mage", spec: "electromancer" },
  thundersovereign: { class: "mage", spec: "thundersovereign" },
  frostmage: { class: "mage", spec: "frostmage" },
  lightningmage: { class: "mage", spec: "lightningmage" },
  windmage: { class: "mage", spec: "windmage" },
  aeromancer: { class: "mage", spec: "aeromancer" },
  stormbringer: { class: "mage", spec: "stormbringer" },
  earthmage: { class: "mage", spec: "earthmage" },
  runecaster: { class: "mage", spec: "runecaster" }, // 마법 4차 세 번째 갈래(문장 시너지)
  archshaman: { class: "mage", spec: "archshaman" }, // 마법 4차 네 번째 갈래(주술사 계승·마법취약)
  archbishop: { class: "mage", spec: "archbishop" }, // 마법 4차 다섯 번째 갈래(대사제 계승·성직자)
  spellsealer: { class: "mage", spec: "spellsealer" }, // 결계사 4차 — 진법사 계승·봉마 특화
  chief: { class: "rogue", spec: "chief" },
  warden: { class: "warrior", spec: "warden" }, // 전사 4차 두 번째 갈래(가디언 계승·방어 탱)
  warlord: { class: "warrior", spec: "warlord" }, // 전사 4차 세 번째 갈래(광전사 계승·저HP 딜)
  phantom: { class: "rogue", spec: "phantom" }, // 도적 4차 두 번째 갈래(그림자 계보·기습)
  venomlord: { class: "rogue", spec: "venomlord" }, // 도적 4차 세 번째 갈래(독술 계보·부식)
  battlemonk: { class: "martial", spec: "battlemonk" }, // 무도 4차 두 번째 갈래(무승 계승·탱)
  rescueexpert: { class: "survivor", spec: "rescueexpert" },
  returner: { class: "survivor", spec: "returner" },
  masterangler: { class: "survivor", spec: "masterangler" },
  mastertrainer: { class: "survivor", spec: "mastertrainer" },
  masterfarmer: { class: "survivor", spec: "masterfarmer" },
  headchef: { class: "survivor", spec: "headchef" },
  masterlumberjack: { class: "survivor", spec: "masterlumberjack" },
  masterminer: { class: "survivor", spec: "masterminer" },
  crusader: { class: "warrior", spec: "crusader" }, // 성기사 4차 — 저장 class=전사, spec=고유 id
  radiantknight: { class: "warrior", spec: "radiantknight" },
  dawnpaladin: { class: "warrior", spec: "dawnpaladin" },
  runeknight: { class: "warrior", spec: "runeknight" }, // 마검사 4차 — 저장 class=전사, spec=고유 id
  spellswordmaster: { class: "warrior", spec: "spellswordmaster" },
  spellswordemperor: { class: "warrior", spec: "spellswordemperor" },
  crimsontemplar: { class: "warrior", spec: "crimsontemplar" }, // 혈성기사 4차 — 방어와 회복 억제의 탱딜
  contender: { class: "warrior", spec: "contender" },
  // tier 5 — 핵심 5개 상급 심화 직업.
  swordmaster: { class: "warrior", spec: "swordmaster" },
  undefeated: { class: "warrior", spec: "undefeated" },
  ironknight: { class: "warrior", spec: "ironknight" },
  overlord: { class: "warrior", spec: "overlord" },
  arcanist: { class: "mage", spec: "arcanist" },
  elementallord: { class: "mage", spec: "elementallord" },
  cryomancer: { class: "mage", spec: "cryomancer" },
  inscriber: { class: "mage", spec: "inscriber" },
  marksman: { class: "rogue", spec: "marksman" },
  nightshade: { class: "rogue", spec: "nightshade" },
  saint: { class: "mage", spec: "saint" },
  grandwarder: { class: "mage", spec: "grandwarder" },
  plaguebringer: { class: "rogue", spec: "plaguebringer" },
  dragonfist: { class: "martial", spec: "dragonfist" },
  adamantmonk: { class: "martial", spec: "adamantmonk" },
  immortal: { class: "survivor", spec: "immortal" },
  championmaker: { class: "survivor", spec: "championmaker" },
  fullcatchking: { class: "survivor", spec: "fullcatchking" },
  harvestking: { class: "survivor", spec: "harvestking" },
  masterchef: { class: "survivor", spec: "masterchef" },
  forestmaster: { class: "survivor", spec: "forestmaster" },
  minemaster: { class: "survivor", spec: "minemaster" },
  transcendent: { class: "warrior", spec: "transcendent" },
  bloodlord: { class: "warrior", spec: "bloodlord" },
  calamitycaller: { class: "mage", spec: "calamitycaller" },
  // tier 6 — 5차 직업 계승.
  fortressknight: { class: "warrior", spec: "fortressknight" },
  swordsaint: { class: "warrior", spec: "swordsaint" },
  grandchampion: { class: "warrior", spec: "grandchampion" },
  hegemon: { class: "warrior", spec: "hegemon" },
  archmage: { class: "mage", spec: "archmage" },
  primordialmage: { class: "mage", spec: "primordialmage" },
  frostsovereign: { class: "mage", spec: "frostsovereign" },
  lawweaver: { class: "mage", spec: "lawweaver" },
  savior: { class: "mage", spec: "savior" },
  lawguardian: { class: "mage", spec: "lawguardian" },
  doomprophet: { class: "mage", spec: "doomprophet" },
  heavenlybow: { class: "rogue", spec: "heavenlybow" },
  blackmoon: { class: "rogue", spec: "blackmoon" },
  myriadvenom: { class: "rogue", spec: "myriadvenom" },
  celestialdragon: { class: "martial", spec: "celestialdragon" },
  vajraarhat: { class: "martial", spec: "vajraarhat" },
  eternal: { class: "survivor", spec: "eternal" },
  legendarytrainer: { class: "survivor", spec: "legendarytrainer" },
  seagod: { class: "survivor", spec: "seagod" },
  earthartisan: { class: "survivor", spec: "earthartisan" },
  legendarychef: { class: "survivor", spec: "legendarychef" },
  legendarylumberjack: { class: "survivor", spec: "legendarylumberjack" },
  legendaryminer: { class: "survivor", spec: "legendaryminer" },
  blooddemon: { class: "warrior", spec: "blooddemon" },
  absolute: { class: "warrior", spec: "absolute" },
  // tier 7 — 첫 선행 계보 직군을 저장 class로 사용하고 고유 spec으로 왕복한다.
  dreadnought: { class: "warrior", spec: "dreadnought" },
  shadowblade: { class: "warrior", spec: "shadowblade" },
  ruinblade: { class: "warrior", spec: "ruinblade" },
  skyascendant: { class: "rogue", spec: "skyascendant" },
  primordialsage: { class: "mage", spec: "primordialsage" },
  paragon: { class: "warrior", spec: "paragon" },
  aegis: { class: "warrior", spec: "aegis" },
  seraphim: { class: "mage", spec: "seraphim" },
  dragonlord: { class: "warrior", spec: "dragonlord" },
  tempest: { class: "mage", spec: "tempest" },
  titan: { class: "mage", spec: "titan" },
  runelord: { class: "mage", spec: "runelord" },
  bloodheaven: { class: "warrior", spec: "bloodheaven" },
  behemoth: { class: "mutant", spec: "behemoth" },
  abaddon: { class: "rogue", spec: "abaddon" },
  thunderblade: { class: "warrior", spec: "thunderblade" },
};

/**
 * 사라진 옛 계파(상위 3→2 압축에서 흡수) → 같은 직업의 생존 계파 id.
 * PR-5 마이그레이션 — 세이브는 안 건드리고 로드/해석 시점에만 정규화한다(브리지 영구 유지·
 * 저위험). 예: 검투사(gladiator) 세이브 → 견습 기사(squire) 로 해석. 흡수 매핑은 docs §7.
 */
export const DROPPED_SPEC_TO_SURVIVING: Record<string, string> = {
  gladiator: "gwang", // 검투사 → 견습 기사
  yeonhwan: "gigong", // 연환 → 권사
  battlemage: "arcane", // 워메이지 → 술사
  venom: "assassin", // 독사 → 자객
  elementalist: "firemage", // 옛 원소술사 → 화염 마법사(숙련도도 parse 시 이관)
};

/**
 * 역브리지 — 옛 (class, specChoice) → 새 직업 id. 현재 직업 식별/표시용(전직 UI·derive).
 * LEGACY_CLASS_SPEC_BY_JOB 의 역. 사라진 계파는 DROPPED_SPEC_TO_SURVIVING 으로 정규화 후
 * 조회(세이브 불변). 그래도 못 찾으면 base class id 폴백(알 수 없는 옛 id·none). 브리지 영구 유지.
 */
export function jobIdFromLegacy(cls: string, spec: string | null): string {
  // 사라진 계파는 흡수처 생존 계파로 정규화(세이브 불변, 해석 시점만).
  const normSpec =
    spec != null ? (DROPPED_SPEC_TO_SURVIVING[spec] ?? spec) : null;
  for (const [jobId, m] of Object.entries(LEGACY_CLASS_SPEC_BY_JOB)) {
    if (m.class === cls && m.spec === normSpec) return jobId;
  }
  return cls; // 폴백 — 기본 직업 id(또는 none)
}

/**
 * 수행 프로필을 선택할 수 있는 실제 방문 직업인지 판정한다.
 * jobHistory 도입 전 저장은 해당 직업 숙련도를 방문 증거로 소급 인정한다.
 */
export function isVisitedJob(
  proficiency: V2ProficiencyState,
  currentJobId: string | null | undefined,
  jobId: string,
): boolean {
  const job = V2_JOB_CATALOG[jobId];
  if (!job || !isRootJobSelectable(job)) return false;
  return (
    jobId === currentJobId ||
    (proficiency.jobHistory ?? []).includes(jobId) ||
    cumLevelForJob(proficiency, job) > 0
  );
}

/** 선택 직업의 수행 횟수·숙련도 회계에 사용할 레거시 직군 키. */
export function cultivationGroupForJob(jobId: string): string | null {
  if (!V2_JOB_CATALOG[jobId]) return null;
  if (jobId === "none") return "none";
  return LEGACY_CLASS_SPEC_BY_JOB[jobId]?.class ?? null;
}
