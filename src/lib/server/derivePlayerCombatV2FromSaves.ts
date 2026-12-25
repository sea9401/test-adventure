import { parseV2Class, tier1ClassOf } from "@/adventure/data/v2/classes";
import { V2_EQUIPMENT_LIBERATION } from "@/adventure/data/v2/coreLoopConfig";
import { deriveEquippedLiberationEffects } from "@/adventure/data/v2/equipmentLiberationEffects";
import { parseProficiencyForChar } from "@/adventure/data/v2/proficiency";
import { computeStatFloors } from "@/adventure/data/v2/statGrowth";
import { parseEquipmentSave, resolveEquippedForAggregate } from "@/adventure/data/v2/v2Equipment";
import { V2_JOB_CATALOG, jobIdFromLegacy } from "@/adventure/data/v2/v2JobCatalog";
import { jobPassive } from "@/adventure/data/v2/v2JobPassives";
import { aggregateEquippedPassives, parseV2SkillsState } from "@/adventure/data/v2/v2Skills";
import { activeSkillSecretEffects, type SkillSecretCombatEffect } from "@/adventure/data/v2/skillSecretLoadout";
import { parseSkillSecretSave } from "@/adventure/data/v2/skillSecretSave";
import { cheonyangAccuracyToAtkCoef, withSkillSecretPassives } from "@/adventure/v2/combat/skillSecretHooks";
import { rewriteSecretPassive } from "@/adventure/v2/combat/skillSecretFrameDefinitions";
import { V2_STAT_KEYS, type V2StatKey } from "@/adventure/data/v2/v2StatKeys";
import { duelistStanceSnapshot } from "@/adventure/v2/combat/duelistCombat";
import { activeBattlePreps, battlePrepCombatFlat } from "@/adventure/data/v2/battlePrep";
import { activeCookingBuff } from "@/adventure/v2/cooking/food";
import {
  DerivedPlayerCombatV2,
  SavedCharacterV2,
  derivePlayerCombatV2Pure,
} from "./derivePlayerCombatV2Pure";

// 이미 읽은 4개 save 값(character/equipment/proficiency/skills)에서 전투 스탯 derive — DB select
//   없이. derivePlayerCombatV2(select 래퍼)가 read 후 호출한다. 사냥 라우트처럼 save 를 이미
//   lock-read 한 곳이 중복 select 없이 직접 derive 하도록 분리(behavior 는 래퍼와 byte-동일).
//   character 없으면 null(래퍼와 동일).
export function derivePlayerCombatV2FromSaves(saves: {
  // 켜 둔 전투 준비물(숫돌·보강재) 필드는 여기서만 읽는다. Pure 모듈은 줄 수 예산이 동결돼 있다.
  character: (SavedCharacterV2 & { activeBattlePreps?: unknown }) | undefined;
  equipmentSave: unknown;
  proficiencyRaw: unknown;
  skillsRaw: unknown;
  /** `skill-secrets.v1`. 없으면 룬 효과 없음. 아레나 포함 모든 전투에 적용한다. */
  skillSecretsRaw?: unknown;
  /** 아레나·유저 친선전처럼 음식 효과와 전투 준비물을 함께 제외할 때 false. 기본은 PvE 적용(허수아비 대련 포함). */
  includeCookingBuff?: boolean;
}): DerivedPlayerCombatV2 | null {
  const skillSecrets = activeSkillSecretEffects(
    parseSkillSecretSave(saves.skillSecretsRaw),
    parseV2SkillsState(saves.skillsRaw).equipped,
  );
  const derived = deriveWithoutSkillSecrets(saves, skillSecrets);
  if (!derived) return null;
  return skillSecrets.length > 0
    ? { ...derived, player: withSkillSecretPassives({ ...derived.player, skillSecrets }) }
    : derived;
}

