import { V2_CULTIVATE_PROFILE } from "./cultivateProfiles";
import { masteryStartingStats } from "./statGrowthMastery";
import { V2_BASE_STATS } from "./v2Stats";
import { V2_CORE_LOOP_V2, V2_LEVEL_CAP } from "./coreLoopConfig";

// v2 직업 숙련도 + 수행(스탯 cap). 설계: docs/v2-proficiency-redesign.md §3·§4.
//
// 직업군 키 = 그 직업군의 1차 직업 id (tier1ClassOf, 예: warrior). none(모험가) 숙련도 적립 없음.
// 저장: proficiency.v2 = {
//   points: number,                                                // 숙달 포인트(캐릭터 단일 잔액)
//   groups: { [tier1classId]: { cultivations, tier, cumLevel } },
//   lifeStartStats: { [stat]: number },                         // 현재 생애 시작 스냅샷
//   caps:   { [stat]: number },                                    // 수행으로 올린 stat cap
// }
//   - points = 숙달 포인트(사용가능 잔액). 승리당 +proficiencyPerKillAtDepth(깊이 밴드 비례 2~5),
//     수행·스킬학습에 소모. 🔑 caps/grown 처럼 캐릭터 전역(직군 무관) — 전직해도 유지.
//     (2026-06 통합: 옛 earned 누적/spent 분리 폐지 → 단일 잔액. 2026-06-27: 옛 직군별 points 를
//      전역으로 승격 — 재전직 시 잔액이 0 으로 보이던 문제 해소. parse 가 옛 직군별을 합산 이관.)
//   - cultivations(수행 횟수) · tier(레거시 차수/평탄화값) · cumLevel(직군 숙련도, 전직 입력)은 직군별.
//   - statFloorLevels 는 구형 시작값의 1회 이관용으로만 읽는다.
//   - cap 미지정 = V2_STAT_CAP_BASE.

import { V2_STAT_KEYS, type V2StatKey } from "./v2StatKeys";
import {
  parseLifeResourceGrowth,
  resetLifeResourceLevels,
  type V2LifeResourceGrowth,
} from "./lifeResourceGrowth";
import { parseV2Class } from "./classes";
import { themeIndexForDepth } from "./dungeon";
import { V2_JOB_CATALOG } from "./v2JobCatalog";

export type V2ProficiencyGroup = {
  cultivations: number;
  tier: number; // 그 직업군에서 도달한 최고 차수(1~4). floor tierMult 에 사용.
  // 직군 숙련도 — 사냥 승리마다 +1(전직 리셋에도 불변). 전직 게이트 입력(2026-06).
  cumLevel: number;
};
export type LiberationCycleGrowth = { hp: number; mp: number };
export type V2ProficiencyState = {
  // 숙달 포인트 — 캐릭터 단일 잔액(승리당 적립, 수행·스킬학습에 소모). caps 처럼 전역(전직 무관).
  //   옛 직군별 points 는 parse 시 전부 합산해 이관(2026-06-27).
  points: number;
  groups: Record<string, V2ProficiencyGroup>;
  // 구형 시작값 이관용 기록. 신규 성장에서는 적립하거나 시작값 계산에 사용하지 않는다.
  // 필드 도입 전 저장값은 parse 시 당시 floor 입력(balanceCumLevel(cumLevel))으로 1회 고정한다.
  statFloorLevels: Record<string, number>;
  /** 현재 생애의 시작 스탯. 수행 한계 적용 전이며 재전직 때만 다시 계산한다. */
  lifeStartStats?: Record<V2StatKey, number>;
  caps: Partial<Record<V2StatKey, number>>;
  grown: Partial<Record<V2StatKey, number>>; // 랜덤 레벨 성장 누적분(1차 스탯).
  /** 현재 재전직 주기에 장비 해방으로 영구 누적한 최대 HP·MP. 재전직 시 0으로 초기화한다. */
  liberationCycleGrowth: LiberationCycleGrowth;
  /** 문장으로 얻은 현재 생애의 HP·MP. 장착 해제 시 유지하며 재전직 시 초기화. */
  emblemCycleGrowth?: LiberationCycleGrowth;
  // 폐기된 수행 재분배 저장 필드. 과거 저장 형식 호환을 위해 0으로만 유지한다.
  growthRespecPoints?: number;
  // 직업별 숙련도 — 특정 직업(예: 기사·사제)으로 쌓은 승리 수. groups(직군 숙련도)와 별개.
  //   하이브리드 직업 해금 게이트 입력(직군이 아니라 특정 상위 직업의 깊이를 요구). 승리당 +1.
  //   성장에는 이 개별 직업 기록만 프로필 가중치로 반영한다. 직군 총계는 다시 더하지 않는다.
  jobCumLevel?: Record<string, number>;
  // 직접 전직해 본 직업 id. 현재 직업을 벗어난 후에도 생활 콘텐츠 숙련도를
  // 이력상 가장 높은 차수의 직업에 귀속시키는 데 사용한다. 순서는 최초 기록 순서.
  jobHistory?: string[];
  // 숙련도 스케일 마이그레이션 버전.
  // 1 = 레벨 기반 cumLevel → 승리 기반 숙련도 전환 보정(×6), 2 = 요구치 1.5배 상향 보정(총 ×9) 적용.
  masteryScaleVersion?: number;
  // 성장 규칙 마이그레이션 버전.
  // 1 = 레벨업 성장량 5→3 및 기존 grown 75% 압축 적용.
  growthScaleVersion?: number;
  /** 현재 전투 생애의 확정 HP·MP 굴림. 미지정이면 다음 전투 재전직까지 레거시 자원 공식을 쓴다. */
  lifeResourceGrowth?: V2LifeResourceGrowth;
  // 환생(재전직) 횟수 — 만렙을 요구하는 전투직에서 출발한 advance-class 환생마다 +1.
  // Lv.1에서 반복 가능한 생활직 전환은 업적 악용을 막기 위해 기록하지 않는다. cumLevel 과 별개의 "행동" 신호:
  //   윤회의 길 첫 퀘스트("다시 태어나다")가 cumLevel 임계(레벨캡+1) 대신 이 카운터로 "환생 1회"를
  //   판정해, 같은 직업 재전직만으로도 깨지게 한다(한 생애 cumLevel ~99 < 101 사각지대 해소).
  reincarnations?: number;
  // 현재 수행 한계치에 실제로 사용한 숙달 포인트. 수행 초기화 시 이 금액을 전액 환급한다.
  // 도입 전 저장값은 parse 시 현재 한계치·수행 횟수로 1회 추정한 뒤 ledgerVersion=1로 정규화한다.
  cultivationPointsSpent?: number;
  cultivationResetCount?: number;
  cultivationLedgerVersion?: number;
};

