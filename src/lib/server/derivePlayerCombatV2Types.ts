import { type StanceId } from "@/adventure/character/stance";
import { type V2Class } from "@/adventure/data/v2/classes";
import type { V2Element } from "@/adventure/data/v2/elements";
import {
  type EquippedLiberationEffects,
} from "@/adventure/data/v2/equipmentLiberationEffects";
import {
  type V2LifeResourceGrowth,
} from "@/adventure/data/v2/lifeResourceGrowth";
import { type LiberationCycleGrowth } from "@/adventure/data/v2/proficiency";
import {
  type V2EquipRoll,
  type V2EquipSlot,
  type V2EquipmentId,
} from "@/adventure/data/v2/v2Equipment";
import { type V2JobPassiveEffect } from "@/adventure/data/v2/v2JobPassives";
import { type V2StatKey } from "@/adventure/data/v2/v2StatKeys";
import type { PlayerCombat } from "@/adventure/v2/combat/engine";

export type SavedCharacterV2 = {
  hp?: number;
  mp?: number;
  level?: number;
  selectedStance?: unknown;
  // PR-1 전투 재설계 — 직업·속성. 직업은 derive 의 앵커 스탯 보정, 속성은 hunt 의 상성에 사용.
  class?: unknown;
  element?: unknown;
  // PR-7a — equippedSpells 는 옛 spell 시스템 잔재. parse 단계에서 무시되며 PR-7b 마이그
  // 가 v2_skill_meditate 자동 학습 부여로 대체. 필드는 옛 캐릭 save 호환 위해 보존.
  equippedSpells?: unknown;
  // specChoice = 직업 저장 브리지(jobIdFromLegacy 로 현재 직업 id 복원). 전투 효과 아님.
  specChoice?: unknown;
  /** 개인 요리로 얻은 PvE 전용 능력치 버프. 만료 여부는 derive 시점에 검사한다. */
  activeFoodBuff?: unknown;
};

export type DerivedPlayerCombatV2 = {
  player: PlayerCombat;
  totalStats: Record<V2StatKey, number>;
  baseAllocatedStats: Record<V2StatKey, number>;
  maxHp: number;
  selectedStance: StanceId | null;
  /** 장착 무기의 연출용 속성 태그. 전투 배율에는 반영하지 않는다. */
  weaponElement: V2Element;
  /** 직업 차수(입력 classTier, 1~4; 미지정 1). 앵커 보정에 쓰인 값을 그대로 노출 —
   *  사냥 라우트가 레벨 캡(tierLevelCap) 산출 시 proficiency 재select 없이 재사용. */
  classTier: number;
};

// 레거시 생애의 레벨업 1회분 maxHp/maxMp 성장량 — 레거시 파생식과 동일 계수.
// 신형 생애는 lifeResourceGrowth 의 실제 레벨별 굴림을 결과 카드에 사용한다.