function deriveWithoutSkillSecrets(
  saves: Parameters<typeof derivePlayerCombatV2FromSaves>[0],
  skillSecrets: readonly SkillSecretCombatEffect[],
): DerivedPlayerCombatV2 | null {
  const { character, equipmentSave, proficiencyRaw, skillsRaw } = saves;
  if (!character) return null;

  const { owned: v2Owned, equipped: v2EquippedIids } =
    parseEquipmentSave(equipmentSave);
  // 개체(iid) → aggregate 입력(슬롯→id, id→굴림) 해석. aggregate 시그니처 불변 유지.
  const { equipped: v2Equipped, statRolls: v2StatRolls } =
    resolveEquippedForAggregate(v2Owned, v2EquippedIids);
  // PR-prof — 1차 스탯 = 랜덤 레벨 성장(prof.grown), cap = 수행(prof.caps).
  // 옛 수동 분배(training.allocated) 폐기.
  const prof = parseProficiencyForChar(proficiencyRaw, character);
  // 직업 패시브 티어 산정용 — 학습 시그니처. equipped 는 무관(패시브는 장착 불요).
  const learnedSkillIds = parseV2SkillsState(skillsRaw).learned;

  const parsedClass = parseV2Class(character.class);

  // 현재 직업 = jobIdFromLegacy(class, specChoice). save 의 specChoice 는 브리지 해석에만 쓰고,
  //   옛 계파 specEff/트레이트는 미적용(직업 패시브 스킬로 대체). raw specChoice 만 필요.
  const specId =
    typeof character.specChoice === "string" ? character.specChoice : undefined;

  // 직업 시스템 v2 — 패시브는 "장착 패시브 스킬"에서 집계(근력/강건/총명 스탯 + 예기
  //   atkPerDexCoef + 상위 % 패시브 + 다양성 효과 crit/critDmg/evasion/lifesteal). 모험가(none)=
  //   빈 집계(HP% 는 별도).
  //   🔑 이 집계는 V2_CORE_LOOP_V2 와 무관하게 무조건 적용된다 — 직업 시스템은 PR-6(#799)에서
  //   무조건화됐고(플래그 제거), 운영은 NEXT_PUBLIC_V2_CORE_LOOP_V2=true. 다양성 효과 필드도
  //   같은 기존 무조건 경로를 그대로 탄다(신규 게이팅 아님). 플래그-off 는 테스트뿐이고 그쪽은
  //   FromSaves 가 아니라 Pure 를 직접 호출(골든)하므로 이 경로를 타지 않아 바이트 동일 유지.
  const v2JobId = jobIdFromLegacy(parsedClass, specId ?? null);
  const equippedSkillIds = parseV2SkillsState(skillsRaw).equipped;
  // 룬 정의 틀은 대상 스킬의 패시브를 합산 전에 고친다. 룬이 없으면 정의 그대로다.
  const passiveAgg = aggregateEquippedPassives(
    equippedSkillIds,
    v2JobId,
    skillSecrets.length > 0
      ? (skillId, passive) => rewriteSecretPassive(skillId, passive, skillSecrets, { grown: prof.grown })
      : undefined,
  );
  // 직업 내장 보너스 — 현재 직업 1개분(카탈로그 jobBonus, "이 직업에 머무를 이유")을 휴대용
  //   패시브 스탯과 합산. 직업은 하나뿐이라 내장분은 상한이 잡히고, 패시브는 SP 예산 내 누적.
  const innateBonus = V2_JOB_CATALOG[v2JobId]?.jobBonus ?? {};
  const jobBonus: Partial<Record<V2StatKey, number>> = { ...passiveAgg.stat };
  for (const k of V2_STAT_KEYS) {
    const b = innateBonus[k];
    if (b) jobBonus[k] = (jobBonus[k] ?? 0) + b;
  }
  const atkPerDexCoef = passiveAgg.atkPerDexCoef;
  const statPct: Partial<Record<V2StatKey, number>> = { ...passiveAgg.statPct };
  const foodPrimaryPct: Partial<Record<V2StatKey, number>> = {};
  const foodBuff = saves.includeCookingBuff === false
    ? null
    : activeCookingBuff(character.activeFoodBuff);
  if (foodBuff) {
    for (const k of V2_STAT_KEYS) {
      const flat = foodBuff.effect.primaryFlat?.[k];
      if (flat) jobBonus[k] = (jobBonus[k] ?? 0) + flat;
      const pct = foodBuff.effect.primaryPct?.[k];
      if (pct) foodPrimaryPct[k] = pct;
    }
  }
  const maxHpPct = passiveAgg.maxHpPct;
  const maxMpPct = passiveAgg.maxMpPct;
  // 직업 효과 패시브(받피감·spd 등) — specEff 경로로 주입(현재 V2_JOB_PASSIVES 비어 inert).
  const jobPassiveEffect = jobPassive(v2JobId);
  const duelistStance = duelistStanceSnapshot(v2JobId, equippedSkillIds, []);

  const derived = derivePlayerCombatV2Pure({
    level: character.level ?? 1,
    lifeResourceGrowth: prof.lifeResourceGrowth,
    emblemCycleGrowth: prof.emblemCycleGrowth,
    allocatedStats: prof.grown,
    statCaps: prof.caps,
    statFloors: computeStatFloors(prof),
    v2Equipped,
    v2StatRolls,
    hp: character.hp,
    mp: character.mp,
    selectedStanceRaw: character.selectedStance,
    playerClass: parsedClass,
    // 차수 = 현 직업의 proficiency.groups[job].tier (없으면 1차).
    classTier: prof.groups[tier1ClassOf(parsedClass)]?.tier ?? 1,
    learnedSkillIds,
    jobBonus,
    jobPassiveEffect,
    atkPerDexCoef,
    atkPerLukCoef: passiveAgg.atkPerLukCoef,
    statPct,
    foodPrimaryPct,
    liberationEffects: V2_EQUIPMENT_LIBERATION
      ? deriveEquippedLiberationEffects(equipmentSave)
      : undefined,
    liberationCycleGrowth: V2_EQUIPMENT_LIBERATION
      ? prof.liberationCycleGrowth
      : undefined,
    maxHpPct,
    maxMpPct,
    passiveMpCostReductionPct: passiveAgg.mpCostReductionPct,
    passiveFreezeDamagePct: passiveAgg.freezeDamagePct,
    passiveFreezeDelayPct: passiveAgg.freezeDelayPct,
    passiveFreezeRetainStacks: passiveAgg.freezeRetainStacks,
    passiveMagicBarrier: passiveAgg.magicBarrier,
    // 다양성 패시브(A 메타) — 장착 합산분을 엔진 레버로 전달.
    passiveCritPct: passiveAgg.critPct,
    passiveCritDmgPct: passiveAgg.critDmgPct,
    passiveEvasionPct: passiveAgg.evasionPct,
    passiveLifestealPct: passiveAgg.lifestealPct,
    passiveCounterChancePct: passiveAgg.counterChancePct,
    passiveCounterVitCoef: passiveAgg.counterVitCoef,
    passiveCounterDefCoef: passiveAgg.counterDefCoef,
    passiveCounterDamageUsesReflectBoost:
      passiveAgg.counterDamageUsesReflectBoost,
    passiveDefPct: passiveAgg.defPct,
    passivePhysicalDefPct: passiveAgg.physicalDefPct,
    passiveThornsDefPct: passiveAgg.thornsDefPct,
    passiveCounterImpactGain: passiveAgg.counterImpactGain,
    passiveFortressImpactHealPctPerStack: passiveAgg.fortressImpactHealPctPerStack,
    passiveFortressImpactOnHit: passiveAgg.fortressImpactOnHit,
    passiveWindCurrentDamagePctPerStack: passiveAgg.windCurrentDamagePctPerStack,
    passiveBurnDurationBonusTurns: passiveAgg.burnDurationBonusTurns,
    passiveWindCurrentMpRestorePctPerStack: passiveAgg.windCurrentMpRestorePctPerStack,
    passiveWindCurrentRebound: passiveAgg.windCurrentRebound,
    passiveWindCurrentShieldPctPerStack: passiveAgg.windCurrentShieldPctPerStack,
    passiveWindCurrentReleaseEvades: passiveAgg.windCurrentReleaseEvades,
    passiveFortressImpactDamagePctPerStack:
      passiveAgg.fortressImpactDamagePctPerStack,
    passiveFortressDefSkillStatCoefPct:
      passiveAgg.fortressDefSkillStatCoefPct,
    passiveLawInscription: passiveAgg.lawInscription,
    passiveAccuracyPct: passiveAgg.accuracyPct,
    passiveAccuracyToAtkCoef: cheonyangAccuracyToAtkCoef(passiveAgg.accuracyToAtkCoef, skillSecrets),
    passiveAccuracyPerExcessSpiCoef: passiveAgg.accuracyPerExcessSpiCoef,
    passiveHealPowerPct: passiveAgg.healPowerPct,
    passiveDamageTakenReductionPct: passiveAgg.damageTakenReductionPct,
    passiveStatusDamageReductionPct: passiveAgg.statusDamageReductionPct,
    passiveBleedPhysicalSkillDamagePctPerStack:
      passiveAgg.bleedPhysicalSkillDamagePctPerStack,
    passiveStoneskinDefPctPerWeight: passiveAgg.stoneskinDefPctPerWeight,
    passiveMagicDefPct: passiveAgg.magicDefPct,
    passiveOpeningMagicDamageReductionPct:
      passiveAgg.openingMagicDamageReductionPct,
    passiveOpeningMagicDamageReductionPhases:
      passiveAgg.openingMagicDamageReductionPhases,
    passivePoisonedEnemyDefReductionPct:
      passiveAgg.poisonedEnemyDefReductionPct,
    passivePoisonDamagePct: passiveAgg.poisonDamagePct,
    passiveBurnDamagePct: passiveAgg.burnDamagePct,
    passiveEnemyPhysicalDefReductionPct:
      passiveAgg.enemyPhysicalDefReductionPct,
    passiveEnemyMagicDefReductionPct: passiveAgg.enemyMagicDefReductionPct,
    passiveBerserkAtkPctPerLostHpPct:
      passiveAgg.berserkAtkPctPerLostHpPct,
    berserkerMadnessRank: passiveAgg.berserkerMadnessRank,
    passiveEnemyMagicVulnPctPerStack:
      passiveAgg.enemyMagicVulnPctPerStack,
    passiveEnemyMagicVulnApplyChancePct:
      passiveAgg.enemyMagicVulnApplyChancePct,
    passivePhysicalSkillDamagePct: passiveAgg.physicalSkillDamagePct,
    passiveMagicSkillDamagePct: passiveAgg.magicSkillDamagePct,
    passiveSkillShieldPowerPct: passiveAgg.skillShieldPowerPct,
    passiveShieldedMagicSkillDamagePct: passiveAgg.shieldedMagicSkillDamagePct,
    passiveSingleHitPhysicalSkillDamagePct:
      passiveAgg.singleHitPhysicalSkillDamagePct,
    passiveSpdToAtkMaxPct: passiveAgg.spdToAtkMaxPct,
    passiveSpdPerLukCoef: passiveAgg.spdPerLukCoef,
    passiveSkillCritOverflow: passiveAgg.skillCritOverflow,
    passiveSkillCritDmgPct: passiveAgg.skillCritDmgPct,
    passiveEquipmentMagicSkillCritConversion:
      passiveAgg.equipmentMagicSkillCritConversion,
    passiveSkillCritAfterEvade: passiveAgg.skillCritAfterEvade,
    passiveComboFinisherBonusPct: passiveAgg.comboFinisherBonusPct,
    ...(v2JobId in V2_JOB_CATALOG &&
    ["duelist", "contender", "undefeated", "grandchampion"].includes(v2JobId)
      ? {
          duelistStanceBonusPct: duelistStance.bonusPct,
          duelistStanceBlockingSkillName: duelistStance.blockingSkillName,
        }
      : {}),
    passiveBasicDefPenetrationPct: passiveAgg.basicDefPenetrationPct,
    passiveBasicCritHastePct: passiveAgg.basicCritHastePct,
    passiveBasicCritChanceCap: passiveAgg.basicCritChanceCap,
  });
  // 전투 준비물(숫돌·보강재·어유)은 음식과 같은 범위에 적용되고, 음식을 제외하는 전투에서는 함께 빠진다.
  const prepFlat =
    saves.includeCookingBuff === false
      ? null
      : battlePrepCombatFlat(activeBattlePreps(character.activeBattlePreps));
  const hasPrepFlat = prepFlat !== null && Object.values(prepFlat).some((value) => value > 0);
  const foodFlat = foodBuff?.effect.combatFlat;
  if (!foodFlat && !hasPrepFlat) return derived;
  const flat = {
    atk: (foodFlat?.atk ?? 0) + (prepFlat?.atk ?? 0),
    magicAtk: (foodFlat?.magicAtk ?? 0) + (prepFlat?.magicAtk ?? 0),
    def: (foodFlat?.def ?? 0) + (prepFlat?.def ?? 0),
    magicDef: (foodFlat?.magicDef ?? 0) + (prepFlat?.magicDef ?? 0),
    maxHp: (foodFlat?.maxHp ?? 0) + (prepFlat?.maxHp ?? 0),
    maxMp: (foodFlat?.maxMp ?? 0) + (prepFlat?.maxMp ?? 0),
    accuracy: foodFlat?.accuracy ?? 0,
  };
  const maxHp = derived.maxHp + flat.maxHp;
  const maxMp = (derived.player.maxMp ?? 0) + flat.maxMp;
  // Pure 는 현재 HP·MP를 준비물·음식을 더하기 전 최대치로 자른다. 늘어난 최대치 기준으로 다시
  // 잘라야 가득 채운 저장값이 매번 깎여 보이지 않는다(건의 #862).
  const hp = Math.max(0, Math.min(character.hp ?? maxHp, maxHp));
  const mp = Math.max(0, Math.min(character.mp ?? maxMp, maxMp));
  return {
    ...derived,
    maxHp,
    player: {
      ...derived.player,
      hp,
      mp,
      atk: derived.player.atk + flat.atk,
      magicAtk: (derived.player.magicAtk ?? derived.player.atk) + flat.magicAtk,
      def: derived.player.def + flat.def,
      magicDef: (derived.player.magicDef ?? 0) + flat.magicDef,
      accRating: (derived.player.accRating ?? 0) + flat.accuracy,
      maxHp,
      maxMp,
    },
  };
}