// §10 다이얼.
// 승리당 숙달 포인트 — 초반은 유지하고 최상위 사냥터의 성장 보상을 강화한다.
// 들판~심층 동굴 2 / 잊힌 성소~백골 고원 3 / 폭풍 산맥~심해 폐허 4 /
// 천공 균열 이후 5. 직업 숙련도(+1/승리)는 사냥터와 관계없이 그대로 유지한다.
export const V2_PROFICIENCY_PER_KILL_BASE = 2;
export function proficiencyPerKillAtDepth(depth: number): number {
  const themeIndex = themeIndexForDepth(depth);
  if (themeIndex >= 12) return 5; // 천공 균열·별의 무덤
  if (themeIndex >= 10) return 4; // 폭풍 산맥~심해 폐허
  if (themeIndex >= 4) return 3; // 잊힌 성소~백골 고원
  return V2_PROFICIENCY_PER_KILL_BASE;
}
// 스탯 한계치는 저점(floor)과 독립적인 절대치다. 신규 캐릭터는 60에서 시작하고,
// 수행으로 올린 이득만 더해진다. 레벨 누적으로 저점이 올라가더라도 한계치는 올라가지
// 않으며, 실제 스탯은 floor + grown 결과를 이 한계치로 클램프한다.
export const V2_STAT_CAP_BASE = 60;

// 수행 1회 cap 헤드룸 상승 — 직군 프로필(합 4 고정 = 비용/economy 불변). 키 = job(tier1ClassOf).
// 각 직군의 전문화 서브스탯을 함께 담아 자유 수행 없이도 전문화별 스탯을 커버(예 도적 dex+luk = 궁수+암살).
// 🔑 키가 4직군에 한정되지 않는다 — 직군 밖 직업(none 등, 향후 추가될 무소속 직업)도 여기 프로필만
//   있으면 수행 가능(수행 라우트/적립이 V2_CULTIVATE_PROFILE 존재로 게이트). 2026-06-22.
export { V2_CULTIVATE_PROFILE } from "./cultivateProfiles";

// 하이브리드(교차 직군) 직업의 수행 프로필 — 직업 id 키(직군 아님). 하이브리드는 저장 class 가
//   첫 prereq 의 직군(예: 마검사·성기사 둘 다 전사)이라, 직군 프로필(V2_CULTIVATE_PROFILE)만 쓰면
//   정체성 축을 수행으로 못 키운다(마검사는 검+마법인데 전사 프로필이라 INT 가 안 오르고, 성기사는
//   기사+사제인데 SPI 대신 DEX 가 오름). 직업 id 별 오버라이드로 정체성 축의 cap 을 올린다.
//   값은 V2_JOB_CATALOG[id].cultivateProfile 와 동일해야 하며 v2JobCatalog.test 가 동기화를 보증한다.
//   1~4차는 합 4, 5차는 합 5, 6차는 합 6으로 차수별 수행 성장량을 통일한다.
export const V2_HYBRID_CULTIVATE_PROFILE: Record<
  string,
  Partial<Record<V2StatKey, number>>
> = {
  dragonknight: { str: 2, vit: 1, dex: 1 }, // 용기사
  drakeblood: { str: 2, vit: 2 }, // 용혈기사
  dragonwing: { str: 3, vit: 2 }, // 용익기사
  dragonsovereign: { str: 3, vit: 3 }, // 용왕기사
  spellblade: { str: 2, int: 2 }, // 마검사 — 검(str) + 마법(int)
  templar: { str: 2, vit: 1, spi: 1 }, // 성기사 — 기사 힘·활력 + 사제 정신
  bloodtemplar: { str: 2, vit: 1, spi: 1 }, // 혈성기사 — 광전사의 힘·활력 + 사제 정신
  crimsontemplar: { str: 2, vit: 1, spi: 1 }, // 진홍성기사 — 혈성기사 심화
  bloodlord: { str: 3, vit: 1, spi: 1 }, // 혈성군주 — 혈성기사 최종형
  blooddemon: { str: 3, vit: 2, spi: 1 }, // 혈마 — 혈성군주 최종형, 피의 순환 탱딜
  darkpriest: { luk: 2, spi: 1, int: 1 }, // 암흑사제 — 그림자의 행운 + 사제 정신·지능
  elementallord: { int: 3, spi: 2 }, // 원소군주 — 원소술사 심화, 순수 속성 마법 중심
  inscriber: { int: 3, spi: 2 }, // 각인술사 — 문장술사 심화, 문장 조합형 마법 중심
  crusader: { str: 2, vit: 1, spi: 1 }, // 성전사 — 성기사 심화, 방어·회복 축 유지
  radiantknight: { str: 2, vit: 2, spi: 1 }, // 성휘기사 — 방어·치유를 함께 키우는 성기사 5차
  dawnpaladin: { str: 2, vit: 2, spi: 2 }, // 여명성기사 — 힘·활력·정신 균형의 성기사 6차
  runeknight: { str: 2, int: 2 }, // 룬 기사 — 마검사 심화, 검(str) + 마법(int)
  transcendent: { str: 1, vit: 1, dex: 1, int: 1, spi: 1 }, // 초월자 — 행운을 제외한 5능력 균형
  absolute: { str: 1, vit: 1, dex: 1, int: 1, spi: 1, luk: 1 }, // 절대자 — 초월자의 올스탯 균형 완성
  fortressknight: { vit: 4, str: 2 }, // 성채기사 — 철벽기사 최종형, 방어 중심
  swordsaint: { str: 3, dex: 2, vit: 1 }, // 검성 — 검호 최종형, 힘과 정밀 중심
  hegemon: { str: 3, vit: 2, luk: 1 }, // 패황 — 패왕 최종형, 힘·광기·치명 중심
  archmage: { int: 4, spi: 2 }, // 대마도사 — 비전술사 최종형, 지능 집중 마법
  lawweaver: { int: 3, spi: 3 }, // 법칙술사 — 각인술사 최종형, 문장 조합과 해방 중심
  savior: { spi: 3, int: 2, vit: 1 }, // 구원자 — 성자 최종형, 치유와 생존 보조 중심
  calamitycaller: { int: 3, spi: 1, luk: 1 }, // 재앙술사 — 대주술사 심화, 저주·재앙 디버프 중심
  doomprophet: { int: 3, spi: 2, luk: 1 }, // 종말예언자 — 재앙술사 최종형, 종말 선고와 침식 중심
  dragonfist: { str: 3, dex: 1, vit: 1 }, // 권황 — 권룡 계보의 연격·보법 중심
  celestialdragon: { str: 3, dex: 2, vit: 1 }, // 천룡권성 — 권황 최종형, 힘과 민첩 중심
  vajraarhat: { vit: 3, spi: 2, str: 1 }, // 금강나한 — 금강승 최종형, 내구와 기백 중심
};

// 단일 직군 안에서도 공용 프로필과 역할 축이 크게 다른 전문 계보의 수행 오버라이드.
// 방패는 VIT, 공격 마법은 INT, 궁술은 DEX, 암살은 LUK에 집중해 공용 균등 프로필과 구분한다.
// 값은 V2_JOB_CATALOG[id].cultivateProfile 과 동일해야 하며 차수별 총 성장량은 유지한다.
export const V2_SPECIALIZED_CULTIVATE_PROFILE: Record<
  string,
  Partial<Record<V2StatKey, number>>