// PR-S2: pure 함수 추출 — DB 의존 없이 (level/allocated/v2Equipped/hp) 입력으로 derive.
// saves 없이 PlayerCombat 을 빌드해야 하는 곳(sim·단위 테스트)에서 호출. DB wrapper 는
// saves 로드 후 이 함수에 위임(FromSaves → Pure).
export type DerivePlayerCombatV2PureInput = {
  level: number;
  /** 현재 전투 생애에서 확정된 자원 굴림. 미지정이면 레거시 자원 공식을 사용한다. */
  lifeResourceGrowth?: V2LifeResourceGrowth;
  /** 1차 스탯 성장분 — V2_BASE_STATS 위에 더해질 값(랜덤 레벨 성장 grownStats). 옛 수동 분배 대체. */
  allocatedStats?: Partial<Record<V2StatKey, number>>;
  /** stat 별 cap(수행으로 상향). 미지정 스탯/입력은 무클램프 — sim 등 호환. */
  statCaps?: Partial<Record<V2StatKey, number>>;
  /** stat 별 floor(저점, 숙련도로 상향, base 포함). 미지정 스탯은 base — 성장분은 floor 위 가산. */
  statFloors?: Partial<Record<V2StatKey, number>>;
  /** parseEquipmentSave().equipped — 슬롯별 장비 id. */
  v2Equipped?: Partial<Record<V2EquipSlot, V2EquipmentId>>;
  /** parseEquipmentSave().statRolls — id별 개체 굴림(편차). 없으면 카탈로그. */
  v2StatRolls?: Partial<Record<V2EquipmentId, V2EquipRoll>>;
  /** 현재 hp. undefined 면 maxHp 풀충. maxHp 초과는 클램프. */
  hp?: number;
  /** 현재 mp. undefined 면 maxMp 풀충. maxMp 초과는 클램프. PR-potion-auto-restore. */
  mp?: number;
  /** character.v2.selectedStance raw. undefined = null. */
  selectedStanceRaw?: unknown;
  /** character.v2.class — 직업. 앵커 스탯 보정에 사용. 미지정 = none. */
  playerClass?: V2Class;
  /** 직업 차수(proficiency.groups[job].tier, 1~4). 앵커 보정 %를 차수로 조회. 미지정 = 1차. */
  classTier?: number;
  /** skills.v2.learned — 학습 스킬 id. 직업 패시브 티어 산정(시그니처만)에 사용. 미지정 = 패시브 없음. */
  learnedSkillIds?: readonly string[];
  /**
   * 직업 시스템 v2 직업 보너스 — 전직 직업의 플랫 스탯 보너스(카탈로그).
   * totalStats 에 가산 → 모든 파생 스탯에 자연 반영. 미지정 = 무가산(flag off / sim 호환).
   * docs/v2-skill-job-redesign.md §3. 옛 계파 % 트레이트를 대체.
   */
  jobBonus?: Partial<Record<V2StatKey, number>>;
  /**
   * 직업 시스템 v2 직업 효과 패시브(받피감·spd 등). specEff 경로로 적용(래퍼가 jobPassive 로
   * 주입). 미지정 = 효과 없음({}).
   */
  jobPassiveEffect?: V2JobPassiveEffect;
  /**
   * 예기(민첩→공격력) 계수 — 장착 패시브 스킬에서 주입(코어루프). 지정 시 도적 직군 하드코딩
   * 베이스라인 대신 이 값 사용(0 = 미장착). 미지정 = 도적 베이스라인 폴백(flag off / sim).
   */
  atkPerDexCoef?: number;
  /** 흑월지배(행운→공격력·마법 공격력) 계수. 두 공격력에 같은 양을 더한다. 미지정이면 0. */
  atkPerLukCoef?: number;
  /**
   * 상위 직업 % 스탯 패시브(근력 II 힘 +15% 등). 여러 패시브 %는 합산(가산) 후 1회 적용.
   * 플랫 jobBonus 가산 뒤에 곱해 "스탯 → % 증폭" 순서. flag off/sim 이면 미지정 → 무적용.
   */
  statPct?: Partial<Record<V2StatKey, number>>;
  /** 음식의 1차 능력치 %. 패시브와 합치지 않고 기초 능력치만 기준으로 고정 가산한다. */
  foodPrimaryPct?: Partial<Record<V2StatKey, number>>;
  /** 현재 장착한 장비 인스턴스에서 집계한 해방 효과. */
  liberationEffects?: EquippedLiberationEffects;
  /** 현재 재전직 주기에 이미 영구 누적된 해방 최대 HP·MP 성장. */
  liberationCycleGrowth?: LiberationCycleGrowth;
  emblemCycleGrowth?: LiberationCycleGrowth;
  /** 최대 HP % 패시브(체력) — 장비 HP를 제외한 캐릭터 HP에 적용. */
  maxHpPct?: number;
  /** 최대 MP % 패시브(마나) — 합산 후 maxMp 에 1회 적용. 미지정 = 무적용. */
  maxMpPct?: number;
  /** 장착 패시브의 직접 피해 마법 MP 소모 감소율. */
  passiveMpCostReductionPct?: number;
  /** 빙결 추가타 피해 증가율. */
  passiveFreezeDamagePct?: number;
  /** 빙결 다음 행동 지연율. */
  passiveFreezeDelayPct?: number;
  /** 빙결 발동 뒤 남기는 한기 수. */
  passiveFreezeRetainStacks?: number;
  /** 마나 실드 패시브 장착 여부. true일 때만 INT·최대 MP 기반 장벽을 활성화한다. */
  passiveMagicBarrier?: boolean;
  // ── 다양성 확장(A 메타) — 장착 패시브 합산분. 엔진 레버에 가산. 미지정 = 무적용(byte-identical).
  /** 치명타 확률 +%p(급소·치명) — critChancePct 에 가산. */
  passiveCritPct?: number;
  /** 치명타 피해 +%(맹공) — critMult 점감 곡선 bonus 에 /100 환산 가산. */
  passiveCritDmgPct?: number;
  /** 회피도 +%(허보) — 스탯·경갑·옵션 회피도의 합을 증폭. */
  passiveEvasionPct?: number;
  /** 흡혈 +%(포식, 저수치) — totalLifestealPct 에 가산. */
  passiveLifestealPct?: number;
  /** 반격 확률 +%p(절정 반격) — passiveCounterChancePct 에 가산(클래스 패시브·전문화와 합산). */
  passiveCounterChancePct?: number;
  passiveCounterVitCoef?: number;
  passiveCounterDefCoef?: number;
  /** 금강나한 연계 — 활성 반사 증폭을 나한금신 반격 피해에도 적용. */
  passiveCounterDamageUsesReflectBoost?: boolean;
  /** 방어력 +%(철벽, 다양성 2차) — def 와 magicDef 에 곱연산. PvE/PvP 양쪽. */
  passiveDefPct?: number;
  /** 물리 방어력에만 걸리는 +%(룬 편수). passiveDefPct와 합쳐 같은 중첩 감쇠를 받고 magicDef에는 닿지 않는다. */
  passivePhysicalDefPct?: number;
  /** 반사(수호자) — 피격 시 내 방어력의 이 %만큼 고정 데미지 반사. def 확정 후 thornsFlatFromDef 로 환산. */
  passiveThornsDefPct?: number;
  passiveCounterImpactGain?: number;
  passiveFortressImpactHealPctPerStack?: number;
  passiveFortressImpactOnHit?: boolean;
  passiveWindCurrentDamagePctPerStack?: number;
  passiveBurnDurationBonusTurns?: number;
  passiveWindCurrentMpRestorePctPerStack?: number;
  passiveWindCurrentRebound?: boolean;
  passiveWindCurrentShieldPctPerStack?: number;
  passiveWindCurrentReleaseEvades?: number;
  passiveFortressImpactDamagePctPerStack?: number;
  passiveFortressDefSkillStatCoefPct?: number;
  passiveLawInscription?: boolean;
  /** 적중도 +%(정밀) — 스탯·장비 적중도의 합을 증폭. */
  passiveAccuracyPct?: number;
  /** 명궁의 안목 장착 시 적중도 50 초과분을 공격력으로 전환하는 계수. */
  passiveAccuracyToAtkCoef?: number;
  /** 근원공명 장착 시 정신 500 초과분을 적중도로 더하는 계수. */
  passiveAccuracyPerExcessSpiCoef?: number;
  /** 회복 강화 +%(신술 지원 패시브, SPI 부활) — healMult 에 곱연산(×(1+%/100)). 미지정 = 무적용. */
  passiveHealPowerPct?: number;
  /** 받는 피해 -%(방벽 패시브) — totalDamageTakenReductionPct 에 합산. PvE/PvP 양쪽(#835). */
  passiveDamageTakenReductionPct?: number;
  /** 출혈·중독 같은 상태 피해 감소율. */
  passiveStatusDamageReductionPct?: number;
  /** 대상 출혈 스택당 직접 물리 스킬 피해 증가율. */
  passiveBleedPhysicalSkillDamagePctPerStack?: number;
  /** 중량 스택당 방어력 증가율. */
  passiveStoneskinDefPctPerWeight?: number;
  /** 마법 방어력 +%(결계술 패시브) — magicDef 에 곱연산. */
  passiveMagicDefPct?: number;
  /** 초반 마법형 평타 받는 피해 -%(결계술 패시브). */
  passiveOpeningMagicDamageReductionPct?: number;
  /** 초반 마법 피해 감소가 적용되는 적 행동 횟수. */
  passiveOpeningMagicDamageReductionPhases?: number;
  /** 중독된 적 방어 -%(부식 패시브) — 다른 부식과 남은 방어력 기준 곱연산. */
  passivePoisonedEnemyDefReductionPct?: number;
  /** 중독 지속 피해 +%(맹독 패시브) — 부식과 독립적으로 합산. */
  passivePoisonDamagePct?: number;
  passiveBurnDamagePct?: number;
  /** 적 물리 방어 -%(독립 패시브) — 같은 종류끼리 집계 단계에서 곱연산. */
  passiveEnemyPhysicalDefReductionPct?: number;
  /** 적 마법 방어 -%(독립 패시브) — 같은 종류끼리 집계 단계에서 곱연산. */
  passiveEnemyMagicDefReductionPct?: number;
  /** 광전 — 잃은 HP 비율만큼 공격력 가산. 엔진 computeBerserkBonus 로 소비. */
  passiveBerserkAtkPctPerLostHpPct?: number;
  /** 광전사–패황 배타 패시브 최고 단계. 범용 광전 공격력 보너스와 독립이다. */
  berserkerMadnessRank?: 0 | 1 | 2 | 3 | 4;
  /** 약점 노출 — 스킬 적중 시 적 마법취약 누적. */
  passiveEnemyMagicVulnPctPerStack?: number;
  /** 약점 노출 누적 확률. */
  passiveEnemyMagicVulnApplyChancePct?: number;
  /** 물리·마법 스킬의 해당 직접 피해분 +%. */
  passivePhysicalSkillDamagePct?: number;
  passiveMagicSkillDamagePct?: number;
  passiveSkillShieldPowerPct?: number;
  passiveShieldedMagicSkillDamagePct?: number;
  /** 일검필살 — 단일 일반 물리 damage 효과만 가진 공격 스킬 피해 +%. */
  passiveSingleHitPhysicalSkillDamagePct?: number;
  /** 전체 속도를 공격력 %로 환산(점근, 값=상한%). 장착 패시브 합산분. */
  passiveSpdToAtkMaxPct?: number;
  /** 흑월지배 — 최종 행운 1당 속도 가산 계수. */
  passiveSpdPerLukCoef?: number;
  /** 치명 한계 확장 — 치명 오버플로(75% 초과 크리뎀)를 스킬에도 적용. 장착 패시브에서 주입. */
  passiveSkillCritOverflow?: boolean;
  /** 스킬 치명타 피해 +% — 액티브 스킬 치명타 배율에 /100 가산. */
  passiveSkillCritDmgPct?: number;
  /** 원초 증폭 — 장비 치명타 배율을 직접 마법 스킬 치명타 배율로 변환. */
  passiveEquipmentMagicSkillCritConversion?: boolean;
  /** 흑월지배 — 회피 후 다음 직접 피해 스킬 확정 치명타. 장착 패시브에서 주입. */
  passiveSkillCritAfterEvade?: boolean;
  /** 절초 — 누적 적중 4타째마다 해당 타격 피해 +%. 장착 패시브에서 주입. */
  passiveComboFinisherBonusPct?: number;
  /** 현재 결투가 계보·로드아웃에서 스냅샷한 평타 최종 피해 보너스. */
  duelistStanceBonusPct?: number;
  /** 태세를 막은 공격 스킬 이름. 로드아웃 UI 설명용. */
  duelistStanceBlockingSkillName?: string | null;
  /** 장착 패시브의 평타 전용 방어 관통. */
  passiveBasicDefPenetrationPct?: number;
  /** 평타 치명타 뒤 다음 행동 1회 단축률. */
  passiveBasicCritHastePct?: number;
  /** 평타 전용 치명타 확률 상한. */
  passiveBasicCritChanceCap?: number;
};