> = {
  shieldman: { vit: 3, str: 1 },
  guardian: { vit: 3, str: 1 },
  warden: { vit: 3, str: 1 },
  ironknight: { vit: 4, str: 1 },
  fortressknight: { vit: 4, str: 2 },
  caster: { int: 3, spi: 1 },
  magus: { int: 3, spi: 1 },
  sage: { int: 3, spi: 1 },
  arcanist: { int: 4, spi: 1 },
  archmage: { int: 4, spi: 2 },
  archer: { dex: 3, luk: 1 },
  ranger: { dex: 3, luk: 1 },
  chief: { dex: 3, luk: 1 },
  marksman: { dex: 4, luk: 1 },
  heavenlybow: { dex: 4, luk: 2 },
  assassin: { luk: 3, dex: 1 },
  shadow: { luk: 3, dex: 1 },
  phantom: { luk: 3, dex: 1 },
  nightshade: { luk: 4, dex: 1 },
  blackmoon: { luk: 4, dex: 2 },
  beastwarrior: { str: 2, dex: 2 },
  tracker: { str: 2, dex: 2 },
  bloodtracker: { str: 2, dex: 2 },
  predator: { str: 3, dex: 2 },
  primalpredator: { str: 3, dex: 2, vit: 1 },
  rockbrawler: { vit: 2, str: 2 },
  rockgiant: { vit: 2, str: 2 },
  irongolem: { vit: 2, str: 2 },
  mountaingolem: { vit: 3, str: 2 },
  primevalgolem: { vit: 3, str: 2, spi: 1 },
  vinemancer: { spi: 2, int: 2 },
  thornmancer: { spi: 2, int: 2 },
  bloommancer: { spi: 2, int: 2 },
  flowerlord: { spi: 3, int: 2 },
  sacredtree: { spi: 3, int: 2, vit: 1 },
  beetlewarrior: { dex: 2, vit: 2 },
  molter: { dex: 2, vit: 2 },
  mantisblade: { dex: 2, vit: 2 },
  insectking: { dex: 3, vit: 2 },
  imago: { dex: 3, vit: 2, str: 1 },
  twinborn: { luk: 2, vit: 2 },
  aberranthunter: { luk: 2, vit: 2 },
  fusionwarrior: { luk: 2, vit: 2 },
  abysshost: { luk: 3, vit: 2 },
  perfectsymbiote: { luk: 3, vit: 2, str: 1 },
};

// 캐릭터의 실효 수행 프로필 — 전문 계보, 고차 직업, 하이브리드 순으로 직업 전용값을 사용한다.
//   해당하지 않거나 jobId가 없으면 직군(group) 프로필로 폴백한다. 포인트·횟수 회계는 여전히
//   직군(group)으로 하며 cap만 직업 정체성대로 올린다(회계 그룹과 cap 프로필 분리).
export function effectiveCultivateProfile(
  group: string,
  jobId?: string | null,
): Partial<Record<V2StatKey, number>> | undefined {
  const job = jobId ? V2_JOB_CATALOG[jobId] : undefined;
  if (jobId && V2_SPECIALIZED_CULTIVATE_PROFILE[jobId]) {
    return V2_SPECIALIZED_CULTIVATE_PROFILE[jobId];
  }
  if (group === "mutant" && job?.tier === 1) {
    return job.cultivateProfile;
  }
  if (job && job.tier >= 5) {
    return job.cultivateProfile;
  }
  if (jobId && V2_HYBRID_CULTIVATE_PROFILE[jobId]) {
    return V2_HYBRID_CULTIVATE_PROFILE[jobId];
  }
  return V2_CULTIVATE_PROFILE[group];
}

// 수행 비용(숙달 포인트) — 횟수 비례가 아니라 "올린 cap 헤드룸 총합" 비례(§10 다이얼).
// 크리티컬 다중 수행이 더 많은 cap 을 한 번에 올리면 그만큼 다음 비용도 비싸진다(자연 throttle).
// PER_CAP 1.5→5(2026-06): 숙달 포인트가 floor·전직 게이트에서 분리되고 수행 연료로만 남으며
// 과잉 → cap 인플레(t4 245). 비용계수 상향으로 diminishing 강화 → t4 cap ~169(옛 총cap 복귀).
// PER_CAP 5→10(2026-07): 주간·고난도 루프 확장 후 수행 체감 비용이 낮아져 장기 sink 를 보강.
// PER_CAP 10→15(2026-07): 초회 비용은 유지하되 반복 수행의 증가 폭을 50% 높여 후반 cap 팽창을 억제.
// PER_CAP 15→6(2026-07): 반복 수행의 비용 부담을 완화.
export const V2_CULT_COST_BASE = 8;
export const V2_CULT_COST_PER_CAP = 6;
export const V2_CULTIVATION_RESET_GOLD_COST = 15_000_000;
export function cultivationCost(totalCapGains: number): number {
  return Math.round(
    V2_CULT_COST_BASE + Math.max(0, totalCapGains) * V2_CULT_COST_PER_CAP,
  );
}

export function cultivationResetGoldCost(resetCount: number): number {
  return Math.max(0, Math.floor(Number(resetCount) || 0)) === 0
    ? 0
    : V2_CULTIVATION_RESET_GOLD_COST;
}

// 원장 도입 전 수행분의 1회성 호환 추정. 당시에는 수행별 비용·배수 순서를 저장하지 않아
// 정확한 역산이 불가능하므로, 최종 한계치가 전체 수행에 고르게 누적됐다고 보고 비용 곡선의
// 누적 면적을 계산한다. 이후 수행은 cultivationPointsSpent 에 실제 차감액을 그대로 기록한다.
export function estimateLegacyCultivationSpend(
  totalGains: number,
  cultivationCount: number,
): number {
  const gains = Math.max(0, Math.floor(Number(totalGains) || 0));
  if (gains <= 0) return 0;
  const count = Math.max(1, Math.floor(Number(cultivationCount) || 0));
  const estimate =
    count * V2_CULT_COST_BASE +
    (V2_CULT_COST_PER_CAP * gains * (count - 1)) / 2;
  return Math.min(Number.MAX_SAFE_INTEGER, Math.max(0, Math.round(estimate)));
}

// 특별 수행 — 낮은 확률로 1회 비용에 여러 배 cap 상승. 누적 임계(rng < p) 순.
// ×3 = 대성공, ×5 = 각성. 확률과 배수는 이름과 별개로 이 표가 단일 진실 출처다.
export const V2_CULT_CRIT_TABLE: { p: number; mult: number }[] = [
  { p: 0.015, mult: 5 }, // 1.5% — 각성
  { p: 0.095, mult: 3 }, // +8% (누적 9.5%) — 대성공
];

export function cultivationOutcomeLabel(mult: number): string | null {
  if (mult === 5) return "각성";
  if (mult === 3) return "대성공";
  return null;
}

export function rollCultivationMult(rng: () => number): number {
  const r = rng();
  for (const { p, mult } of V2_CULT_CRIT_TABLE) {
    if (r < p) return mult;
  }
  return 1;
}

function posInt(raw: unknown): number {
  return typeof raw === "number" && Number.isFinite(raw)
    ? Math.max(0, Math.floor(raw))
    : 0;
}

export function emptyProficiency(): V2ProficiencyState {
  return {
    points: 0,
    groups: {},
    statFloorLevels: {},
    caps: {},
    grown: {},
    liberationCycleGrowth: { hp: 0, mp: 0 },
    growthRespecPoints: 0,
    jobCumLevel: {},
    jobHistory: [],
    masteryScaleVersion: 2,
    growthScaleVersion: 1,
    reincarnations: 0,
    cultivationPointsSpent: 0,
    cultivationResetCount: 0,
    cultivationLedgerVersion: 1,
  };
}

function parseStatMap(raw: unknown): Partial<Record<V2StatKey, number>> {
  const out: Partial<Record<V2StatKey, number>> = {};
  if (raw && typeof raw === "object") {
    const obj = raw as Record<string, unknown>;
    for (const stat of V2_STAT_KEYS) {
      const v = obj[stat];
      if (typeof v === "number" && Number.isFinite(v) && v > 0) {
        out[stat] = Math.floor(v);
      }
    }
  }
  return out;
}

export const V2_GROWN_LEGACY_KEEP_PCT = 0.75;

export function compressLegacyGrownStats(
  grown: Partial<Record<V2StatKey, number>>,
): Partial<Record<V2StatKey, number>> {
  const out: Partial<Record<V2StatKey, number>> = {};
  for (const stat of V2_STAT_KEYS) {
    const v = grown[stat] ?? 0;
    const next = Math.floor(v * V2_GROWN_LEGACY_KEEP_PCT);
    if (next > 0) out[stat] = next;
  }
  return out;
}

export function parseProficiency(raw: unknown): V2ProficiencyState {
  if (!raw || typeof raw !== "object") return emptyProficiency();
  const obj = raw as {
    points?: unknown;
    groups?: unknown;
    statFloorLevels?: unknown;
    lifeStartStats?: unknown;
    caps?: unknown;
    grown?: unknown;
    liberationCycleGrowth?: unknown;
    emblemCycleGrowth?: unknown;
    growthRespecPoints?: unknown;
    jobCumLevel?: unknown;
    jobHistory?: unknown;
    masteryScaleVersion?: unknown;
    growthScaleVersion?: unknown;
    lifeResourceGrowth?: unknown;
    reincarnations?: unknown;
    cultivationPointsSpent?: unknown;
    cultivationResetCount?: unknown;
    cultivationLedgerVersion?: unknown;
  };
  const hasLegacyScaledFields =
    (!!obj.groups && typeof obj.groups === "object") ||
    (!!obj.jobCumLevel && typeof obj.jobCumLevel === "object");
  const masteryScaleVersion =
    obj.masteryScaleVersion != null
      ? posInt(obj.masteryScaleVersion)
      : hasLegacyScaledFields
        ? 0
        : 2;
  const growthScaleVersion =
    obj.growthScaleVersion != null ? posInt(obj.growthScaleVersion) : 0;
  const lifeResourceGrowth = parseLifeResourceGrowth(obj.lifeResourceGrowth);
  // 숙달 포인트(캐릭터 전역 잔액) — 신포맷=top-level points. 옛 포맷=직군별 points 라, 아래 루프에서
  //   각 직군의 points 를 전부 여기 합산해 이관한다(2026-06-27 전역 승격). 신포맷 그룹엔 points 가
  //   없어 posInt→0 이므로 이중계산 없음.
  let pointsTotal = posInt(obj.points);
  const groups: Record<string, V2ProficiencyGroup> = {};
  if (obj.groups && typeof obj.groups === "object") {
    for (const [k, v] of Object.entries(obj.groups as Record<string, unknown>)) {
      if (!v || typeof v !== "object") continue;
      // 그룹키 검증 — 현재 직군 키(warrior/martial/mage/rogue/none)만 유효. parseV2Class 가 옛
      //   24-class 리매핑을 폐지(DB 초기화 전제)했으므로, 알 수 없는 키는 none 으로 떨어져 폐기된다.
      const key = parseV2Class(k);
      // 매핑 불가 키(parseV2Class→none)는 폐기. 단 진짜 "none" 그룹(모험가 수행 적립분)은 보존
      //   — 모험가도 수행 가능해졌고 cap 적립이 none 그룹 포인트를 소비하므로 로드 시 유지해야 한다.
      if (key === "none" && k !== "none") continue;
      // 옛 직군별 points → 전역 잔액으로 합산 이관(2026-06-27). 신포맷 그룹엔 points 없음(→0).
      pointsTotal += posInt((v as { points?: unknown }).points);
      const cultivations = posInt((v as { cultivations?: unknown }).cultivations);
      // tier 1~5 클램프, 미지정=1.
      const tier = Math.min(5, Math.max(1, posInt((v as { tier?: unknown }).tier) || 1));
      // cumLevel(직군 숙련도) — 저장 필드명은 호환상 유지. 현재 writer 는 사냥 승리당 +1 기록.
      //   필드 없거나 비수면 0. 모험가(none)는 직군 정복/cumLevel 미사용이라 항상 0.
      const rawCum = (v as { cumLevel?: unknown }).cumLevel;
      const cumLevel =
        key !== "none" &&
        typeof rawCum === "number" &&
        Number.isFinite(rawCum) &&
        rawCum >= 0
          ? Math.floor(rawCum)
          : 0;
      // 의미 있는 데이터(숙련도/수행/차수)가 있는 그룹만 보존. 전부 0·1차면 신규와 동일이라 생략.
      //   (points 는 전역으로 빠졌으므로 그룹 보존 판정에서 제외 — points 만 있던 그룹은 합산 후 폐기.)
      if (cumLevel > 0 || cultivations > 0 || tier > 1) {
        // 방어적 머지(같은 key 가 중복 등장할 때): 차수·숙련도는 max, 수행 횟수는 합.
        const prev = groups[key];
        groups[key] = prev
          ? {
              cultivations: prev.cultivations + cultivations,
              tier: Math.max(prev.tier, tier),
              cumLevel: Math.max(prev.cumLevel, cumLevel),
            }
          : { cultivations, tier, cumLevel };
      }
    }
  }
  // 스탯 저점 입력 — 승리 기반 숙련도와 분리한다. 기존 저장값은 현재 적용 중이던
  // balanceCumLevel(cumLevel)을 기준값으로 고정해 배포 직후 스탯 하락 없이 이관한다.
  const statFloorLevels: Record<string, number> = {};
  if (obj.statFloorLevels && typeof obj.statFloorLevels === "object") {
    for (const [k, v] of Object.entries(
      obj.statFloorLevels as Record<string, unknown>,
    )) {
      const key = parseV2Class(k);
      if (key === "none") continue;
      const levels = posInt(v);
      if (levels > 0) {
        statFloorLevels[key] = Math.max(statFloorLevels[key] ?? 0, levels);
      }
    }
  } else {
    for (const [group, value] of Object.entries(groups)) {
      const levels = balanceCumLevel(value.cumLevel);
      if (levels > 0) statFloorLevels[group] = levels;
    }
  }
  // caps[stat] = 수행으로 올린 cap 헤드룸 이득(floor+base 위 추가분). 양수·유한만 저장.
  //   (DB 초기화 후 옛 "절대 cap"(#275) 세이브가 없으므로 ≥60 드롭 가드/capFmt 표식 폐지.)
  const caps: Partial<Record<V2StatKey, number>> = {};
  if (obj.caps && typeof obj.caps === "object") {
    const rawCaps = obj.caps as Record<string, unknown>;
    for (const stat of V2_STAT_KEYS) {
      const c = rawCaps[stat];
      if (typeof c === "number" && Number.isFinite(c) && c > 0) {
        caps[stat] = Math.floor(c);
      }
    }
  }
  // 직업별 숙련도(jobCumLevel) — 옛 세이브엔 없음(빈 맵). 양수만 보존(비파괴).
  const jobCumLevel: Record<string, number> = {};
  if (obj.jobCumLevel && typeof obj.jobCumLevel === "object") {
    for (const [k, v] of Object.entries(
      obj.jobCumLevel as Record<string, unknown>,
    )) {
      const n = posInt(v);
      if (n > 0 && k && k !== "none") jobCumLevel[k] = n;
    }
  }
  // 원소술사 분화 마이그레이션 — 기존 원소술사 숙련도는 대표 계통인 화염 마법사로 1회성 해석
  // 이관한다. 다른 네 계통은 새로 수련해야 하므로 원소군주의 오원소 AND 조건을 우회하지 않는다.
  if ((jobCumLevel.elementalist ?? 0) > (jobCumLevel.firemage ?? 0)) {
    jobCumLevel.firemage = jobCumLevel.elementalist;
  }
  const jobHistory: string[] = [];
  if (Array.isArray(obj.jobHistory)) {
    const seen = new Set<string>();
    for (const rawJobId of obj.jobHistory) {
      if (typeof rawJobId !== "string") continue;
      const jobId = rawJobId.trim();
      if (!jobId || jobId === "none" || seen.has(jobId)) continue;
      seen.add(jobId);
      jobHistory.push(jobId);
      if (jobHistory.length >= 200) break;
    }
  }
  const parsedGrown = parseStatMap(obj.grown);
  const grown =
    growthScaleVersion >= 1
      ? parsedGrown
      : compressLegacyGrownStats(parsedGrown);
  const cultivationLedgerVersion = posInt(obj.cultivationLedgerVersion);
  const capTotal = V2_STAT_KEYS.reduce(
    (sum, stat) => sum + (caps[stat] ?? 0),
    0,
  );
  const cultivationTotal = Object.values(groups).reduce(
    (sum, value) => sum + value.cultivations,
    0,
  );
  const cultivationPointsSpent =
    cultivationLedgerVersion >= 1
      ? posInt(obj.cultivationPointsSpent)
      : estimateLegacyCultivationSpend(capTotal, cultivationTotal);
  const rawLiberationGrowth =
    obj.liberationCycleGrowth &&
    typeof obj.liberationCycleGrowth === "object" &&
    !Array.isArray(obj.liberationCycleGrowth)
      ? (obj.liberationCycleGrowth as Record<string, unknown>)
      : {};
  const rawEmblemGrowth = obj.emblemCycleGrowth && typeof obj.emblemCycleGrowth === "object" && !Array.isArray(obj.emblemCycleGrowth)
    ? obj.emblemCycleGrowth as Record<string, unknown> : null;
  const parsed: V2ProficiencyState = {
    points: pointsTotal,
    groups,
    statFloorLevels,
    caps,
    grown,
    liberationCycleGrowth: {
      hp: posInt(rawLiberationGrowth.hp),
      mp: posInt(rawLiberationGrowth.mp),
    },
    ...(rawEmblemGrowth ? { emblemCycleGrowth: { hp: posInt(rawEmblemGrowth.hp), mp: posInt(rawEmblemGrowth.mp) } } : {}),
    growthRespecPoints: 0,
    jobCumLevel,
    jobHistory,
    masteryScaleVersion,
    growthScaleVersion: 1,
    ...(lifeResourceGrowth ? { lifeResourceGrowth } : {}),
    reincarnations: posInt(obj.reincarnations),
    cultivationPointsSpent,
    cultivationResetCount: posInt(obj.cultivationResetCount),
    cultivationLedgerVersion: 1,
  };
  const snapshot = obj.lifeStartStats;
  const validSnapshot = snapshot && typeof snapshot === "object" &&
    !Array.isArray(snapshot) && V2_STAT_KEYS.every((stat) => {
      const value = (snapshot as Record<string, unknown>)[stat];
      return typeof value === "number" && Number.isSafeInteger(value) && value >= 15;
    });
  parsed.lifeStartStats = validSnapshot
    ? Object.fromEntries(V2_STAT_KEYS.map((stat) => [
        stat,
        (snapshot as Record<string, number>)[stat],
      ])) as Record<V2StatKey, number>
    : computeLegacyStatFloors(parsed);
  return parsed;
}

// prof 파싱 — 옛 cumLevel 시드 마이그레이션이 폐지(DB 초기화 전제)되면서 charSave 는 더는
// 쓰이지 않지만, 20여 곳 호출부 호환을 위해 시그니처(raw, charSave)는 유지한다.
export function parseProficiencyForChar(
  raw: unknown,
  charSave: { class?: unknown; level?: unknown },
): V2ProficiencyState {
  void charSave; // 시그니처 호환용(시드 마이그 폐지로 미사용)
  return parseProficiency(raw);
}

// 랜덤 레벨 성장분 교체(비파괴). 다른 필드 보존.
export function setGrown(
  p: V2ProficiencyState,
  grown: Partial<Record<V2StatKey, number>>,
): V2ProficiencyState {
  return { ...p, grown };
}

// 레벨 1로 돌아가는 환생·직업군 변경은 그 생애의 성장값을 끝낸다. 수행 초기화의 재분배
// 대기값과 HP·MP 레벨 누적도 같은 성장 총량에서 나온 값이므로 함께 비워 다음 생애로
// 넘기는 악용과 character.level/rolledLevel 불일치를 막는다. Lv.1 기본 굴림은 보존한다.
export function resetLevelGrowth(p: V2ProficiencyState): V2ProficiencyState {
  return {
    ...p,
    lifeStartStats: masteryStartingStats(p),
    ...(p.emblemCycleGrowth ? { emblemCycleGrowth: { hp: 0, mp: 0 } } : {}),
    grown: {},
    growthRespecPoints: 0,
    ...(p.lifeResourceGrowth
      ? { lifeResourceGrowth: resetLifeResourceLevels(p.lifeResourceGrowth) }
      : {}),
    liberationCycleGrowth: { hp: 0, mp: 0 },
  };
}

// 레거시 차수 전직용 최고 차수 갱신. 코어루프 on 경로는 flattenGroupTiers 로 1차 정규화한다.
// 기존 tier 와 max. 그룹 없으면 생성. 비파괴.
export function setGroupTier(
  p: V2ProficiencyState,
  group: string,
  tier: number,
): V2ProficiencyState {
  if (!group || group === "none") return p;
  const t = Math.min(5, Math.max(1, Math.floor(tier)));
  const cur = p.groups[group] ?? {
    cultivations: 0,
    tier: 1,
    cumLevel: 0,
  };
  if (cur.tier >= t) return p;
  return { ...p, groups: { ...p.groups, [group]: { ...cur, tier: t } } };
}

// 코어루프 재전직 — 차수 폐지(flat tree). 모든 직업군 차수를 1로 정규화하고, ensureGroup
// (재전직 대상)은 없으면 1차로 생성한다. setGroupTier 와 달리 max-clamp 없이 무조건 하향 기록
// — tier 가 derive(앵커 보정 %)·floor(tierMult) 양쪽 입력이라 옛 차수가 남으면 보너스가 샌다.
// points/cultivations/cumLevel/caps/grown 은 전부 보존. 비파괴.
export function flattenGroupTiers(
  p: V2ProficiencyState,
  ensureGroup?: string,
): V2ProficiencyState {
  const groups: Record<string, V2ProficiencyGroup> = {};
  for (const [g, v] of Object.entries(p.groups)) {
    groups[g] = v.tier === 1 ? v : { ...v, tier: 1 };
  }
  if (ensureGroup && ensureGroup !== "none" && !groups[ensureGroup]) {
    groups[ensureGroup] = { cultivations: 0, tier: 1, cumLevel: 0 };
  }
  return { ...p, groups };
}

// 구형 floor 이관 다이얼 — docs §5. 이관 시에만 실제 레벨 누적(statFloorLevels)을 읽는다.
// balanceCumLevel 은 필드 도입 전 승리 숙련도를 동일한 현재 저점으로 이관할 때만 사용한다.
// 승리 기반 숙련도 전환 뒤 한 계보 4단계만 진행해도 옛 계수에서는 주력 저점이 수행 한계치의
// 약 98%까지 차올랐다. 저점은 환생 안전망이지 별도 한계치가 아니므로, 4단계 표준 진행에서
// 수행 한계치의 30~50%에 머물도록 영구 성장 기울기를 낮춘다.
export const V2_FLOOR_GLOBAL = 0.005; // 총 누적 레벨 → 전 스탯 베이스.
export const V2_FLOOR_PER_PROF = 0.02; // 직군 누적 레벨 → 프로필 스탯 floor.
// 숙련도는 해금 보존을 위해 기존 cumLevel 대비 9배 스케일로 마이그레이션했다.
// 기존 저장값의 floor 기준을 보존하는 1회성 이관에서 1/9 정규화한다.
export const V2_MASTERY_BALANCE_SCALE = 9;
export function balanceCumLevel(cumLevel: number): number {
  if (!Number.isFinite(cumLevel) || cumLevel <= 0) return 0;
  return Math.floor(cumLevel / V2_MASTERY_BALANCE_SCALE);
}
// 레거시 차수 floor 보정. 코어루프 on 경로는 tier=1 로 평탄화되어 보너스가 적용되지 않는다.
// 차수가 높을수록 floor 가 더 오르되 cap 을 넘지 않게 완만히. {1.5,2,3} → {1.15,1.3,1.5}.
export const V2_TIER_FLOOR_MULT: Record<number, number> = {
  1: 1,
  2: 1.15,
  3: 1.3,
  4: 1.5,
};
// 직업 프로필 floor 가중 — 프로필 값 비례(최댓값 스탯=1.0, 나머지는 값 비율). cap(수행)과 동일
// 규칙. 옛 앵커-이진(1.0/0.4)은 mage {int:2,spi:2} 의 spi 를 0.4 로 홀대 → 값 비례로 통일.
export const V2_FLOOR_ANCHOR_WEIGHT = 1.0; // 프로필 최댓값 스탯(직군 주력)의 floor 가중.

// 환생 누적 성장 완화(2026-06-07) — 누적 레벨 floor 가 선형 무한이라 환생할수록 스탯이 끝없이.
// 천장은 두지 않되 증가율을 ~10환생(level BAND)마다 한 단계씩 낮춘다(밴드 b: ×max(MIN,1−DECAY×b)).
// MIN 에서 멈춰 무한 유지(천장 X). 첫 밴드(b=0, ~0~10환생)는 ×1.0 = 현행 동일.
//   diminishedCumLevel = 선형 누적 레벨을 밴드별 감쇠율로 적분한 "유효 누적 레벨" — floor 식의
//   직군별/총 누적 레벨 자리에 대입하면 piecewise-concave(증가율↓, 천장 없음).
export const V2_FLOOR_DECAY_BAND = 3000; // 누적 레벨 기준 ≈ 10환생(캠페인당 291 × ~10).
export const V2_FLOOR_DECAY_PER_BAND = 0.12; // 밴드당 증가율 −12%.
export const V2_FLOOR_DECAY_MIN = 0.4; // 최소 증가율(천장 방지). 50환생+ 부터 이 비율 무한 유지.
export function diminishedCumLevel(cumLevel: number): number {
  if (!Number.isFinite(cumLevel) || cumLevel <= 0) return 0; // Infinity/NaN/0/음수 가드(무한루프 방지).
  let eff = 0;
  let remain = cumLevel;
  let band = 0;
  while (remain > 0) {
    const seg = Math.min(remain, V2_FLOOR_DECAY_BAND);
    const mult = Math.max(
      V2_FLOOR_DECAY_MIN,
      1 - V2_FLOOR_DECAY_PER_BAND * band,
    );
    eff += seg * mult;
    remain -= seg;
    band += 1;
  }
  return eff;
}

// 레거시 시그니처 학습 비용(숙달 포인트). 현 코어루프 스킬 학습은 v2Skills 의 SP/스킬별 비용이 권위다.
export const V2_SIGNATURE_LEARN_COST: Record<number, number> = {
  1: 80,
  2: 150,
  3: 250,
  4: 400,
};
export function signatureLearnCost(tier: number): number {
  return V2_SIGNATURE_LEARN_COST[tier] ?? V2_SIGNATURE_LEARN_COST[1];
}

// 레거시 차수별 레벨 캡. 코어루프 on 에서는 levelCapFor/effectiveLevelCap 이 단일 V2_LEVEL_CAP 을 반환한다.
// flag off 에서만 각 차수가 이 레벨까지만 오르고, 캡 도달 시 다음 차수 전직/환생으로 진행한다.
export const V2_TIER_LEVEL_CAP: Record<number, number> = {
  1: 50,
  2: 65,
  3: 80,
  4: 100,
  5: 100,
};
// 차수 → 레벨 캡. 미정의 차수(클램프)는 5차(100) 취급.
export function tierLevelCap(tier: number): number {
  return V2_TIER_LEVEL_CAP[Math.min(5, Math.max(1, Math.floor(tier)))] ?? 100;
}

// 코어루프 단일 레벨 캡 — 차수 폐지 시 모든 직업이 단일 V2_LEVEL_CAP(100)까지만 오르고,
// 그 위는 재전직 루프로 전환. 순수 헬퍼(테스트용 flag 인자) + flag 자동판정 래퍼.
export function levelCapFor(tier: number, coreLoopOn: boolean): number {
  return coreLoopOn ? V2_LEVEL_CAP : tierLevelCap(tier);
}
// 라우트/derive 가 쓰는 유효 레벨 캡. flag off = 기존 차수 캡(무변경).
export function effectiveLevelCap(tier: number): number {
  return levelCapFor(tier, V2_CORE_LOOP_V2);
}

// 직군 숙련도 합계 — 직업 해금·랭킹 입력. 사냥 승리당 +1, 재전직 리셋에도 불변.
export function totalCumLevel(p: V2ProficiencyState): number {
  let t = 0;
  for (const v of Object.values(p.groups)) t += v.cumLevel;
  return t;
}

export function groupCumLevel(p: V2ProficiencyState, group: string): number {
  return p.groups[group]?.cumLevel ?? 0;
}

// 숙달 포인트 잔액(사용가능) — 캐릭터 전역(직군 무관). 옛 직군별 groupUsable 대체(2026-06-27).
export function usablePoints(p: V2ProficiencyState): number {
  return Math.max(0, p.points ?? 0);
}

export function cultivationCount(p: V2ProficiencyState, group: string): number {
  return p.groups[group]?.cultivations ?? 0;
}

// stat cap — 수행으로 올린 값, 미지정이면 기본 cap.
// 수행으로 올린 cap 헤드룸 이득(저점/base 위 추가 성장 여유). 미수행 = 0.
export function capGain(p: V2ProficiencyState, stat: V2StatKey): number {
  return p.caps[stat] ?? 0;
}

// 유효 cap = 기본 절대 한계치 + 수행 이득. 저점/레벨 누적과는 독립적이다.
export function effectiveStatCap(gain: number): number {
  return Math.floor(V2_STAT_CAP_BASE + Math.max(0, gain));
}

// 전 스탯 수행 이득 총합 — 수행 비용 산정(cap 비례)에 사용.
export function totalCapGains(p: V2ProficiencyState): number {
  let t = 0;
  for (const stat of V2_STAT_KEYS) t += p.caps[stat] ?? 0;
  return t;
}

export function refundableCultivationPoints(p: V2ProficiencyState): number {
  return Math.max(0, Math.floor(Number(p.cultivationPointsSpent) || 0));
}

export function resetCultivation(
  p: V2ProficiencyState,
): { next: V2ProficiencyState; refundedPoints: number } | null {
  if (totalCapGains(p) <= 0) return null;
  const refundedPoints = refundableCultivationPoints(p);
  return {
    refundedPoints,
    next: {
      ...p,
      points: usablePoints(p) + refundedPoints,
      caps: {},
      grown: {},
      growthRespecPoints: 0,
      ...(p.lifeResourceGrowth
        ? { lifeResourceGrowth: resetLifeResourceLevels(p.lifeResourceGrowth) }
        : {}),
      cultivationPointsSpent: 0,
      cultivationResetCount:
        Math.max(0, Math.floor(Number(p.cultivationResetCount) || 0)) + 1,
      cultivationLedgerVersion: 1,
    },
  };
}

// 숙달 포인트 적립 — 캐릭터 전역 points += amount(승리당). 비파괴. 0 이하·빈 group·수행 프로필 없는
//   group 은 무변경. 🔑 group 은 적립 "자격" 게이트일 뿐(잔액은 전역) — V2_CULTIVATE_PROFILE 가
//   있는 직업(4직군 + none 모험가 등)에서 사냥할 때만 적립(일반화, 2026-06-22).
export function addPoints(
  p: V2ProficiencyState,
  group: string,
  amount: number,
): V2ProficiencyState {
  if (amount <= 0 || !group || !V2_CULTIVATE_PROFILE[group]) return p;
  return { ...p, points: p.points + amount };
}

// 직군 숙련도 적립 — group 의 cumLevel += amount(사냥 승리 수). 비파괴. none/빈 group/0 이하 무변경.
export function addCumLevel(
  p: V2ProficiencyState,
  group: string,
  amount: number,
): V2ProficiencyState {
  if (amount <= 0 || !group || group === "none") return p;
  const cur = p.groups[group] ?? {
    cultivations: 0,
    tier: 1,
    cumLevel: 0,
  };
  return {
    ...p,
    groups: {
      ...p.groups,
      [group]: { ...cur, cumLevel: cur.cumLevel + amount },
    },
  };
}

// 환생(재전직) 1회 기록 — reincarnations += 1. 호출부가 만렙을 요구하는 전투직 재전직인지 판정한다.
// 비파괴. cumLevel 과 독립(환생은 cumLevel 을 보존만 하고 더하지 않으므로, "환생했다"는 별도 신호 필요).
export function addReincarnation(p: V2ProficiencyState): V2ProficiencyState {
  return { ...p, reincarnations: (p.reincarnations ?? 0) + 1 };
}

// 직업별 숙련도 적립 — jobId 의 jobCumLevel += amount(사냥 승리 수). 비파괴. none/빈 jobId/0이하 무변경.
//   직군 숙련도(addCumLevel)와 짝지어 호출 — 같은 승리를 직군(groups.cumLevel)과 구체 직업
//   (jobCumLevel) 양쪽에 적립한다. 현재 생애 시작값은 고정하고 향후 성장과 재전직에 반영한다.
//   (jobCumLevel 은 하이브리드 해금 게이트 전용).
export function addJobCumLevel(
  p: V2ProficiencyState,
  jobId: string,
  amount: number,
): V2ProficiencyState {
  if (amount <= 0 || !jobId || jobId === "none") return p;
  const cur = p.jobCumLevel ?? {};
  return {
    ...p,
    jobCumLevel: { ...cur, [jobId]: (cur[jobId] ?? 0) + amount },
  };
}

// 직접 전직해 본 직업을 중복 없이 기록. 숙련도를 주지 않고 이력만 보존한다.
export function addJobHistory(
  p: V2ProficiencyState,
  ...jobIds: Array<string | null | undefined>
): V2ProficiencyState {
  const next = [...(p.jobHistory ?? [])];
  const seen = new Set(next);
  for (const rawJobId of jobIds) {
    const jobId = rawJobId?.trim();
    if (!jobId || jobId === "none" || seen.has(jobId)) continue;
    seen.add(jobId);
    next.push(jobId);
  }
  return next.length === (p.jobHistory?.length ?? 0)
    ? p
    : { ...p, jobHistory: next };
}

// 특정 직업의 숙련도(하이브리드 해금 게이트 조회). 미적립=0.
export function jobCumLevelOf(p: V2ProficiencyState, jobId: string): number {
  return p.jobCumLevel?.[jobId] ?? 0;
}

// 수행 1회 — 숙달 포인트 cost 소모 + 현 직업 프로필 stat cap 상승 + cultivations++.
// 잔액 부족/유효하지 않은 직업군이면 null. 비파괴.
// 수행 1회 — 숙달 포인트로 프로필 스탯 cap 헤드룸 상승. 비용 = 올린 cap 총합 비례.
// rng 주면 낮은 확률로 특별 수행(대성공 ×3/각성 ×5) — 1회 비용에 여러 배 cap. rng 없으면 ×1.
export function applyCultivation(
  p: V2ProficiencyState,
  group: string,
  rng?: () => number,
  // 자유 수행(가이드형, docs/v2-job-spec-passives-plan.md §6) — 지정 시 프로필 분산 대신 선택 스탯
  // 한 곳에 동일 총량(profile 합 × mult) 투입(cap economy·비용 곡선 불변). 미지정 = 현 동작(분산).
  targetStat?: V2StatKey,
  // 현재 직업 id — 하이브리드(마검사·성기사)는 직군 대신 직업 정체성 프로필로 cap 을 올린다.
  // 미지정/비하이브리드면 직군(group) 프로필. 회계(group)는 그대로.
  jobId?: string | null,
): {
  next: V2ProficiencyState;
  cost: number;
  mult: number;
  redistributedGrowthPoints: number;
} | null {
  const profile = effectiveCultivateProfile(group, jobId);
  if (!profile) return null; // none/무효 직업군
  const cost = cultivationCost(totalCapGains(p));
  if (usablePoints(p) < cost) return null; // 사용가능 부족(전역 잔액)
  const mult = rng ? rollCultivationMult(rng) : 1;
  const cur = p.groups[group] ?? {
    cultivations: 0,
    tier: 1,
    cumLevel: 0,
  };
  const nextCaps: Partial<Record<V2StatKey, number>> = { ...p.caps };
  if (targetStat) {
    // 선택 스탯 한 곳 — 프로필 분산과 동일 총량(합 × mult)이라 비용/economy 불변.
    const profileSum = V2_STAT_KEYS.reduce((s, k) => s + (profile[k] ?? 0), 0);
    const gain = profileSum * mult;
    if (gain > 0) {
      nextCaps[targetStat] = (nextCaps[targetStat] ?? 0) + gain;
    }
  } else {
    for (const stat of V2_STAT_KEYS) {
      const gain = (profile[stat] ?? 0) * mult;
      if (gain > 0) {
        nextCaps[stat] = (nextCaps[stat] ?? 0) + gain;
      }
    }
  }
  return {
    cost,
    mult,
    redistributedGrowthPoints: 0,
    next: {
      ...p,
      points: p.points - cost, // 전역 잔액에서 차감
      cultivationPointsSpent: refundableCultivationPoints(p) + cost,
      cultivationLedgerVersion: 1,
      groups: {
        ...p.groups,
        [group]: { ...cur, cultivations: cur.cultivations + 1 },
      },
      caps: nextCaps,
      grown: { ...p.grown },
      growthRespecPoints: 0,
    },
  };
}

export const V2_CULTIVATION_BATCH_LIMIT = 10_000;

export type CultivationBatchResult = {
  next: V2ProficiencyState;
  performed: number;
  spent: number;
  greatSuccesses: number;
  awakenings: number;
  redistributedGrowthPoints: number;
  lastMult: number;
  hasMore: boolean;
};

export function applyCultivationBatch(
  p: V2ProficiencyState,
  group: string,
  rng: () => number,
  jobId?: string | null,
  maxIterations = V2_CULTIVATION_BATCH_LIMIT,
): CultivationBatchResult | null {
  const limit = Math.max(
    1,
    Math.min(V2_CULTIVATION_BATCH_LIMIT, Math.floor(maxIterations)),
  );
  let next = p;
  let performed = 0;
  let spent = 0;
  let greatSuccesses = 0;
  let awakenings = 0;
  let redistributedGrowthPoints = 0;
  let lastMult = 1;

  while (performed < limit) {
    const applied = applyCultivation(next, group, rng, undefined, jobId);
    if (!applied) break;
    next = applied.next;
    performed += 1;
    spent += applied.cost;
    redistributedGrowthPoints += applied.redistributedGrowthPoints;
    lastMult = applied.mult;
    if (applied.mult === 3) greatSuccesses += 1;
    if (applied.mult === 5) awakenings += 1;
  }
  if (performed === 0) return null;

  return {
    next,
    performed,
    spent,
    greatSuccesses,
    awakenings,
    redistributedGrowthPoints,
    lastMult,
    hasMore: usablePoints(next) >= cultivationCost(totalCapGains(next)),
  };
}

// UI 가이드(자유 수행, docs §6) — 직군 권장 수행 스탯(프로필 가중 내림차순). "막지 않되 권장 표시" 용.
// 자유 수행에서 플레이어가 아무 스탯이나 고를 수 있되, 이 목록을 추천으로 노출(트랩 빌드 완화).
export function recommendedCultivationStats(group: string): V2StatKey[] {
  const profile = V2_CULTIVATE_PROFILE[group];
  if (!profile) return [];
  return V2_STAT_KEYS.filter((k) => (profile[k] ?? 0) > 0).sort(
    (a, b) => (profile[b] ?? 0) - (profile[a] ?? 0),
  );
}

// 숙달 포인트 소모(시그니처 학습용) — 전역 잔액에서만 차감(cap/cultivations 불변).
// 비파괴. 잔액 부족이면 null. (수행과 달리 횟수 카운트 안 함 — 고정 비용.)
export function spendProficiency(
  p: V2ProficiencyState,
  amount: number,
): V2ProficiencyState | null {
  if (amount <= 0) return p;
  if (usablePoints(p) < amount) return null;
  return { ...p, points: p.points - amount };
}

// 저장된 생애 시작값이 없는 구형 캐릭터를 현재 값 그대로 이관할 때만 사용한다.
export function computeLegacyStatFloors(
  prof: V2ProficiencyState,
): Record<V2StatKey, number> {
  // 환생 누적 완화 — 총 누적 레벨 기준 밴드 감쇠율(decayMult)을 global·profile 양쪽에 균일 적용
  // (천장 없이 증가율↓). 단일 직군은 선형과 동일, 다직군(respec)도 총량 기준이라 일관.
  // rawTotal×decayMult = diminishedCumLevel(rawTotal).
  let rawTotal = 0;
  for (const levels of Object.values(prof.statFloorLevels)) {
    rawTotal += Math.max(0, Math.floor(Number(levels) || 0));
  }
  const decayMult = rawTotal > 0 ? diminishedCumLevel(rawTotal) / rawTotal : 1;
  const floors = {} as Record<V2StatKey, number>;
  for (const stat of V2_STAT_KEYS) {
    floors[stat] = (V2_BASE_STATS[stat] ?? 0) + rawTotal * decayMult * V2_FLOOR_GLOBAL;
  }
  for (const [group, rawLevels] of Object.entries(prof.statFloorLevels)) {
    const profile = V2_CULTIVATE_PROFILE[group];
    const floorLevels = Math.max(0, Math.floor(Number(rawLevels) || 0));
    if (!profile || floorLevels <= 0) continue;
    const tierMult = V2_TIER_FLOOR_MULT[prof.groups[group]?.tier ?? 1] ?? 1;
    // 프로필 값 비례 가중 — 최댓값 스탯(직군 주력)=1.0, 나머지는 값 비율. cap(수행)과 동일 규칙.
    // 앵커-이진 폐기: mage {int:2,spi:2} 의 spi 가 int 와 동급 floor 를 받는다(spi/luk 고향 부여).
    const maxVal = Math.max(...V2_STAT_KEYS.map((s) => profile[s] ?? 0));
    for (const stat of V2_STAT_KEYS) {
      const pv = profile[stat] ?? 0;
      if (pv <= 0) continue;
      const weight = (pv / maxVal) * V2_FLOOR_ANCHOR_WEIGHT;
      floors[stat] +=
        floorLevels * decayMult * V2_FLOOR_PER_PROF * tierMult * weight;
    }
  }
  for (const stat of V2_STAT_KEYS) floors[stat] = Math.floor(floors[stat]);
  return floors;
}
