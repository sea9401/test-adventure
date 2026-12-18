import { skillGateRecorder } from "./combatDiagnostics";
import { type BleedChangeIntent, type V2Dot, type V2DotTag } from "./combatDots";
import { combatRandom } from "./combatRandom";
import { v2SkillHasDirectMagicDamage } from "./skillDamageClassification";
export * from "./combatDots";
export { distributeBoostedHits } from "./hitDistribution";
export { v2SkillHasDirectMagicDamage } from "./skillDamageClassification";
// 두 전투 엔진(engine.ts = PvE, engine-pvp.ts = PvP)이 공유하는 순수 헬퍼.
//
// 두 엔진은 데이터 모델이 다르다 — PvE 는 비대칭(player vs enemy), PvP 는 대칭(side vs side).
// 그래서 턴 상태머신·데미지 계산은 각자 갖되, 모델과 무관한 순수 계산은 여기 한 곳에 둔다.
// 한쪽만 고쳐 둘이 어긋나는 divergence(예: 추가공격 롤이 PvP 에서만 +1 로 막혀 있던 버그)를 막기 위함.
//
// PlayerCombat 은 engine.ts 에서 정의 — type-only import 라 런타임 순환참조 없음(타입은 소거).

import type { APSkillEffect } from "@/adventure/character/apSkills";
import { computeHealAmount, type Potion } from "@/adventure/data/potions";
import { createPain, castPainRitual, painResources, PAIN_CORE, PAIN_CYCLE, PAIN_OFFICIANT, type PainState } from "./darkPriest";
import type { StatKey } from "@/adventure/data/stats";
import { resolveElementalResonanceCombat, selectV2CastVariant } from "@/adventure/data/v2/elementalResonance";
import { V2_ELEMENT_LABEL, type V2Element } from "@/adventure/data/v2/elements";
import { skillRitualFocusBonusFor, skillRitualPowerBonusFor } from "@/adventure/data/v2/skillRitual";
import type { SkillSecretCombatEffect } from "@/adventure/data/v2/skillSecretLoadout";
import { cheolongIronWall } from "./fortressKnight";
import { skillSecretDefinition } from "./skillSecretDefinitions";
import { ilseomTwoHitPct, manaRestoreCap, meditateRestorePct, skillSecretCastRuntime, skillSecretHitWeights, skillSecretOnceCooldown, type SkillSecretRuntime, bloodScentBonusPct, equippedBleedHunt } from "./skillSecretHooks";
import {
BLEED_MAX_STACKS,
DEFAULT_MAGIC_PENETRATION,
magicDefenseDamageReductionPct,
PHYSICAL_DEF_MITIGATION_MAX_PCT,
PHYSICAL_DEF_MITIGATION_SCALE,
physicalDefenseDamageReductionPct,
POISON_MAX_STACKS,
} from "@/adventure/data/v2/v2CombatConstants";
import {
effectiveCombatPatternFromEquipped,
isLimitedRecoverySkillId,
rebalanceDynamicV2SkillEffects,
V2_SKILLS,
v2SkillMpCostValue,
type V2SkillDefinition,
type V2SkillEffect,
type V2SkillId,
type V2SkillsState,
} from "@/adventure/data/v2/v2Skills";
import { normalizeWindCurrent } from "@/adventure/data/v2/windCurrent";
import { evaluateCombatPatternCandidates, V2_PATTERN_DOT_POWER_MULT, V2_PATTERN_SKILL_MIN_BASIC_MULT_BY_TIER, V2_PATTERN_SKILL_POWER_MULT_BY_TIER, v2PureSkillFormulaCoefficients, v2SkillAttackCoef, v2SkillHealStatCoef, v2SpecializedSkillStatCoef, type BossUniquePatternResource, type V2CombatPattern, type V2CombatRole, type V2PatternCtx, type V2PatternSelfStatus } from "./combatPattern";
import { type PlayerCombat } from "./engineState";
import { lineageSpellMpReductionFor, lineageSpellMpReductions, vulnDurationBonusTurns, vulnerableTargetPiercePct } from "./lightningCast";
import { holyJudgmentCoefficient, normalizeHolyPower, type HolyPowerState } from "./holyPower";
import { canReleaseLawInscriptions, emptyLawInscriptionState, lawInscriptionGainForCast, lawInscriptionRelease, lawInscriptionTotal, normalizeLawInscriptionState, type LawInscriptionState } from "./lawInscription";
import { clampMutationResource, equippedWeightCyclePassives, mutationCastTransition, resolveWeightCycleCast, weightPhysicalSkillMultiplier, type MutationCastTransition } from "./mutationCombat";
import { equippedMutantLineProfile, mutantLineResources, resolveMutantLineCast, type MutantLineState } from "./mutantLineCombat";
import { type TripleWardState } from "./tripleWard";
import { countedMagicVulnStacks } from "./magicVulnStacks";

// 기본 명중 상수는 v2CombatConstants 로 이관(UI StatsPanel 이 무거운 combatShared 를 끌어오지
// 않고 가벼운 상수 파일에서 읽도록). 두 엔진은 여전히 combatShared 에서 import 하므로 재노출.
export { V2_BASE_MISS_PCT } from "@/adventure/data/v2/v2CombatConstants";

export const AP_SKILLS_PER_TURN_CAP = 3;

/** 중독·출혈 등 상태이상 피해에만 적용하는 방어 옵션. 직접 피해와 제어 효과는 건드리지 않는다. */
export function statusDamageAfterReduction(
  damageRaw: number,
  reductionPctRaw: number | undefined,
): number {
  const damage = Math.max(0, Math.floor(Number(damageRaw) || 0));
  const reductionPct = Math.min(
    100,
    Math.max(0, Number(reductionPctRaw) || 0),
  );
  return Math.max(0, Math.floor(damage * (1 - reductionPct / 100)));
}

// 시한부 버프/디버프 턴 카운터 — 매 플레이어 턴 진입 시 8개 TurnsLeft 필드 일괄 -1(0 하한).
// PvE BattleBuffs / PvP PvPSideBuffs 공용(두 타입의 해당 필드 동형) — 단일 소스.
type TimedBuffTurns = {
  playerDmgReductionTurnsLeft: number;
  playerAtkBuffTurnsLeft: number;
  playerDefDebuffTurnsLeft: number;
  playerSpdTurnsLeft: number;
  enemyDefDebuffTurnsLeft: number;
  enemySpdTurnsLeft: number;
  enemySilenceTurnsLeft: number;
  playerLifestealTurnsLeft: number;
  enemyMagicDefDebuffTurnsLeft?: number;
  tier6UnityTurnsLeft?: number;
};
export function decrementTimedBuffs<T extends TimedBuffTurns>(buffs: T): T {
  return {
    ...buffs,
    playerDmgReductionTurnsLeft: Math.max(0, buffs.playerDmgReductionTurnsLeft - 1),
    playerAtkBuffTurnsLeft: Math.max(0, buffs.playerAtkBuffTurnsLeft - 1),
    playerDefDebuffTurnsLeft: Math.max(0, buffs.playerDefDebuffTurnsLeft - 1),
    playerSpdTurnsLeft: Math.max(0, buffs.playerSpdTurnsLeft - 1),
    enemyDefDebuffTurnsLeft: Math.max(0, buffs.enemyDefDebuffTurnsLeft - 1),
    enemySpdTurnsLeft: Math.max(0, buffs.enemySpdTurnsLeft - 1),
    enemySilenceTurnsLeft: Math.max(0, buffs.enemySilenceTurnsLeft - 1),
    playerLifestealTurnsLeft: Math.max(0, buffs.playerLifestealTurnsLeft - 1),
    ...(buffs.enemyMagicDefDebuffTurnsLeft != null
      ? {
          enemyMagicDefDebuffTurnsLeft: Math.max(
            0,
            buffs.enemyMagicDefDebuffTurnsLeft - 1,
          ),
        }
      : {}),
    ...(buffs.tier6UnityTurnsLeft != null
      ? {
          tier6UnityTurnsLeft: Math.max(0, buffs.tier6UnityTurnsLeft - 1),
        }
      : {}),
  };
}

export function isOffensiveApEffect(effect: APSkillEffect): boolean {
  return (
    effect.kind === "atk_multiplier" ||
    effect.kind === "multi_hit_self_damage" ||
    effect.kind === "atk_multiplier_with_silence" ||
    effect.kind === "atk_plus_spd_pct_bonus"
  );
}

// AP 스킬 effect → 공격 배수/방어무시/회피무시/타격수. atk_multiplier 계열(광살참
// multi_hit_self_damage·천뢰 일격 atk_multiplier_with_silence 포함)이 atkMult/ignoresDef/
// ignoresEvasion 를 공유한다. 두 엔진(PvE/PvP)이 토씨까지 같던 블록을 한 곳으로 — 한쪽만
// 고쳐 어긋나는 divergence 방지. 동작은 옛 인라인 조건과 동일.
export function extractApEffect(effect: APSkillEffect | undefined): {
  atkMult: number;
  ignoresDef: boolean;
  ignoresEvasion: boolean;
  hits: number;
} {
  if (
    effect?.kind === "atk_multiplier" ||
    effect?.kind === "multi_hit_self_damage" ||
    effect?.kind === "atk_multiplier_with_silence"
  ) {
    return {
      atkMult: effect.atkMult,
      ignoresDef: effect.ignoresDef === true,
      ignoresEvasion: effect.ignoresEvasion === true,
      hits: effect.kind === "multi_hit_self_damage" ? effect.hits : 1,
    };
  }
  return { atkMult: 1, ignoresDef: false, ignoresEvasion: false, hits: 1 };
}

// 공격 횟수 롤 — base(attackCount) + 추가타. 추가공격 확률은 100% 초과 가능:
// 정수부는 보장 추가타, 나머지(%)는 확률. (예: 150% → +1 보장 + 50% 확률로 +1 더.)
export function rollAttackCount(player: PlayerCombat): number {
  const base = Math.max(1, player.attackCount);
  const luckBonus = player.universalLuckBonusPct ?? 0;
  const chance = (player.extraAttackChancePct ?? 0) + luckBonus;
  if (chance <= 0) return base;
  const guaranteed = Math.floor(chance / 100);
  const remainder = chance - guaranteed * 100;
  const extra = guaranteed + (combatRandom() * 100 < remainder ? 1 : 0);
  return base + extra;
}

// 평타 데미지 하한 비율 — 평타는 def 가 atk 를 초과해도 atk 의 이 비율은 보장(0 딜 방지).
//   v2DamageAmount(스킬)의 minDamage 하한과는 별개 — 평타 전용 바닥이다.
export const DAMAGE_FLOOR_FRACTION = 0.15;

// 평타 1타 데미지 = max(1, ceil(atk×하한비율), atk−def). 엔진 평타·패턴 "평타 바닥" 모델 공유.
//   (구 engine.ts 정의를 여기로 이전 — combatShared 가 더 하위 레이어라 engine 이 재노출.)
//   ⚠️ 플레이어→적(공격) 전용. 적→플레이어(피격)는 damageToDefender(비대칭 비율감산).
export function damageBetween(atk: number, def: number): number {
  const minByAtk = Math.ceil(Math.max(0, atk) * DAMAGE_FLOOR_FRACTION);
  return Math.max(1, minByAtk, atk - def);
}

// 방어력 점감식 — **적→플레이어 피격 전용**. 공격력과 무관하게 같은 방어력은 같은 비율을
// 줄이고, 경감률은 85% × def/(def+500)으로 85%에 점근한다. 플레이어→적 평타는 기존
// damageBetween 선형식을 유지한다. 두 경로 모두 방어 계산 단계에서 공격력의 15% 하한을 둔다.
export const DEF_MITIGATION_MAX_PCT = PHYSICAL_DEF_MITIGATION_MAX_PCT;
export const DEF_MITIGATION_SCALE = PHYSICAL_DEF_MITIGATION_SCALE;
export function damageToDefender(atk: number, def: number): number {
  const a = Math.max(0, atk);
  const d = Math.max(0, def);
  const minByAtk = Math.ceil(a * DAMAGE_FLOOR_FRACTION);
  // 방어 효율은 몬스터 공격력과 무관한 점감 곡선으로 계산한다. 새 사냥터의 공격력이
  // 올라가도 같은 방어력의 경감률은 유지되며, 85%에는 점근하지만 도달하지 않는다.
  const mitigationPct = physicalDefenseDamageReductionPct(d);
  const mitigated = Math.round(a * (1 - mitigationPct / 100));
  return Math.max(1, minByAtk, mitigated);
}

// 적→플레이어 마법 피격 전용. 공격력은 원피해만 결정하고 마법 관통도가 마방 효율과
// 대결한다. 관통 필드가 없는 직접 생성 몬스터·옛 리플레이는 공용 기본값을 사용한다.
export function damageToMagicDefender(
  atk: number,
  magicDef: number,
  magicPenetration: number = DEFAULT_MAGIC_PENETRATION,
): number {
  const a = Math.max(0, atk);
  const d = Math.max(0, magicDef);
  const minByAtk = Math.ceil(a * DAMAGE_FLOOR_FRACTION);
  const mitigationPct = magicDefenseDamageReductionPct(
    d,
    magicPenetration,
  );
  const mitigated = Math.round(a * (1 - mitigationPct / 100));
  return Math.max(1, minByAtk, mitigated);
}

// 포션 회복량(정수, 현재 HP 클램프 전). computeHealAmount 에 potionHealPct(연단의 룬 등) 가산.
// HP 클램프·상태 반영·로그는 상태 모델이 다른 각 엔진이 직접 처리한다.
export function potionHealAmount(
  potion: Potion,
  maxHp: number,
  potionHealPct: number,
): number {
  const baseHeal = computeHealAmount(potion, maxHp);
  return Math.floor(baseHeal * (1 + (potionHealPct ?? 0) / 100));
}

// ── v2 DoT ────────────────────────────────────────────────────────────────
// 지속 피해 생성·중첩·만료는 combatDots.ts에서 재노출한다.
// ── v2 스킬 런타임 (PR-4a~b) ──────────────────────────────────────────────
// v2 스탯 스킬 시스템 (v2_skill_*, V2_SKILLS) 의 전투 런타임 헬퍼. PR-7a 부터 옛 spell
// 시스템 (data/v2/spells.ts) 폐기 — 모든 마법은 V2SkillsState 로 통합. MP 풀은 단판 풀충전 모델.

export type V2SkillCooldowns = Partial<Record<V2SkillId, number>>;

// v2 스킬 selfBuff/enemyDebuff 의 stat 별 시한부 효과. PR-4b.
// pct 정수 퍼센트, turns 남은 턴 (매 player turn 진입 시 -1, 0 도달이면 제거).
// 같은 stat 키에 새 buff/debuff 가 박히면 덮어쓰기 (refresh) — pct/turns 새 값으로.
export type V2BuffEntry = { pct: number; turns: number };
export type V2BuffMap = Partial<Record<StatKey, V2BuffEntry>>;

// 매 player turn 진입 시 turns -1. 0 이하 키는 제거.
export function tickV2BuffMap(map: V2BuffMap): V2BuffMap {
  const next: V2BuffMap = {};
  for (const [stat, entry] of Object.entries(map)) {
    if (!entry) continue;
    if (entry.turns > 1) next[stat as StatKey] = { pct: entry.pct, turns: entry.turns - 1 };
    // turns <= 1 → drop.
  }
  return next;
}

// 활성화된 buff/debuff 의 stat 별 효과 % (turns > 0 인 것만). 0 이면 효과 없음.
// caller 는 stat 곱셈 보정에 사용 — 예: atk *= (1 + buffPct/100), atk *= (1 - debuffPct/100).
export function v2BuffActive(map: V2BuffMap, stat: StatKey): number {
  const entry = map[stat];
  if (!entry || entry.turns <= 0) return 0;
  return entry.pct;
}

// atk 에 기여하는 stat 의 buff/debuff 합산 → 곱셈 multiplier (1 + Σbuff% − Σdebuff%).
// PR-5a: 격리 해제 — v2 buff/debuff 가 일반 공격에도 영향. atk 기여 stat = str/dex/spd/luk.
// int 는 일반 공격 atk 와 무관 (마법/MP 자원만 관련) — 합산에서 제외.
// 0 floor — 합산 debuff 가 buff+100% 초과해도 atk 음수 안 되게.
// PR-2 strict §4 — 물리 atk 버프는 STR 만 (dex/spd/luk atk 보조 폐기와 일관).
const V2_ATK_STATS: readonly StatKey[] = ["str"];
export function v2AtkBuffMult(
  selfBuffs: V2BuffMap,
  selfDebuffs: V2BuffMap,
): number {
  let totalBuff = 0;
  let totalDebuff = 0;
  for (const s of V2_ATK_STATS) {
    totalBuff += v2BuffActive(selfBuffs, s);
    totalDebuff += v2BuffActive(selfDebuffs, s);
  }
  return Math.max(0, 1 + totalBuff / 100 - totalDebuff / 100);
}

// 마법 데미지에 기여하는 stat 의 buff/debuff → 곱셈 multiplier. 마법 축 = int 만.
// 물리의 v2AtkBuffMult(str/dex/spd/luk) 와 대칭 — int 는 그쪽에서 제외돼 있어 명상(int +10%
// selfBuff)·정신 안개(int enemyDebuff)가 그동안 전투 no-op 였다. 마법 경로(scaling="magic")
// 가 이 헬퍼를 쓰면서 비로소 실효를 가진다. 공격자 자신의 int buff 가 자기 마법을 키우고,
// 자신에게 박힌 int debuff(상대의 정신 안개)가 자기 마법을 깎는다. 0 floor.
export function v2MagicBuffMult(
  selfBuffs: V2BuffMap,
  selfDebuffs: V2BuffMap,
): number {
  const buff = v2BuffActive(selfBuffs, "int");
  const debuff = v2BuffActive(selfDebuffs, "int");
  return Math.max(0, 1 + buff / 100 - debuff / 100);
}

// def 에 기여하는 stat = vit 만 (다른 stat 은 def 무관).
// vit buff → +%, vit debuff → −%. 0 floor.
export function v2DefBuffMult(
  selfBuffs: V2BuffMap,
  selfDebuffs: V2BuffMap,
): number {
  const vitBuff = v2BuffActive(selfBuffs, "vit");
  const vitDebuff = v2BuffActive(selfDebuffs, "vit");
  return Math.max(0, 1 + vitBuff / 100 - vitDebuff / 100);
}

// ── v2 스킬 effect 계산 (PR-4b → PR-5a) ───────────────────────────────────
// PR-4a 의 cast 결정 + MP/cd 외에 실제 효과(damage/heal/buff/debuff) 를 계산.
// PR-5a 격리 해제: v2 buff/debuff 가 일반 공격에도 영향 → v2DamageAmount 도 공통 헬퍼
// (v2AtkBuffMult / v2DefBuffMult) 사용해 일관성 유지. scalingStat 인자 폐지 — atk 기여
// stat 전부 합산 (이전엔 def.stat 한 stat 만 사용했으나 격리 해제 의미 약해 폐기).

// v2 스킬 damage 계산. (물리) statCoef × attackerAtk × v2AtkBuffMult + baseFlat,
// (마법) statCoef × attackerMagicAtk × v2MagicBuffMult + baseFlat 을 raw 로, 적 def 에
// v2DefBuffMult(target) 곱 후 damageBetween. 일반 공격과 같은 경로(DEF 적용, 물리·마법 공유).
//   - scaling: "magic" 이면 magicAtk(INT 환산)+int 버프 배수, 아니면 atk+물리 버프 배수.
//   - attackerMagicAtk 미지정(적·구 호출) 이면 attackerAtk 로 폴백 → 물리와 동일 동작 보존.
//   - attackerSelfBuffs / attackerSelfDebuffs: 공격자 측 (물리=str/dex/spd/luk, 마법=int)
//   - targetSelfBuffs / targetSelfDebuffs: 방어자 측 (vit 만 def 에 영향)
export function v2DamageAmount(args: {
  attackerAtk: number;
  attackerMagicAtk?: number;
  // PR-2 — 공격자 물리 스킬 최소 데미지. 미지정=0(하한 1 유지).
  attackerMinDamage?: number;
  // 마법 스킬 최소 데미지. 미지정이면 기존 attackerMinDamage 로 폴백한다.
  attackerMagicMinDamage?: number;
  scaling?: "physical" | "magic";
  targetDef: number;
  // PR-2 — 마법 방어력. scaling="magic" 일 때 사용, 미지정이면 물리 def 폴백(몹·구호출 보존).
  targetMagicDef?: number;
  statCoef: number;
  baseFlat: number;
  attackerSelfBuffs: V2BuffMap;
  attackerSelfDebuffs: V2BuffMap;
  targetSelfBuffs: V2BuffMap;
  targetSelfDebuffs: V2BuffMap;
  // PR-5b — 스킬 속성 보정 배수. 평타속성(atk 에 baked) 대비 스킬속성으로 재정규화한 비율.
  // 미지정/1 = 보정 없음(평타속성 그대로). atk 기여분(base)에만 적용, baseFlat 은 불변.
  elementMult?: number;
}): number {
  const isMagic = args.scaling === "magic";
  const base =
    (isMagic ? args.attackerMagicAtk ?? args.attackerAtk : args.attackerAtk) *
    (args.elementMult ?? 1);
  const mult = isMagic
    ? v2MagicBuffMult(args.attackerSelfBuffs, args.attackerSelfDebuffs)
    : v2AtkBuffMult(args.attackerSelfBuffs, args.attackerSelfDebuffs);
  const defMult = v2DefBuffMult(args.targetSelfBuffs, args.targetSelfDebuffs);
  const rawAtk = Math.floor(base * mult * args.statCoef) + args.baseFlat;
  // 마법 데미지는 마법 방어력으로 경감(미지정=물리 def 폴백). 물리는 물리 def.
  const defStat = isMagic ? args.targetMagicDef ?? args.targetDef : args.targetDef;
  const effectiveDef = Math.floor(defStat * defMult);
  // 직접 피해 스킬 하한은 공격 계열별로 선택한다. 마법 하한 미지정 호출은 물리 하한으로
  // 폴백해 기존 적·테스트·저장 데이터의 동작을 보존한다.
  const floor = Math.max(
    1,
    isMagic
      ? args.attackerMagicMinDamage ?? args.attackerMinDamage ?? 0
      : args.attackerMinDamage ?? 0,
  );
  return Math.max(floor, rawAtk - effectiveDef);
}

// v2 스킬 heal 계산. pctMaxHp × maxHp / 100 + flat (caller 가 maxHp 클램프).
export function v2HealAmount(args: {
  attackerMaxHp: number;
  pctMaxHp: number;
  flat: number;
  // PR-2 — 회복량 배수(활력·정신). 미지정=1.
  healMult?: number;
}): number {
  const pctPart = Math.floor((args.attackerMaxHp * args.pctMaxHp) / 100);
  const base = Math.max(0, pctPart + args.flat);
  return Math.floor(base * (args.healMult ?? 1));
}

/** 받는 회복량 배율을 최종 회복 산출값에 한 번만 적용한다. */
export function healingAfterReceivedMultiplier(
  amount: number,
  receivedHealMult?: number,
): number {
  const normalized = Math.max(0, amount);
  if (receivedHealMult == null || receivedHealMult === 1) return normalized;
  return Math.floor(normalized * Math.max(0, receivedHealMult));
}

// MP-throttle 모델 — 전 스킬 쿨다운 폐지(데이터 cooldown:0), MP 소모량이 유일 throttle.
// P5 — 고정 절대값(v2Skills.v2SkillMpCostValue): 기준 풀 × % × 계열 × 차수. 무료·몬스터는 리터럴.
export function v2SkillMpCost(def: V2SkillDefinition): number {
  return v2SkillMpCostValue(def);
}

// PR-5b — monster.v2MaxMp 미지정 시 자동 시드. equipped 중 max mpCost × 3 → 약 3-5 회 cast.
// 0 = equipped 비어 cast 불가능. monster 데이터 작성 부담 줄이는 default.
export function defaultV2MaxMpFor(skills: V2SkillsState): number {
  if (skills.equipped.length === 0) return 0;
  let maxCost = 0;
  for (const id of skills.equipped) {
    const def = V2_SKILLS[id];
    const cost = def ? v2SkillMpCost(def) : 0;
    if (cost > maxCost) maxCost = cost;
  }
  return maxCost * 3;
}

export function emptyV2SkillCooldowns(): V2SkillCooldowns {
  return {};
}

const ONCE_PER_BATTLE_COOLDOWN = 1_000_000;
const PVP_LIMITED_RECOVERY_EFFECT_MULT = 0.5;

// 매 플레이어 턴 진입 시 호출. 양수 카운터 -1 (0 이하 키는 삭제 — ready 상태).
export function tickV2SkillCooldowns(map: V2SkillCooldowns): V2SkillCooldowns {
  const next: V2SkillCooldowns = {};
  for (const [id, n] of Object.entries(map)) {
    if (typeof n !== "number") continue;
    if (n > 1) next[id as V2SkillId] = n - 1;
    // n <= 1 → drop (0 = ready, 음수는 정상 상태 아님이나 보수적으로 drop).
  }
  return next;
}

// 슬롯 우선순위로 발동 가능한 첫 스킬 선택. 조건:
//   (a) cooldowns[id] === 0 (또는 undefined),
//   (b) mp >= def.mpCost,
//   (c) 일반 효과 또는 즉시 도발처럼 독립 실행 메타 효과가 있음.
// equipped 배열 순서가 우선순위 = 자동 발동 정책 (spec Section 6.4 PR-4 contract).
export function pickAutoCastV2Skill(args: {
  equipped: readonly V2SkillId[];
  cooldowns: V2SkillCooldowns;
  mp: number;
}): V2SkillId | null {
  for (const id of args.equipped) {
    const def = V2_SKILLS[id];
    if (!def) continue;
    if ((args.cooldowns[id] ?? 0) > 0) continue;
    if (args.mp < v2SkillMpCost(def)) continue;
    if (
      def.effects.length === 0 &&
      !def.provokeImmediateBasicAttacks &&
      !def.duelistDeclaration &&
      !def.ironWallReflect &&
      !def.holyPower &&
      !def.painRitual &&
      !def.consumesLawInscriptions &&
      !(def.mutationWeightGain ?? 0)
    ) continue;
    return id;
  }
  return null;
}

// v2 스킬 cast 한 번의 결과.
//   PR-4a (framework):
//     - nextMp / nextCooldowns: MP 차감 + cd 세팅 후 상태
//     - castSkillId / castSkillName: 발동된 스킬 (없으면 null)
//   PR-4b (효과 적용):
//     - enemyDamage: damage effect 들의 합 (0 = 미발동)
//     - selfHeal: heal effect 들의 합 (caller 가 maxHp 클램프, 0 = 미발동)
//     - selfHealOnMiss: 상대에게 피해를 주지 못해도 유지되는 독립 자가 회복분
//     - selfBuffsToApply: selfBuff effect 의 {stat,pct,turns} 목록 — caller 가 state.v2SelfBuffs 갱신
//     - enemyDebuffsToApply: enemyDebuff effect 의 {stat,pct,turns} 목록 — caller 가 target.v2SelfDebuffs 갱신
//   PR-8 (DoT 적용):
//     - dotsToApplyToTarget: tagged dot entry 목록 — caller 가 target.v2Dots 갱신.
export type V2SkillBuffApply = { stat: StatKey; pct: number; turns: number };
export type V2SkillDotApply = V2Dot;
// PR2-B 파생 스탯 버프 — 회피(선풍각)·크리율(연환집중)·받피감 등 StatKey 밖.
export type V2SkillPctBuffApply = {
  target: "evasion" | "crit" | "damageReduction" | "reflectDamage";
  pct: number;
  turns: number;
};
export type V2BerserkerCastContext = {
  madnessRank: 0 | 1 | 2 | 3 | 4;
  finisherReady: boolean;
  deathDamageReady: boolean;
  annihilationUsesRemaining: number;
};
export type V2BerserkerCastTransition = {
  grantFinisher: boolean;
  consumeFinisher: boolean;
  consumeDeathDamage: boolean;
  consumeAnnihilationUse: boolean;
  forceSkillCrit: boolean;
  bonusSkillCritDamagePct: number;
};
const EMPTY_BERSERKER_CAST_TRANSITION: V2BerserkerCastTransition = {
  grantFinisher: false,
  consumeFinisher: false,
  consumeDeathDamage: false,
  consumeAnnihilationUse: false,
  forceSkillCrit: false,
  bonusSkillCritDamagePct: 0,
};

const PURE_DIRECT_DAMAGE_KINDS = new Set<V2SkillEffect["kind"]>([
  "damage",
  "hpCostDamage",
  "missingHpDamage",
  "executeDamage",
  "ambushDamage",
  "stackPayoffDamage",
]);

/** 변형·장착 시너지까지 반영된 효과 배열이 순수 직접 물리 공격인지 판정한다. */
export function isPureDirectPhysicalSkill(
  category: V2SkillDefinition["category"],
  effects: readonly V2SkillEffect[],
): boolean {
  if (category !== "attack") return false;
  const directEffects = effects.filter((effect) =>
    PURE_DIRECT_DAMAGE_KINDS.has(effect.kind),
  );
  if (directEffects.length === 0) return false;
  return directEffects.every((effect) => {
    const scaling = "scaling" in effect ? effect.scaling : undefined;
    return scaling !== "magic" && scaling !== "spi";
  });
}

export type V2SkillCastResult = {
  nextMp: number;
  /** 스킬 내부 MP 회복을 적용하기 전에 실제로 지불한 MP. */
  mpSpent: number;
  nextCooldowns: V2SkillCooldowns;
  castSkillId: V2SkillId | null;
  castSkillName: string | null;
  /** 교대 후보가 실제 발동했을 때 전투 상태에 반영할 순서 진행. */
  patternAlternateTransition?: { key: string; skillId: string };
  enemyDamage: number;
  /** enemyDamage 중 scaling="magic"/"spi" 피해 효과에서 나온 피해분. */
  magicEnemyDamage: number;
  /** 적중한 시전 1회가 대상에게 요청하는 한기 증가량. */
  frostChillGain: number;
  /** 적에게 가한 damage 효과별 개별 피해(다단 스킬 = 타당 1개). 합 = enemyDamage.
   *  엔진이 전투 로그를 타마다 한 줄로 쪼개는 데 사용(부스트는 distributeBoostedHits 로 분배). */
  hitDamages: number[];
  /** hitDamages 각 타격이 마나 실드 분할 대상인지 여부. 처형 피해처럼 명시적으로
   *  우회하는 타격만 false이며, 복합 스킬에서도 타격별 분류를 보존한다. */
  hitManaShieldEligible: boolean[];
  painCast?: ReturnType<typeof castPainRitual>;
  selfHeal: number;
  /** 빗나감 시에도 유지되는 직접 회복분. healFromDamage 회복은 포함하지 않는다. */
  selfHealOnMiss: number;
  /** 시전 전 출혈 스냅샷으로 얻은 이번 스킬의 조건부 적중 보너스(%p). */
  skillAccuracyBonusPct: number;
  /** 명중 뒤 실제로 감소시킨 대상 HP를 기준으로 엔진이 계산할 회복 비율. */
  healFromActualDamagePct: number;
  /** 기존 출혈의 스택·지속만 바꾸는 명중 후 적용 의도. */
  bleedChangeToApply?: BleedChangeIntent;
  selfBuffsToApply: V2SkillBuffApply[];
  enemyDebuffsToApply: V2SkillBuffApply[];
  dotsToApplyToTarget: V2SkillDotApply[];
  // PR2-B 신규 메커닉 — caller(엔진 PvE/PvP)가 적용.
  selfHpCost: number; // 사혈격 — 시전자 HP 소모량(절대값)
  selfBuffPctToApply: V2SkillPctBuffApply[]; // 파생 스탯 버프
  guaranteedEvadesToAdd: number; // 다음 피격 확정 회피 횟수 — 기존 evadesRemaining에 합산
  shieldToApply?: { hp: number; mp: number; turns: number }; // 마나 보호막(흡수량)
  selfRegenToApply?: { pctMaxHpPerTurn: number; turns: number }; // 운기 리젠
  enemyVulnToApply?: { pct: number; turns: number }; // 속박 취약(받는 피해 +%)
  enemyMagicVulnToApply?: { pct: number; turns: number }; // 법칙술사 침식 — 받는 직접 마법 피해 +%
  enemyEvasionDownToApply?: { pct: number; turns: number }; // 실명 — 적 회피도 -%
  enemyAccuracyDownToApply?: { pct: number; turns: number }; // 암흑 — 적 적중도 -%
  selfHasteToApply?: { pct: number }; // 바람(원소술사) — ATB 내 다음 행동 가속 %(1회). 비-ATB 무시.
  enemyDelayToApply?: { pct: number }; // 대지(원소술사) — ATB 적 다음 행동 지연 %(1회). 비-ATB 무시.
  enemyHealReduceToApply?: { pct: number; turns: number }; // 화상(원소술사 불) — 적 회복 −%(N턴)
  enemyDamageDownToApply?: { pct: number; turns: number; nextAttackOnly?: boolean }; // 쇠약 — 적 주는 직접 피해 −%(N턴)
  enemySkillProcDownToApply?: { pct: number; turns: number }; // 금제 — 적 스킬 발동률 −%p(N턴)
  enemyDotVulnToApply?: { pct: number; turns: number }; // 침식 — 적 지속/저주 피해 +%(N턴)
  manaRestored: number; // 명상 등 — 이번 시전이 회복한 마나(nominal). 0 = 마나회복 효과 없음. 로그용.
  berserkerTransition: V2BerserkerCastTransition;
  /** 명중 확정 뒤 전투 엔진이 모두 소비할 충격 수. */
  fortressImpactToConsume: number;
  /** 정상 생성 스킬 시전이 요청한 장착 재료별 법칙 각인 증가량. */
  lawInscriptionGain: LawInscriptionState;
  /** 정상 해방 시전이 전량 소비할 시전 직전 법칙 각인 스냅샷. */
  lawInscriptionsToConsume?: LawInscriptionState;
  /** 네 종류를 모두 소비해 완성 각인이 발동했는지. */
  lawInscriptionComplete: boolean;
  /** 철벽 태세 시전 시 전투 엔진이 갱신할 전용 반사 상태. */
  ironWallReflectToApply?: NonNullable<V2SkillDefinition["ironWallReflect"]>;
  skillSecretRuntime?: SkillSecretRuntime;
  /** 만법불침 시전 성공 시 삼중 결계를 최대 횟수로 갱신한다. */
  refreshTripleWards?: boolean;
  /** 시전 성공으로 확정된 중량 변화. 대상 회피와 무관하게 적용한다. */
  mutationTransition: MutationCastTransition;
};

/** 직접 피해뿐 아니라 DoT·약화·제어처럼 상대에게 적중해야 하는 효과가 있는지 판정한다. */
export function v2SkillHasTargetEffects(result: V2SkillCastResult): boolean {
  return (
    result.enemyDamage > 0 ||
    result.frostChillGain > 0 ||
    result.enemyDebuffsToApply.length > 0 ||
    result.dotsToApplyToTarget.length > 0 ||
    result.enemyVulnToApply != null ||
    result.enemyMagicVulnToApply != null ||
    result.enemyEvasionDownToApply != null ||
    result.enemyAccuracyDownToApply != null ||
    result.enemyDelayToApply != null ||
    result.bleedChangeToApply != null ||
    result.healFromActualDamagePct > 0 ||
    result.enemyHealReduceToApply != null ||
    result.enemyDamageDownToApply != null ||
    result.enemySkillProcDownToApply != null ||
    result.enemyDotVulnToApply != null
  );
}

/** 스킬이 빗나갔을 때 상대 대상 효과와 피해 연동 회복을 제거한다. 독립 자가 회복·강화는 유지한다. */
export function removeMissedV2SkillTargetEffects(
  result: V2SkillCastResult,
): V2SkillCastResult {
  return {
    ...result,
    enemyDamage: 0,
    magicEnemyDamage: 0,
    frostChillGain: 0,
    hitDamages: [],
    hitManaShieldEligible: [],
    selfHeal: result.selfHealOnMiss,
    healFromActualDamagePct: 0,
    bleedChangeToApply: undefined,
    // hpCostDamage 의 HP는 적중한 피해로 전환되는 자원이다. 빗나감·확정 회피로
    // 대상 효과가 사라지면 교환할 피해도 없으므로 HP 소모 역시 취소한다.
    selfHpCost: 0,
    fortressImpactToConsume: 0,
    berserkerTransition: {
      ...result.berserkerTransition,
      grantFinisher: false,
    },
    enemyDebuffsToApply: [],
    dotsToApplyToTarget: [],
    enemyVulnToApply: undefined,
    enemyMagicVulnToApply: undefined,
    enemyEvasionDownToApply: undefined,
    enemyAccuracyDownToApply: undefined,
    enemyDelayToApply: undefined,
    enemyHealReduceToApply: undefined,
    enemyDamageDownToApply: undefined,
    enemySkillProcDownToApply: undefined,
    enemyDotVulnToApply: undefined,
  };
}

// PR-4b — attacker/target ctx 로 묶음. PR-4a 의 단순 mp/cd 입력에서 확장.
export type V2SkillCastInput = {
  diagnosticActor?: "player" | "enemy" | "p1" | "p2";
  skills: V2SkillsState;
  cooldowns: V2SkillCooldowns;
  /** 발동 확률 롤 (0~100). 엔진이 Math.random()*100 로 채움. procChance<100 스킬만 사용 —
   *  미지정이면 항상 발동(구 호출·테스트 호환). */
  procRoll?: number;
  /**
   * 패턴의 첫 후보가 실패한 뒤 서로 다른 다음 스킬을 판정할 때 사용할 새 롤.
   * 미지정이면 구 호출 호환을 위해 procRoll을 공유한다. 같은 스킬의 중복 블록은 이 함수를
   * 다시 호출하지 않고 한 행동에서 최초 판정값을 공유한다.
   */
  nextProcRoll?: () => number;
  /** 출혈 지속 연장 전용 독립 롤(0~100). 한 시전에서 정확히 한 번 공급한다. */
  bleedHuntRoll?: number;
  /** 발동 확률 보너스 %p (워메이지 주문연사 등 — 스킬 procChance 에 합산, 100 클램프). 미지정=0. */
  procChanceBonus?: number;
  /** 전투 패턴(갬빗) — 주어지면 슬롯순서+procChance 대신 우선순위 평가로 스킬 선택(조건 충족=확정
   *  발동). 미지정이면 옛 경로(pickAutoCastV2Skill + procRoll). 엔진이 플레이어 cast 에만
   *  주입(몹 cast 는 미주입 = 옛 경로). 플래그 V2_COMBAT_PATTERN_ENABLED 가 엔진단 게이트. */
  combatPattern?: V2CombatPattern;
  /** 패턴 경로에서도 procChance 굴림(부활) — true 면 패턴이 고른 스킬도 procChance 게이트를 통과해야
   *  발동(확정 발동 → 확률 발동). 미지정/false 면 패턴 경로는 procChance 은퇴(조건 충족=확정, 현행
   *  byte-identical). 옛 경로(viaPattern=false)는 이 값과 무관하게 항상 procChance 롤. 엔진이
   *  V2_SKILL_PROC_IN_PATTERN 플래그로 주입. */
  applyProcInPattern?: boolean;
  /** 현재 턴(1-based) — combatPattern 의 turn 조건용. 미지정=1. */
  turn?: number;
  /** 정렬된 A/B 순서쌍별 마지막 실제 발동 스킬. */
  alternateLastSkillByPair?: Readonly<Record<string, string>>;
  /** 전투 환경별 스킬 수치 분기. 미지정은 PvE로 취급한다. */
  combatMode?: "pve" | "pvp";
  /** 현재 시전의 모든 직접 damage 효과에 더할 방어 무시 추가타 비율(%p). */
  directDamagePiercePctAdd?: number;
  /** 현재 시전의 모든 직접 damage 효과가 사용할 방어 무시 추가타 비율. 지정 시 카탈로그 값을 대체한다. */
  directDamagePiercePctOverride?: number;
  /** 직접 피해 마법의 MP 비용 감소율. 선택 가능 판정과 실제 차감에 함께 적용한다. */
  magicMpCostReductionPct?: number;
  /** MP가 부족해도 현재 MP를 전부 소비하고 시전할 수 있는 스킬 ID. */
  mpOverdraftSkillIds?: readonly V2SkillId[];
  /** 현재 시전하면 완전식을 완성하는 스킬. 최적화의 MP 부족 허용과 별개다. */
  formulaCompletionSkillIds?: readonly V2SkillId[];
  /** 광전사–패황 계보의 전투 중 준비/사용 횟수. 미지정이면 기존 호출과 동일하게 동작한다. */
  berserker?: V2BerserkerCastContext;
  attacker: {
    mp: number;
    atk: number;
    /** 대상 스킬을 장착한 룬. 정의를 바꾸는 종류는 skillSecretDefinition이 적용한다. */
    skillSecrets?: readonly SkillSecretCombatEffect[];
    skillSecretRuntime?: SkillSecretRuntime;
    // 한 턴 평타 횟수(>=1). 패턴 경로 "평타 기준 보너스" 모델의 평타 바닥 = 단타 평타 × 이 값.
    // 미지정=1(구 호출·테스트 호환). 패턴 경로(viaPattern)에서만 쓰인다.
    attackCount?: number;
    // 마법 공격력(INT 환산). 미지정이면 v2DamageAmount 가 atk 로 폴백 — 적·구 호출 무영향.
    // scaling="magic" 데미지 스킬만 이 값을 쓴다.
    magicAtk?: number;
    // 일검필살 — 단일 일반 물리 damage 효과만 가진 공격 스킬 피해 +%.
    singleHitPhysicalSkillDamagePct?: number;
    // PR-2 v2 — 물리·마법 스킬 최소 데미지(하한)와 회복량 배수. 미지정 안전(폴백).
    minDamage?: number;
    magicMinDamage?: number;
    healMult?: number;
    maxHp: number;
    // PR2-B 스킬 메커닉 — def/vit 비례 딜(방패가격·나한권), 현재HP(사혈격·기공순환),
    //   maxMp(마나보호막·명상), 차수(전문화 스킬 baseFlatByTier flat 성장). 미지정=안전 폴백.
    def?: number;
    fortressImpact?: number;
    pain?: PainState;
    holyPower?: HolyPowerState;
    windCurrent?: number;
    ironWallReflectCharges?: number;
    fortressImpactDamagePctPerStack?: number;
    fortressDefSkillStatCoefPct?: number;
    lawInscription?: boolean;
    lawInscriptions?: Partial<LawInscriptionState>;
    mutationWeight?: number;
    mutantLine?: MutantLineState;
    /** 패턴 평가 시점의 시전자 결계 잔여 횟수. 미전개·미지정은 0회. */
    tripleWard?: Readonly<TripleWardState>;
    bloodlineBurstReady?: boolean;
    /** 수정 집속 누적(0~2). 2면 다음 MP 소모 직접 피해 스킬이 강화된다. */
    crystalFocus?: number;
    /** 미개척지 우두머리 고유 장비의 내 쪽 자원(궤도·추적·응고·독혈·조준·영겁). 패턴 평가 전용. */
    bossUniqueResources?: Readonly<Partial<Record<BossUniquePatternResource, number>>>;
    bleedPhysicalSkillDamagePctPerStack?: number;
    str?: number;
    int?: number;
    vit?: number;
    dex?: number;
    luk?: number;
    spi?: number;
    allStatTotal?: number;
    currentHp?: number;
    maxMp?: number;
    classTier?: number;
    /** 직접 스킬의 새 보호막 생성량 증가. 장비 보호막·기존 잔량과 무관하다. */
    skillShieldPowerPct?: number;
    // 능력치 밖의 활성 상태 효과 — 패턴 조건 self_buff_pct 평가용. 엔진이 turns/잔여 횟수로 채운다.
    // 미지정=전부 비활성(구 호출 안전).
    selfShield?: number;
    selfShieldActive?: boolean;
    // 장비·AP 발동처럼 V2 selfBuffs 맵 밖에서 관리되는 능력치 버프 활성 여부.
    // 군림/질주/적랑의 playerSpdTurnsLeft 등을 "내 속도 버프" 패턴 조건에 합친다.
    selfStatBuffActive?: Partial<Record<StatKey, boolean>>;
    selfBuffPctActive?: Partial<Record<V2PatternSelfStatus, boolean>>;
    selfBuffs: V2BuffMap;
    selfDebuffs: V2BuffMap;
    // 기존 원소술사 스킬의 연출 분기용. 전투 상성에는 사용하지 않는다.
    characterElement?: V2Element;
  };
  target: {
    def: number;
    /** PvP 상대의 고정 최대 MP. 정보가 없으면 조건을 만족하지 않는다. */
    maxMp?: number;
    /** PvP 상대의 장착 무기 종류. */
    weaponType?: import("@/adventure/data/v2/v2Equipment").V2WeaponType;
    // PR-2 v2 — 마법 방어력 (마법 데미지 경감, 미지정=물리 def 폴백).
    magicDef?: number;
    // 결계술 등 — 마법 스킬 피해에만 곱연산으로 적용되는 받피감. 평타 감소는 enemyPhase 쪽에서 처리.
    magicSkillDamageReductionPct?: number;
    // PR2-B — execute(처단 처형 임계)·스택 payoff(참절/중독폭발/비전작렬). 미지정=폴백.
    currentHp?: number;
    maxHp?: number;
    executeHpThresholdFloorPct?: number;
    bleedStacks?: number;
    bleedTurns?: number;
    poisonStacks?: number;
    poisonTurns?: number;
    magicVulnStacks?: number;
    frostChillStacks?: number;
    // 전투 패턴의 봉쇄 계열 상태 판정 및 순수 디버프 중복 시전 방지.
    enemyVulnerabilityActive?: boolean;
    enemyDamageDownActive?: boolean;
    enemySkillProcDownActive?: boolean;
    enemyHealReductionActive?: boolean;
    enemyDotVulnerabilityActive?: boolean;
    // PR-5a: target buff/debuff 둘 다 필요 — target.vit buff 가 def 증폭, vit debuff 가 def 감소.
    selfBuffs: V2BuffMap;
    selfDebuffs: V2BuffMap;
  };
};

const EMPTY_CAST_RESULT_BASE = {
  mpSpent: 0,
  enemyDamage: 0,
  magicEnemyDamage: 0,
  frostChillGain: 0,
  hitDamages: [] as number[],
  hitManaShieldEligible: [] as boolean[],
  selfHeal: 0,
  selfHealOnMiss: 0,
  skillAccuracyBonusPct: 0,
  healFromActualDamagePct: 0,
  selfBuffsToApply: [] as V2SkillBuffApply[],
  enemyDebuffsToApply: [] as V2SkillBuffApply[],
  dotsToApplyToTarget: [] as V2SkillDotApply[],
  selfHpCost: 0,
  fortressImpactToConsume: 0,
  lawInscriptionGain: emptyLawInscriptionState(),
  lawInscriptionComplete: false,
  selfBuffPctToApply: [] as V2SkillPctBuffApply[],
  guaranteedEvadesToAdd: 0,
  manaRestored: 0,
  berserkerTransition: EMPTY_BERSERKER_CAST_TRANSITION,
  mutationTransition: mutationCastTransition(0, {}),
};

// 전투 패턴 조건 평가용 ctx — cast 입력(공격자/대상 상태)에서 합성. 자버프 활성 스탯 = selfBuffs 키.
function buildPatternCtx(input: V2SkillCastInput): V2PatternCtx {
  const a = input.attacker;
  const t = input.target;
  const maxHp = Math.max(1, a.maxHp);
  const maxMp = Math.max(1, a.maxMp ?? 1);
  const enemyMaxHp = Math.max(1, t.maxHp ?? 1);
  const selfBuffStats = new Set(
    (Object.entries(a.selfBuffs) as [StatKey, V2BuffEntry | undefined][])
      .filter(([, e]) => e != null && e.turns > 0)
      .map(([k]) => k),
  );
  for (const [stat, active] of Object.entries(a.selfStatBuffActive ?? {}) as [
    StatKey,
    boolean | undefined,
  ][]) {
    if (active) selfBuffStats.add(stat);
  }
  return {
    selfHpPct: ((a.currentHp ?? a.maxHp) / maxHp) * 100,
    selfMpPct: (a.mp / maxMp) * 100,
    selfShield: Math.max(
      0,
      Math.floor(a.selfShield ?? (a.selfShieldActive ? 1 : 0)),
    ),
    selfShieldActive: a.selfShieldActive ?? false,
    // 활성 자버프 스탯만(turns>0). 엔진은 tick 으로 만료 키를 제거하지만, 비-엔진 호출의 stale
    //   0턴 키가 false-positive(버프 활성) 내지 않게 방어적 필터.
    selfBuffStats,
    // 활성 상태 효과 — 엔진이 넘긴 turns>0 또는 잔여 횟수 플래그. self_buff_pct 조건 평가용.
    selfBuffPctTargets: new Set(
      (
        [
          "evasion",
          "crit",
          "damageReduction",
          "reflectDamage",
          "regen",
          "guaranteedEvade",
          "duelistDeclaration",
          "berserkerFinisher",
          "berserkerDeathOvercome",
        ] as const
      ).filter((tg) =>
        tg === "berserkerFinisher"
          ? (input.berserker?.finisherReady ?? false)
          : tg === "berserkerDeathOvercome"
            ? (input.berserker?.deathDamageReady ?? false)
            : a.selfBuffPctActive?.[tg],
      ),
    ),
    selfResources: {
      ...painResources(a.pain),
      holyPower: normalizeHolyPower(a.holyPower).power,
      windCurrent: normalizeWindCurrent(a.windCurrent),
      sanctuary: normalizeHolyPower(a.holyPower).sanctuaryTurns,
      impact: Math.max(0, Math.floor(a.fortressImpact ?? 0)),
      ironWallReflect: Math.max(
        0,
        Math.floor(a.ironWallReflectCharges ?? 0),
      ),
      inscription: lawInscriptionTotal(a.lawInscriptions),
      weight: clampMutationResource(a.mutationWeight ?? 0),
      ...mutantLineResources(a.mutantLine),
      physicalWard: a.tripleWard?.physical ?? 0,
      magicWard: a.tripleWard?.magic ?? 0,
      purificationWard: a.tripleWard?.purification ?? 0,
      bloodlineBurstReady: a.bloodlineBurstReady ? 1 : 0,
      crystalFocus: a.crystalFocus ?? 0,
      ...a.bossUniqueResources,
    },
    enemyHpPct: ((t.currentHp ?? enemyMaxHp) / enemyMaxHp) * 100,
    enemyMaxMp: t.maxMp,
    enemyWeaponType: t.weaponType,
    enemyBleed: t.bleedStacks ?? 0,
    enemyBleedTurns: Math.max(0, Math.floor(t.bleedTurns ?? 0)),
    enemyPoison: t.poisonStacks ?? 0,
    enemyPoisonTurns: Math.max(0, Math.floor(t.poisonTurns ?? 0)),
    enemyVuln: t.magicVulnStacks ?? 0,
    enemyFrostChill: t.frostChillStacks ?? 0,
    enemyVulnerabilityActive: t.enemyVulnerabilityActive ?? false,
    enemyDamageDownActive: t.enemyDamageDownActive ?? false,
    enemySkillProcDownActive: t.enemySkillProcDownActive ?? false,
    enemyHealReductionActive: t.enemyHealReductionActive ?? false,
    enemyDotVulnerabilityActive: t.enemyDotVulnerabilityActive ?? false,
    enemyStatDebuffs: new Set(
      (Object.entries(t.selfDebuffs) as [StatKey, V2BuffEntry | undefined][])
        .filter(([, entry]) => entry != null && entry.turns > 0)
        .map(([stat]) => stat),
    ),
    alternateLastSkillByPair: input.alternateLastSkillByPair,
    formulaCompletionSkillIds: new Set(input.formulaCompletionSkillIds ?? []),
    turn: input.turn ?? 1,
  };
}

export function resolveV2SkillCast(input: V2SkillCastInput): V2SkillCastResult {
  const gate = skillGateRecorder(input.diagnosticActor);
  // 1) cd tick.
  const ticked = tickV2SkillCooldowns(input.cooldowns);
  const resonance = resolveElementalResonanceCombat({
    learned: input.skills.learned,
    equipped: input.skills.equipped,
    skillSecrets: input.attacker.skillSecrets,
  });
  const activeCombatSkillIds = resonance.activeCombatSkillIds;
  // 2) 발동 후보 선택 — 전투 패턴(갬빗)이 주어지면 우선순위 평가, 아니면 옛 슬롯순서+proc.
  const viaPattern = input.combatPattern != null;
  const effectivePattern = viaPattern
    ? effectiveCombatPatternFromEquipped(
        activeCombatSkillIds,
        input.combatPattern,
      )
    : undefined;
  // 패턴 경로도 "장착 스킬만 발동"(옛 pickAutoCastV2Skill 의 equipped 풀 의미 유지) — 커스텀 패턴이
  //   미장착/미학습 스킬 id 를 참조해도 발동 안 함. + 효과 있음·쿨다운·MP 게이트.
  const equippedSet = new Set<string>(input.skills.equipped);
  const activeCombatSet = new Set<string>(activeCombatSkillIds);
  const learnedSet = new Set<V2SkillId>(input.skills.learned);
  const overdraftSkillIds = new Set(input.mpOverdraftSkillIds ?? []);
  const lineageMpReductions = lineageSpellMpReductions(equippedSet, learnedSet);
  const castMpCost = (def: V2SkillDefinition): number => {
    const base = v2SkillMpCost(def);
    if (!v2SkillHasDirectMagicDamage(def)) return base;
    const reduction = Math.min(
      100,
      Math.max(0, input.magicMpCostReductionPct ?? 0) + lineageSpellMpReductionFor(def, lineageMpReductions),
    );
    if (base <= 0 || reduction <= 0) return base;
    return Math.max(1, base - Math.floor((base * reduction) / 100));
  };
  const isUsable = (sid: string) => {
    if (!activeCombatSet.has(sid)) { gate(sid, "inactive"); return false; }
    const d = V2_SKILLS[sid as V2SkillId];
    const hasUsefulEffect =
      (d?.provokeImmediateBasicAttacks ?? 0) > 0 ||
      d?.duelistDeclaration != null ||
      d?.ironWallReflect != null ||
      d?.holyPower != null ||
      d?.painRitual != null ||
      d?.consumesLawInscriptions === true ||
      (d?.mutationWeightGain ?? 0) > 0 ||
      d?.effects.some((effect) => {
        if (effect.kind === "enemyDamageDown") {
          return !(input.target.enemyDamageDownActive ?? false);
        }
        if (effect.kind === "enemyVuln") {
          return !(input.target.enemyVulnerabilityActive ?? false);
        }
        if (effect.kind === "enemySkillProcDown") {
          return !(input.target.enemySkillProcDownActive ?? false);
        }
        return true;
      });
    if (d?.painRitual === "sanctuary" && (!equippedSet.has(PAIN_CORE) || !input.attacker.pain || !castPainRitual(input.attacker.pain, "sanctuary", false, false).allowed)) return false;
    const isAnnihilation = sid === "v2c_hegemon_annihilation";
    if (
      isAnnihilation &&
      input.berserker != null &&
      input.berserker.annihilationUsesRemaining <= 0
    ) {
      gate(sid, "resource");
      return false;
    }
    if (
      d?.consumesLawInscriptions &&
      !canReleaseLawInscriptions(input.attacker.lawInscriptions)
    ) {
      gate(sid, "resource");
      return false;
    }
    if (!d || !hasUsefulEffect) { gate(sid, "effect"); return false; }
    if (!(isAnnihilation && input.berserker != null) && (ticked[sid as V2SkillId] ?? 0) !== 0) { gate(sid, "cooldown"); return false; }
    if (!(input.attacker.mp >= castMpCost(d) || overdraftSkillIds.has(sid as V2SkillId))) { gate(sid, "mp"); return false; }
    return true;
  };
  const resolveRole = (role: V2CombatRole): string | null => {
    for (const sid of activeCombatSkillIds) {
      const d = V2_SKILLS[sid as V2SkillId];
      if (!d) continue;
      if (role === "main_attack" && d.category !== "attack") continue;
      if (role !== "main_attack" && d.category !== role) continue;
      // 역할은 UI·도움말에 표시되는 장착 순서상 첫 스킬에 고정한다. 현재 사용 불가하면
      // evaluateCombatPatternCandidates 가 이 블록을 건너뛰어 다음 우선순위를 평가한다.
      return sid;
    }
    return null;
  };
  const candidates = viaPattern
    ? evaluateCombatPatternCandidates(
        effectivePattern!,
        buildPatternCtx(input),
        isUsable,
        resolveRole,
        (block) => {
          if (block.action.kind === "skill") gate(block.action.skillId, "condition");
          else if (block.action.kind === "role") gate(`role:${block.action.role}`, "condition");
          else if (block.action.kind === "alternate") gate(`alternate:${block.action.firstSkillId}/${block.action.secondSkillId}`, "condition");
        },
      )
    : (activeCombatSkillIds.find((skillId) => isUsable(skillId))
        ? [{
            kind: "skill" as const,
            skillId: activeCombatSkillIds.find((skillId) => isUsable(skillId))!,
          }]
        : []);
  let id: V2SkillId | null = null;
  let selectedPatternUsesProcGate = false;
  let selectedAlternatePairKey: string | undefined;
  const procRollBySkill = new Map<V2SkillId, number | undefined>();
  const procRollForSkill = (skillId: V2SkillId): number | undefined => {
    if (procRollBySkill.has(skillId)) return procRollBySkill.get(skillId);
    const roll =
      procRollBySkill.size === 0 || input.nextProcRoll == null
        ? input.procRoll
        : input.nextProcRoll();
    procRollBySkill.set(skillId, roll);
    return roll;
  };
  for (const candidate of candidates) {
    if (candidate.kind === "basic_attack") break;
    const candidateId = candidate.skillId as V2SkillId;
    const candidateDef = V2_SKILLS[candidateId];
    if (!candidateDef) continue;
    // 비패턴 경로도 광전사 전투별 사용 횟수처럼 카탈로그 밖의 강제 게이트를 우회할 수 없다.
    if (!isUsable(candidateId)) continue;
    // 발동 확률 — 옛 경로(viaPattern=false)는 항상 procChance 롤. 패턴 경로는 기본적으로 procChance
    // 은퇴(조건 충족 = 확정 발동)지만, applyProcInPattern(V2_SKILL_PROC_IN_PATTERN) 가 켜지면 패턴이
    // 고른 스킬도 procChance 게이트를 통과해야 발동(확정 발동 → 확률 발동, 부활).
    // 패턴 후보가 procChance 에 실패하면 다음 우선순위 후보를 시도한다. 모든 후보가 실패해야 평타 폴백.
    // 비패턴 경로는 후보가 하나라 기존처럼 실패 시 평타 폴백한다. MP·쿨다운은 소모하지 않는다.
    const rollProc = !viaPattern || (input.applyProcInPattern ?? false);
    let candidatePatternUsesProcGate = false;
    if (rollProc) {
      const ritualFocusBonus = skillRitualFocusBonusFor(
        input.skills.enhancements,
        candidateId,
      );
      const lowHpMadnessProcBonus =
        (input.berserker?.madnessRank ?? 0) >= 1 &&
        candidateDef.category === "attack" &&
        (input.attacker.currentHp ?? input.attacker.maxHp) /
          Math.max(1, input.attacker.maxHp) <=
          0.5
          ? 10
          : 0;
      const forceDeathReadyProc =
        (input.berserker?.deathDamageReady ?? false) &&
        candidateDef.category === "attack";
      const naturalProcChance = Math.max(
        0,
        Math.min(
          100,
          (candidateDef.procChance ?? 100) +
            (input.procChanceBonus ?? 0) +
            lowHpMadnessProcBonus +
            ritualFocusBonus,
        ),
      );
      const procChance = forceDeathReadyProc ? 100 : naturalProcChance;
      // 위력 감쇠 여부는 스킬의 평소 발동 확률로 정한다. 사망 준비의 확정 발동은 전투당 한 번뿐이라
      // "매 턴 확정 발동" 전제의 감쇠 대상이 아니다(건의 #888: 강화 공격 피해가 절반으로 줄던 문제).
      candidatePatternUsesProcGate = viaPattern && naturalProcChance < 100;
      const candidateProcRoll = procRollForSkill(candidateId);
      if (
        procChance < 100 &&
        candidateProcRoll !== undefined &&
        candidateProcRoll >= procChance
      ) {
        gate(candidateId, "proc");
        continue;
      }
    }
    id = candidateId;
    gate(candidateId, "selected");
    selectedPatternUsesProcGate = candidatePatternUsesProcGate;
    selectedAlternatePairKey = candidate.alternatePairKey;
    break;
  }
  if (!id) {
    return {
      ...EMPTY_CAST_RESULT_BASE,
      mutationTransition: mutationCastTransition(
        input.attacker.mutationWeight ?? 0,
        {},
      ),
      nextMp: input.attacker.mp,
      nextCooldowns: ticked,
      castSkillId: null,
      castSkillName: null,
    };
  }
  const def = skillSecretDefinition(V2_SKILLS[id], input.attacker.skillSecrets, input.attacker.skillSecretRuntime, equippedSet);
  const painEnabled = equippedSet.has(PAIN_CORE) && input.attacker.pain != null;
  const painCast = def.painRitual ? castPainRitual(
    painEnabled ? input.attacker.pain! : createPain(input.attacker.maxHp),
    def.painRitual, painEnabled && equippedSet.has(PAIN_CYCLE), painEnabled && equippedSet.has(PAIN_OFFICIANT),
  ) : undefined;
  const painDamageMult = painCast?.damageMult ?? 1;
  const lawRelease = def.consumesLawInscriptions
    ? lawInscriptionRelease(input.attacker.lawInscriptions)
    : null;
  const isBerserkerFinisher =
    id === "v2c_overlord_ruin" || id === "v2c_hegemon_annihilation";
  const bloodPrepared =
    (input.berserker?.finisherReady ?? false) && isBerserkerFinisher;
  const deathPrepared =
    (input.berserker?.deathDamageReady ?? false) && def.category === "attack";
  const berserkerTransition: V2BerserkerCastTransition = {
    grantFinisher: id === "v2c_warlord_bloodbath",
    consumeFinisher: bloodPrepared,
    consumeDeathDamage: deathPrepared,
    consumeAnnihilationUse: id === "v2c_hegemon_annihilation",
    forceSkillCrit: bloodPrepared,
    bonusSkillCritDamagePct:
      bloodPrepared && (input.berserker?.madnessRank ?? 0) >= 2 ? 30 : 0,
  };
  const ritualPowerMult =
    1 + skillRitualPowerBonusFor(input.skills.enhancements, id) / 100;
  const applyRitualPower = (amount: number): number =>
    ritualPowerMult === 1 ? amount : Math.floor(amount * ritualPowerMult);
  const charEl = input.attacker.characterElement ?? "neutral";
  const skillElementMult = 1;
  // 3) effect 별 결과 누산.
  let enemyDamage = 0;
  let magicEnemyDamage = 0;
  // 개별 damage 효과(다단 스킬 = 타당 1개)를 따로 모아 둔다 — 엔진이 로그를 타마다 쪼갬.
  const hitDamages: number[] = [];
  const hitManaShieldEligible: boolean[] = [];
  const dealDamage = (
    x: number,
    scaling:
      | "physical"
      | "magic"
      | "def"
      | "vit"
      | "dex"
      | "luk"
      | "spi"
      | "all"
      | "maxHp"
      | undefined,
    manaShieldEligible = true,
  ): void => {
    enemyDamage += x;
    if (scaling === "magic" || scaling === "spi") magicEnemyDamage += x;
    hitDamages.push(x);
    hitManaShieldEligible.push(manaShieldEligible);
  };
  let selfHeal = Math.floor((painCast?.heal ?? 0) * (input.attacker.healMult ?? 1));
  let selfHpCost = 0;
  let manaRestore = 0;
  const selfBuffsToApply: V2SkillBuffApply[] = [];
  const enemyDebuffsToApply: V2SkillBuffApply[] = [];
  const dotsToApplyToTarget: V2SkillDotApply[] = [];
  const selfBuffPctToApply: V2SkillPctBuffApply[] = [];
  let guaranteedEvadesToAdd = 0;
  let shieldToApply: V2SkillCastResult["shieldToApply"];
  let selfRegenToApply: V2SkillCastResult["selfRegenToApply"];
  let enemyVulnToApply: V2SkillCastResult["enemyVulnToApply"];
  let enemyMagicVulnToApply: V2SkillCastResult["enemyMagicVulnToApply"];
  let enemyEvasionDownToApply: V2SkillCastResult["enemyEvasionDownToApply"];
  let enemyAccuracyDownToApply: V2SkillCastResult["enemyAccuracyDownToApply"];
  let selfHasteToApply: V2SkillCastResult["selfHasteToApply"];
  let enemyDelayToApply: V2SkillCastResult["enemyDelayToApply"];
  let enemyHealReduceToApply: V2SkillCastResult["enemyHealReduceToApply"];
  let enemyDamageDownToApply: V2SkillCastResult["enemyDamageDownToApply"];
  let enemySkillProcDownToApply: V2SkillCastResult["enemySkillProcDownToApply"];
  let enemyDotVulnToApply: V2SkillCastResult["enemyDotVulnToApply"];

  // 회복 계열 차수 flat — baseFlatByTier 있으면 시전자 차수(2/3/4 → idx 0/1/2)로 선택한다.
  const tierIdx = Math.min(2, Math.max(0, (input.attacker.classTier ?? 2) - 2));
  const flatOf = (
    baseFlat: number | undefined,
    byTier: readonly [number, number, number] | undefined,
  ): number => (byTier ? byTier[tierIdx] : baseFlat ?? 0);

  const directDamageKinds = PURE_DIRECT_DAMAGE_KINDS;
  // 실제 변형·시너지를 합친 castEffects 가 아래에서 정해진 뒤 갱신한다. damageWith 는 이후에만 호출된다.
  let directDamageEffectCount = 1;

  // 데미지 — 고정 기본 피해는 쓰지 않고 공격력/마법공격력 기반선에 특화 스탯 계수를 합산한다.
  // 다단 스킬은 차수별 공격 기반선과 적 방어력 한 번분을 타격 수로 나눈다. 공격 기반선만
  // 나누고 방어력을 매타 전액 차감하면 동일 총계수의 단일타보다 방어력을 타수만큼 더 부담해,
  // 고방어 구간에서 다단기가 1 피해로 붕괴한다.
  // physical/magic 은 기존 공격 계수 일부를 STR/INT 직접 계수로 옮긴 순수형 산식을 사용한다.
  // def/vit/dex/luk/spi/all/maxHp 는 공격 기반선 + 해당 스탯×statCoef 의 혼합식이다.
  // extraFlat 은 HP 소모·스택 회수처럼 전투 중 생기는 동적 추가 피해에만 사용한다.
  //   targetDefOverride 지정 시 적 방어를 그 값으로 대체(관통 추가타의 "0방어 피해" 계산용).
  const damageWith = (
    statCoef: number,
    scaling: "physical" | "magic" | "def" | "vit" | "dex" | "luk" | "spi" | "all" | "maxHp" | undefined,
    attackCoef: number | undefined,
    legacyBaseFlat: number,
    extraFlat = 0,
    targetDefOverride?: number,
    primaryStatCoefOverride?: number,
  ): number => {
    const scale: "physical" | "magic" =
      scaling === "magic" || scaling === "spi" ? "magic" : "physical";
    const attackPower =
      scale === "magic"
        ? input.attacker.magicAtk ?? input.attacker.atk
        : input.attacker.atk;
    const specialized =
      scaling === "def"
        ? input.attacker.def ?? input.attacker.atk
        : scaling === "vit"
          ? input.attacker.vit ?? input.attacker.atk
          : scaling === "dex"
            ? input.attacker.dex ?? input.attacker.atk
            : scaling === "luk"
              ? input.attacker.luk ?? input.attacker.atk
              : scaling === "spi"
                ? input.attacker.spi ?? input.attacker.magicAtk ?? input.attacker.atk
                : scaling === "all"
                  ? input.attacker.allStatTotal ?? input.attacker.atk
                  : scaling === "maxHp"
                    ? input.attacker.maxHp
                    : null;
    const baseAttackCoef = def.monsterOnly
      ? statCoef
      : v2SkillAttackCoef({
          tier: def.tier,
          statCoef,
          specialized: specialized != null,
          directDamageEffectCount,
          attackCoef,
        });
    const purePrimaryStat =
      scale === "magic" ? input.attacker.int : input.attacker.str;
    const holyCoef = def.holyPower === "judgment" ? holyJudgmentCoefficient(input.attacker.holyPower) : null;
    const pureFormula = holyCoef != null
      ? { attackCoef: holyCoef, primaryStatCoef: holyCoef }
      : !def.monsterOnly && specialized == null && purePrimaryStat != null
        ? v2PureSkillFormulaCoefficients({
            tier: def.tier,
            scaling: scale,
            directDamageEffectCount,
            resolvedAttackCoef: baseAttackCoef,
          })
        : null;
    const resolvedAttackCoef = pureFormula?.attackCoef ?? baseAttackCoef;
    const defenseShareCount = def.monsterOnly ? 1 : directDamageEffectCount;
    const targetPhysicalDef =
      targetDefOverride ?? input.target.def / defenseShareCount;
    const targetMagicDef =
      targetDefOverride ??
      (input.target.magicDef == null
        ? undefined
        : input.target.magicDef / defenseShareCount);
    // 특화 스탯 보너스는 공격력 버프와 별개지만 스킬 속성 배율은 함께 받는다. 고정 baseFlat 은 제거한다.
    const specializedBonus =
      specialized == null
        ? 0
        : Math.floor(
            specialized *
              (def.monsterOnly
                ? statCoef
                : v2SpecializedSkillStatCoef(statCoef, scaling) *
                  (scaling === "def"
                    ? 1 +
                      (input.attacker.fortressDefSkillStatCoefPct ?? 0) /
                        100
                    : 1)) *
              (skillElementMult ?? 1) +
              1e-9,
          );
    const purePrimaryStatBonus = pureFormula
      ? Math.floor(
          (purePrimaryStat ?? 0) *
            (primaryStatCoefOverride ?? pureFormula.primaryStatCoef) *
            (skillElementMult ?? 1) +
            1e-9,
        )
      : 0;
    const raw = v2DamageAmount({
      attackerAtk: attackPower,
      attackerMagicAtk: scale === "magic" ? attackPower : undefined,
      attackerMinDamage: input.attacker.minDamage,
      attackerMagicMinDamage: input.attacker.magicMinDamage,
      scaling: scale,
      targetDef: targetPhysicalDef,
      targetMagicDef,
      statCoef: resolvedAttackCoef * painDamageMult,
      baseFlat:
        (def.monsterOnly ? legacyBaseFlat : 0) +
        specializedBonus * painDamageMult +
        purePrimaryStatBonus * painDamageMult +
        extraFlat + (holyCoef == null ? 0 : Math.floor((input.attacker.spi ?? 0) * holyCoef * (skillElementMult ?? 1) + 1e-9)),
      attackerSelfBuffs: input.attacker.selfBuffs,
      attackerSelfDebuffs: input.attacker.selfDebuffs,
      targetSelfBuffs: input.target.selfBuffs,
      targetSelfDebuffs: input.target.selfDebuffs,
      elementMult: skillElementMult,
    });
    const magicSkillReductionPct =
      scale === "magic" && targetDefOverride === undefined
        ? (input.target.magicSkillDamageReductionPct ?? 0)
        : 0;
    return magicSkillReductionPct > 0
      ? Math.max(1, Math.floor(raw * (1 - magicSkillReductionPct / 100)))
      : raw;
  };
  const healScaleBase = (
    statCoef: number,
    baseFlat: number,
    scaling: "physical" | "magic" | "def" | "vit" | "dex" | "luk" | "spi" | "all" | "maxHp" | undefined,
  ): number => {
    let base = input.attacker.atk;
    if (scaling === "magic") base = input.attacker.magicAtk ?? input.attacker.atk;
    else if (scaling === "def") base = input.attacker.def ?? input.attacker.atk;
    else if (scaling === "vit") base = input.attacker.vit ?? input.attacker.atk;
    else if (scaling === "dex") base = input.attacker.dex ?? input.attacker.atk;
    else if (scaling === "luk") base = input.attacker.luk ?? input.attacker.atk;
    else if (scaling === "spi") base = input.attacker.spi ?? input.attacker.magicAtk ?? input.attacker.atk;
    else if (scaling === "all") base = input.attacker.allStatTotal ?? input.attacker.atk;
    else if (scaling === "maxHp") base = input.attacker.maxHp;
    return Math.floor(
      (base * v2SkillHealStatCoef(statCoef) + baseFlat) *
        (input.attacker.healMult ?? 1),
    );
  };

  // 조합형 주문식 — 보유 스킬로 변형을 해금하고 장착 스킬로 실제 발현한다. 데이터 선언 순서상
  // 가장 구체적인 조합이 먼저 오며, 첫 일치 변형만 선택해 조합 효과가 중복 누적되지 않게 한다.
  const castVariant = selectV2CastVariant(
    def,
    learnedSet,
    new Set(input.skills.equipped),
  );

  // 속성 분기(원소술사) — def.elementEffects 가 있으면 시전자 캐릭 속성의 효과 배열을 쓴다(매칭
  //   없으면 effects 폴백=무속성). 기존 스킬은 elementEffects 미정의 → def.effects 그대로(byte-identical).
  let baseCastEffects = lawRelease
    ? rebalanceDynamicV2SkillEffects(id, lawRelease.effects)
    : castVariant?.effects ?? def.elementEffects?.[charEl] ?? def.effects;
  for (const synergy of def.elementEffectSynergies ?? []) {
    if (!equippedSet.has(synergy.requiredSkillId)) continue;
    baseCastEffects =
      synergy.elementEffects[charEl] ?? baseCastEffects;
  }
  // 장착 시너지(문장술사) — 지정된 선행 패시브가 로드아웃에 함께 있으면 시전 효과를 뒤에 덧붙인다.
  //   learned 전체가 아니라 equipped 기준이다. 기존 패시브 시스템과 같은 "장착해야 효과" 규칙을 따른다.
  const equippedSynergyActive = (s: NonNullable<typeof def.equippedSynergies>[number]) =>
    (s.requiredSkillId == null || equippedSet.has(s.requiredSkillId)) &&
    (s.requiredSkillIds ?? []).every((sid) => equippedSet.has(sid));
  const synergyEffects =
    def.equippedSynergies?.flatMap((s) =>
      equippedSynergyActive(s) ? s.effects : [],
    ) ?? [];
  const castEffects =
    synergyEffects.length > 0
      ? [...baseCastEffects, ...synergyEffects]
      : baseCastEffects;
  const pureDirectPhysical = isPureDirectPhysicalSkill(
    def.category,
    castEffects,
  );
  const mutationWeight = clampMutationResource(input.attacker.mutationWeight ?? 0);
  const weightCycle = resolveWeightCycleCast({ preCastWeight: mutationWeight, active: def, equippedPassives: equippedWeightCyclePassives(input.skills.equipped) });
  const mutantLine = resolveMutantLineCast({ state: input.attacker.mutantLine, active: def.mutantLine, profile: equippedMutantLineProfile(input.skills.equipped) });
  const bleedSnapshot = {
    stacks: Math.max(0, Math.floor(input.target.bleedStacks ?? 0)),
    turns: Math.max(0, Math.floor(input.target.bleedTurns ?? 0)),
  };
  const equippedPassiveMechanics = input.skills.equipped.flatMap((skillId) => {
    const hunt = equippedBleedHunt(skillId, input.attacker.skillSecrets);
    return hunt ? [hunt] : [];
  });
  const activeBleedHuntMechanics = [
    ...(def.bleedHunt ? [def.bleedHunt] : []),
    ...equippedPassiveMechanics,
  ].filter((mechanic) => mechanic.minStacks <= bleedSnapshot.stacks);
  const sumBleedHunt = (
    key:
      | "skillAccuracyPct"
      | "hitEnemyDelayPct"
      | "skillPenetrationPct"
      | "skillActualDamageHealPct"
      | "castHastePct"
      | "directPhysicalAccuracyPct"
      | "directPhysicalHastePct"
      | "directPhysicalPenetrationPct"
      | "directPhysicalDamagePct",
  ): number =>
    activeBleedHuntMechanics.reduce(
      (sum, mechanic) => sum + Math.max(0, mechanic[key] ?? 0),
      0,
    );
  const skillAccuracyBonusPct =
    sumBleedHunt("skillAccuracyPct") +
    (pureDirectPhysical ? sumBleedHunt("directPhysicalAccuracyPct") : 0);
  const bleedHuntPiercePct =
    sumBleedHunt("skillPenetrationPct") +
    (pureDirectPhysical ? sumBleedHunt("directPhysicalPenetrationPct") : 0) + weightCycle.piercePct + mutantLine.piercePct + vulnerableTargetPiercePct(def, input.target.enemyVulnerabilityActive);
  const bleedHuntDamagePct = pureDirectPhysical
    ? sumBleedHunt("directPhysicalDamagePct") + weightCycle.directPhysicalDamagePct + mutantLine.physicalSkillPct
    : 0;
  const bleedHuntHastePct =
    sumBleedHunt("castHastePct") +
    (pureDirectPhysical ? sumBleedHunt("directPhysicalHastePct") : 0) + weightCycle.selfHastePct + mutantLine.hastePct;
  const bleedHuntDelayPct = sumBleedHunt("hitEnemyDelayPct") + weightCycle.enemyDelayPct;
  let healFromActualDamagePct = sumBleedHunt("skillActualDamageHealPct") + weightCycle.actualDamageHealPct;
  const refreshMechanics = activeBleedHuntMechanics.filter(
    (mechanic) =>
      (mechanic.hitBleedStacks ?? 0) > 0 ||
      mechanic.hitBleedSetTurns != null,
  );
  const refreshIntent: BleedChangeIntent | undefined =
    refreshMechanics.length > 0
      ? {
          stacksToAdd: refreshMechanics.reduce(
            (sum, mechanic) => sum + Math.max(0, mechanic.hitBleedStacks ?? 0),
            0,
          ),
          setTurns: Math.max(
            ...refreshMechanics.map((mechanic) =>
              Math.max(0, mechanic.hitBleedSetTurns ?? 0),
            ),
          ),
          reason: "refresh",
        }
      : undefined;
  const extension = pureDirectPhysical
    ? activeBleedHuntMechanics.find(
        (mechanic) => mechanic.directPhysicalHitBleedExtend,
      )?.directPhysicalHitBleedExtend
    : undefined;
  const extensionIntent: BleedChangeIntent | undefined =
    extension &&
    bleedSnapshot.turns < extension.maxTurns &&
    input.bleedHuntRoll != null &&
    input.bleedHuntRoll < extension.chancePct
      ? {
          stacksToAdd: 0,
          extendTurns: extension.turns,
          maxTurns: extension.maxTurns,
          reason: "extend",
        }
      : undefined;
  const bleedChangeToApply = refreshIntent ?? extensionIntent;
  if (bleedHuntHastePct > 0) {
    selfHasteToApply = {
      pct: (selfHasteToApply?.pct ?? 0) + bleedHuntHastePct,
    };
  }
  if (bleedHuntDelayPct > 0) {
    enemyDelayToApply = {
      pct: (enemyDelayToApply?.pct ?? 0) + bleedHuntDelayPct,
    };
  }
  const directDamagePiercePct = (effectPiercePct = 0): number =>
    Math.max(
      0,
      input.directDamagePiercePctOverride ??
        effectPiercePct +
          (input.directDamagePiercePctAdd ?? 0) +
          bleedHuntPiercePct,
    );
  const addPierceDamage = (
    defendedDamage: number,
    zeroDefenseDamage: number,
    piercePct: number,
  ): number =>
    defendedDamage +
    (piercePct > 0
      ? Math.round((zeroDefenseDamage * piercePct) / 100)
      : 0);
  directDamageEffectCount = Math.max(
    1,
    castEffects.filter((effect) => directDamageKinds.has(effect.kind)).length,
  );
  const directDamageEffects = castEffects.filter((effect) =>
    directDamageKinds.has(effect.kind),
  );
  const singleDirectDamageEffect =
    directDamageEffects.length === 1 ? directDamageEffects[0] : undefined;
  const singleHitPhysicalBonusActive =
    def.category === "attack" &&
    singleDirectDamageEffect?.kind === "damage" &&
    singleDirectDamageEffect.scaling !== "magic" &&
    singleDirectDamageEffect.scaling !== "spi";
  const missingHpSingleHit =
    singleDirectDamageEffect?.kind === "missingHpDamage";
  // 같은 시전에서 먼저 부여하는 중독 스택도 뒤의 독 회수 효과가 읽는다. 독무처럼
  // "중독을 쌓고 터뜨리는" 복합기는 첫 시전부터 표기된 스택 추가 피해가 나와야 한다.
  const sameCastDotStacks = (tag: V2DotTag): number =>
    castEffects.reduce(
      (sum, effect) =>
        sum + (effect.kind === "dot" && effect.tag === tag ? effect.stacks : 0),
      0,
    );
  let healFromDamagePct = 0;
  // 중독 스택당 +고정 피해는 방어에 다시 먹히거나 패턴 빈도 보정에 사라지지 않는 회수 보상이다.
  // 최종 패턴 피해를 계산할 때 평타 바닥/초과분과 분리해 그대로 더한다.
  let stackPayoffBonusDamage = 0;
  const secretHits = skillSecretHitWeights();
  for (const effect of castEffects) {
    if (effect.kind === "damage") {
      const base = damageWith(
        effect.statCoef,
        effect.scaling,
        effect.attackCoef,
        flatOf(effect.baseFlat, effect.baseFlatByTier),
        0,
        undefined,
        effect.primaryStatCoef,
      );
      // 관통(방어 무시) 추가타 — 0방어 피해의 pierceDamagePct% 를 방어로 깎이지 않는 추가분으로 합산.
      const pierceDamagePct = directDamagePiercePct(
        effect.pierceDamagePct ?? 0,
      );
      const pierceBonus = pierceDamagePct
        ? Math.round(
            (damageWith(
              effect.statCoef,
              effect.scaling,
              effect.attackCoef,
              flatOf(effect.baseFlat, effect.baseFlatByTier),
              0,
              0,
              effect.primaryStatCoef,
            ) *
              pierceDamagePct) /
              100,
          )
        : 0;
      dealDamage(base + pierceBonus, effect.scaling);
      secretHits.weigh(hitDamages, effect.damagePct);
    } else if (effect.kind === "heal") {
      let amount = 0;
      if (effect.pctLostHp != null) {
        // 잃은 체력 비례 회복(기공 순환).
        const lost = Math.max(0, input.attacker.maxHp - (input.attacker.currentHp ?? input.attacker.maxHp));
        amount += Math.floor(((lost * effect.pctLostHp) / 100) * (input.attacker.healMult ?? 1));
      }
      if (effect.pctMaxHp != null || effect.flat != null) {
        amount += v2HealAmount({
          attackerMaxHp: input.attacker.maxHp,
          pctMaxHp: effect.pctMaxHp ?? 0,
          flat: effect.flat ?? 0,
          healMult: input.attacker.healMult,
        });
      }
      if (effect.statCoef != null || effect.baseFlatByTier != null) {
        amount += healScaleBase(
          effect.statCoef ?? 0,
          flatOf(undefined, effect.baseFlatByTier),
          effect.scaling,
        );
      }
      selfHeal += amount;
    } else if (effect.kind === "healFromDamage") {
      if (effect.basis === "actual") {
        healFromActualDamagePct += effect.pct;
      } else {
        healFromDamagePct += effect.pct;
      }
    } else if (effect.kind === "selfBuff") {
      selfBuffsToApply.push({ stat: effect.stat, pct: effect.pct, turns: effect.turns });
    } else if (effect.kind === "selfBuffPct") {
      selfBuffPctToApply.push({ target: effect.target, pct: effect.pct, turns: effect.turns });
    } else if (effect.kind === "selfRegen") {
      selfRegenToApply = { pctMaxHpPerTurn: effect.pctMaxHpPerTurn, turns: effect.turns };
    } else if (effect.kind === "shield") {
      const hp = Math.floor((input.attacker.maxHp * (effect.pctMaxHp ?? 0)) / 100);
      const mp = Math.floor(((input.attacker.maxMp ?? 0) * (effect.pctMaxMp ?? 0)) / 100);
      shieldToApply = {
        hp: (shieldToApply?.hp ?? 0) + hp,
        mp: (shieldToApply?.mp ?? 0) + mp,
        turns: effect.turns,
      };
    } else if (effect.kind === "manaRestore") {
      manaRestore += Math.floor(((input.attacker.maxMp ?? 0) * meditateRestorePct(effect.pctMaxMp, id, input.attacker.skillSecrets, input.attacker.mp, input.attacker.maxMp ?? 0)) / 100);
    } else if (effect.kind === "guaranteedEvade") {
      if (effect.chancePct == null || combatRandom() * 100 < effect.chancePct) guaranteedEvadesToAdd += Math.max(0, Math.floor(effect.count));
    } else if (effect.kind === "enemyDebuff") {
      enemyDebuffsToApply.push({ stat: effect.stat, pct: effect.pct, turns: effect.turns });
    } else if (effect.kind === "enemyVuln") {
      enemyVulnToApply = { pct: effect.pct, turns: effect.turns + vulnDurationBonusTurns(input.skills.equipped) };
    } else if (effect.kind === "enemyEvasionDown") {
      enemyEvasionDownToApply = { pct: effect.pct, turns: effect.turns };
    } else if (effect.kind === "enemyAccuracyDown") {
      enemyAccuracyDownToApply = { pct: effect.pct, turns: effect.turns };
    } else if (effect.kind === "selfHaste") {
      // 바람 — ATB 1회성 자기 가속. 효과 적용은 ATB 루프(틱)에서. cast 결과로만 전달.
      selfHasteToApply = {
        pct: (selfHasteToApply?.pct ?? 0) + effect.pct,
      };
    } else if (effect.kind === "enemyDelay") {
      // 대지 — ATB 1회성 적 지연. 효과 적용은 ATB 루프(틱)에서. cast 결과로만 전달.
      enemyDelayToApply = {
        pct: (enemyDelayToApply?.pct ?? 0) + effect.pct,
      };
    } else if (effect.kind === "enemyHealReduce") {
      // 화상 — 적 회복 효과 감소 디버프(N턴). 소비는 적/상대 회복 지점(회복 스킬·재생).
      enemyHealReduceToApply = { pct: effect.pct, turns: effect.turns };
    } else if (effect.kind === "enemyDamageDown") {
      enemyDamageDownToApply = { pct: effect.pct, turns: effect.turns, ...(effect.nextAttackOnly ? { nextAttackOnly: true } : {}) };
    } else if (effect.kind === "enemySkillProcDown") {
      enemySkillProcDownToApply = { pct: effect.pct, turns: effect.turns };
    } else if (effect.kind === "enemyDotVuln") {
      enemyDotVulnToApply = { pct: effect.pct, turns: effect.turns };
    } else if (effect.kind === "hpCostDamage") {
      // 사혈격 — 실제 소모는 현재 HP 기준. 혈성 계보처럼 floor가 있는 스킬은 저체력에서 실제
      // 소모량은 줄어도 추가 피해 기준까지 함께 붕괴하지 않도록 최대 HP 비율 하한을 적용한다.
      const currentHp = input.attacker.currentHp ?? input.attacker.maxHp;
      const cost = Math.floor((currentHp * effect.pctCurrentHp) / 100);
      const soakBaseHp = Math.max(
        currentHp,
        (input.attacker.maxHp * (effect.soakCurrentHpFloorPct ?? 0)) / 100,
      );
      const soakAmount = Math.floor((soakBaseHp * effect.pctCurrentHp) / 100);
      selfHpCost += cost;
      const base = damageWith(
        effect.statCoef,
        effect.scaling,
        effect.attackCoef,
        flatOf(undefined, effect.baseFlatByTier),
        Math.floor(soakAmount * effect.soakRatio),
      );
      const zeroDefense = damageWith(
        effect.statCoef,
        effect.scaling,
        effect.attackCoef,
        flatOf(undefined, effect.baseFlatByTier),
        Math.floor(soakAmount * effect.soakRatio),
        0,
      );
      dealDamage(
        addPierceDamage(base, zeroDefense, directDamagePiercePct()),
        effect.scaling,
      );
    } else if (effect.kind === "missingHpDamage") {
      const currentHp = input.attacker.currentHp ?? input.attacker.maxHp;
      const cost = Math.floor(
        (currentHp * (effect.selfCurrentHpCostPct ?? 0)) / 100,
      );
      const projectedHp = Math.max(0, currentHp - cost);
      const lostHpRatio = deathPrepared
        ? 1
        : Math.max(
            0,
            Math.min(
              1,
              (input.attacker.maxHp - projectedHp) /
                Math.max(1, input.attacker.maxHp),
            ),
          );
      const bloodCoefMult = bloodPrepared ? 1.25 : 1;
      const deathCoefMult = deathPrepared ? 1.5 : 1;
      const pvpCoefMult = input.combatMode === "pvp" ? 0.6 : 1;
      const effectiveMissingHpCoef =
        effect.missingHpCoef *
        bloodCoefMult *
        deathCoefMult *
        pvpCoefMult;
      const attackMult = v2AtkBuffMult(
        input.attacker.selfBuffs,
        input.attacker.selfDebuffs,
      );
      const defenseMult = v2DefBuffMult(
        input.target.selfBuffs,
        input.target.selfDebuffs,
      );
      const baseDamage =
        Math.floor(input.attacker.atk * attackMult) * effect.attackCoef +
        (input.attacker.str ?? 0) * effect.statCoef;
      const rawDamage = Math.floor(
        baseDamage * (1 + lostHpRatio * effectiveMissingHpCoef),
      );
      const effectiveDefense = Math.floor(input.target.def * defenseMult);
      selfHpCost += cost;
      const defendedDamage = Math.max(
        input.attacker.minDamage ?? 1,
        rawDamage - effectiveDefense,
      );
      dealDamage(
        addPierceDamage(
          defendedDamage,
          rawDamage,
          directDamagePiercePct(),
        ),
        effect.scaling,
      );
    } else if (effect.kind === "healToDamage") {
      // 신성 강타 — 자힐 후 힐량×damageRatio 적에게 딜.
      const atkBase =
        (effect.scaling === "magic"
          ? input.attacker.magicAtk ?? input.attacker.atk
          : input.attacker.atk) *
        v2SkillHealStatCoef(effect.healStatCoef);
      const heal = Math.floor((atkBase + flatOf(undefined, effect.healFlatByTier)) * (input.attacker.healMult ?? 1));
      selfHeal += heal;
      dealDamage(
        Math.floor(heal * effect.damageRatio * skillElementMult),
        effect.scaling,
      );
    } else if (effect.kind === "executeDamage") {
      // 처단 — 적 HP 임계 이하면 ×bonusMult.
      const base = damageWith(
        effect.statCoef,
        effect.scaling,
        effect.attackCoef,
        flatOf(undefined, effect.baseFlatByTier),
      );
      const frac = (input.target.currentHp ?? 1) / Math.max(1, input.target.maxHp ?? 1);
      const thresholdPct = Math.max(
        effect.hpThresholdPct,
        input.target.executeHpThresholdFloorPct ?? 0,
      );
      const zeroDefense = damageWith(
        effect.statCoef,
        effect.scaling,
        effect.attackCoef,
        flatOf(undefined, effect.baseFlatByTier),
        0,
        0,
      );
      const multiplier = frac <= thresholdPct / 100 ? effect.bonusMult : 1;
      dealDamage(
        addPierceDamage(
          multiplier === 1 ? base : Math.floor(base * multiplier),
          multiplier === 1
            ? zeroDefense
            : Math.floor(zeroDefense * multiplier),
          directDamagePiercePct(),
        ),
        effect.scaling,
        false,
      );
    } else if (effect.kind === "ambushDamage") {
      // 기습 — 처형의 역. 적 HP 임계 "이상"(풀피)이면 ×bonusMult (오프너 알파), 아니면 낮은 기본딜.
      const base = damageWith(
        effect.statCoef,
        effect.scaling,
        effect.attackCoef,
        flatOf(undefined, effect.baseFlatByTier),
      );
      const frac = (input.target.currentHp ?? 1) / Math.max(1, input.target.maxHp ?? 1);
      const bonusMult =
        input.combatMode === "pvp"
          ? effect.pvpBonusMult ?? effect.bonusMult
          : effect.bonusMult;
      const zeroDefense = damageWith(
        effect.statCoef,
        effect.scaling,
        effect.attackCoef,
        flatOf(undefined, effect.baseFlatByTier),
        0,
        0,
      );
      const multiplier = frac >= effect.hpThresholdPct / 100 ? bonusMult : 1;
      dealDamage(
        addPierceDamage(
          multiplier === 1 ? base : Math.floor(base * multiplier),
          multiplier === 1
            ? zeroDefense
            : Math.floor(zeroDefense * multiplier),
          directDamagePiercePct(),
        ),
        effect.scaling,
      );
    } else if (effect.kind === "stackPayoffDamage") {
      // 참절/중독폭발/비전작렬 — 적 DoT/취약 스택당 추가딜.
      const existingStacks =
        effect.tag === "bleed" ? input.target.bleedStacks ?? 0
        : effect.tag === "poison" ? input.target.poisonStacks ?? 0
        : countedMagicVulnStacks(input.target.magicVulnStacks ?? 0, effect.scaling === "magic" || effect.scaling === "spi");
      const addedStacks =
        effect.tag === "poison" ? sameCastDotStacks(effect.tag) : 0;
      const stackCap =
        effect.tag === "bleed" ? BLEED_MAX_STACKS
        : effect.tag === "poison" ? POISON_MAX_STACKS
        : Number.POSITIVE_INFINITY;
      const stacks = Math.min(stackCap, existingStacks + addedStacks);
      const payoffBonus = Math.max(0, stacks * effect.perStackFlat);
      const poisonPayoffBonus = effect.tag === "poison" ? payoffBonus : 0;
      stackPayoffBonusDamage += poisonPayoffBonus;
      const base =
        damageWith(
          effect.statCoef,
          effect.scaling,
          effect.attackCoef,
          flatOf(undefined, effect.baseFlatByTier),
          effect.tag === "poison" ? 0 : payoffBonus,
        ) + poisonPayoffBonus;
      const zeroDefense =
        damageWith(
          effect.statCoef,
          effect.scaling,
          effect.attackCoef,
          flatOf(undefined, effect.baseFlatByTier),
          effect.tag === "poison" ? 0 : payoffBonus,
          0,
        ) + poisonPayoffBonus;
      dealDamage(
        addPierceDamage(base, zeroDefense, directDamagePiercePct()),
        effect.scaling,
      );
    } else if (effect.kind === "dot") {
      // 패턴 경로 DoT throttle — 확정 발동으로 자주 적용되는 DoT 틱 위력을 깎는다(평타 바닥 보호로
      //   직타는 안 깎이므로 DoT 만 줄여도 빌드가 평타 이하로 안 떨어짐). off/몹 cast 는 미적용.
      // 발동 확률을 실제로 굴리는 운영 모드에서는 "확정 발동" 전제 감쇠를 중복 적용하지 않는다.
      const dm = viaPattern && !selectedPatternUsesProcGate
        ? V2_PATTERN_DOT_POWER_MULT
        : 1;
      const dotSourceAtk =
        effect.tag === "poison"
          ? Math.max(input.attacker.atk, input.attacker.luk ?? 0)
          : effect.tag === "burn"
            ? Math.max(input.attacker.atk, input.attacker.magicAtk ?? 0)
            : input.attacker.atk;
      dotsToApplyToTarget.push({
        tag: effect.tag,
        label: effect.label,
        stacks: effect.stacks,
        maxStacks: effect.maxStacks,
        turns: effect.turns,
        flatPerStack: effect.flatPerStack * dm,
        atkCoefPerStack: effect.atkCoefPerStack * dm,
        pctMaxHpPerStack: effect.pctMaxHpPerStack * dm,
        sourceAtk: dotSourceAtk,
      });
    }
  }
  // 4) MP 차감(+명상 회복) + cd 세팅 (cd=N → N+1 저장으로 다음 tick 후 정확히 N 유지).
  // 패턴 경로(proc 은퇴 — 위력 중립 재밸런스): proc 없이 확정 발동이라 스킬 빈도가 ~5배.
  //   "평타 기준 보너스" 모델 — 스킬 피해를 단순 ×배율로 깎으면 강스킬은 중립이어도 약스킬·DoT
  //   빌드는 평타 이하로 떨어져 너프된다(빌드별 중립 불가). 대신 평타 바닥(평타로 때렸을 한 턴
  //   피해)은 보존하고 그 위 초과분만 V2_PATTERN_SKILL_POWER_MULT 로 깎는다:
  //     패턴피해 = 평타바닥 + max(0, 스킬피해 − 평타바닥) × mult
  //   → 어떤 스킬도 평타보다 나빠지지 않고(바닥 보장), 패턴이 주는 "초과 위력"만 중립화. 평타바닥은
  //   스킬 주피해 속성(마법/물리)·attackCount 로 산출(damageBetween — 엔진 평타와 동일 공식).
  //   hitDamages 는 비율용이라 미스케일(엔진이 enemyDamage 총합을 distributeBoostedHits 로 재분배).
  //   DoT 는 평타 등가가 없어 위 모델 대신 V2_PATTERN_DOT_POWER_MULT 로 별도 throttle(위 dot 분기).
  //   직접 회복은 스킬 데이터에 실효 수치를 명시하므로 패턴에서 다시 감쇠하지 않는다.
  //   버프/디버프/마나회복도 미적용.
  // 차수별 위력 통과율 — 고차 스킬일수록 평타 초과분을 더 많이 반영(쓸 가치). t1=중립 기본값.
  const skillMult =
    viaPattern && !selectedPatternUsesProcGate
      ? V2_PATTERN_SKILL_POWER_MULT_BY_TIER[def.tier]
      : 1;
  // 기습(ambushDamage) = 빈도 제한 오프너 — 첫 턴 풀피에서만 큰 값이고(그 외엔 낮은 기본딜·평타 이하)
  //   매 턴 스팸이 아니다. 패턴 빈도 throttle(0.14·~5배 발동 가정)을 면제하지 않으면 "큰 오프너"가
  //   평타바닥+14% 로 뭉개진다(설계 무력화). raw 그대로 통과(off 경로/일반 스킬은 무영향).
  const ambushOpener = castEffects.some((e) => e.kind === "ambushDamage");
  const missingHpFinisher = castEffects.some(
    (e) => e.kind === "missingHpDamage",
  );
  // 법칙 각인 해방은 앞선 시전으로 모은 각인을 전부 소비해야 나가는 마무리다. 발동률이 100%여도
  //   매 턴 나가는 스킬이 아니므로 확정 발동 빈도 감쇠를 걸면 표기 계수의 초과분이 32%만 남는다.
  const resourceFinisher = def.consumesLawInscriptions === true;
  const scaledEnemyDamage = secretHits.scale(((): number => {
    if (!viaPattern || enemyDamage <= 0 || ambushOpener || missingHpFinisher || resourceFinisher || def.holyPower === "judgment") {
      return enemyDamage;
    }
    // 평타 바닥 — 단타 평타(statCoef 1·baseFlat 0) × 한 턴 평타 횟수. 스킬에 마법 데미지 효과가
    //   하나라도 있으면 마법 공격력 기준, 아니면 물리 공격력 기준으로 바닥을 잡는다.
    //   (물리+마법 혼합 효과 스킬은 전체 바닥을 마법으로 잡게 되나, 현 데이터엔 혼합 스킬 없음.)
    const magic = castEffects.some(
      (e) =>
        (e.kind === "damage" ||
          e.kind === "hpCostDamage" ||
          e.kind === "missingHpDamage" ||
          e.kind === "executeDamage" ||
          e.kind === "stackPayoffDamage" ||
          e.kind === "healToDamage") &&
        (e.scaling === "magic" || e.scaling === "spi"),
    );
    // 평타 1타 = damageBetween(유효 atk, 유효 def) — 엔진 평타와 동일 공식(minDamage 하한이 아닌
    //   atk×0.15 하한). 마법 스킬이면 마법공격력과 마법방어력 기준. v2 자버프/적 def
    //   버프 곱은 엔진 평타(engine.ts v2EffectiveAtk/Def)와 맞춘다. 상황 보너스(크리·AP·속성)는 제외.
    const basicPower = magic
      ? input.attacker.magicAtk ?? input.attacker.atk
      : input.attacker.atk;
    const atkMult = magic
      ? v2MagicBuffMult(input.attacker.selfBuffs, input.attacker.selfDebuffs)
      : v2AtkBuffMult(input.attacker.selfBuffs, input.attacker.selfDebuffs);
    const defMult = v2DefBuffMult(input.target.selfBuffs, input.target.selfDebuffs);
    const effAtk = atkMult !== 1 ? Math.floor(basicPower * atkMult) : basicPower;
    const basicDef = magic
      ? input.target.magicDef ?? input.target.def
      : input.target.def;
    const effDef = defMult !== 1 ? Math.floor(basicDef * defMult) : basicDef;
    const basicFloor =
      damageBetween(effAtk, effDef) * Math.max(1, input.attacker.attackCount ?? 1);
    const preservedPayoff = Math.min(enemyDamage, stackPayoffBonusDamage);
    const throttleBaseDamage = Math.max(0, enemyDamage - preservedPayoff);
    const surplus = Math.max(0, throttleBaseDamage - basicFloor);
    // viaPattern 가드 통과 = skillMult 가 차수별 통과율(1 아님).
    const throttled = Math.round(
      basicFloor + surplus * skillMult + preservedPayoff,
    );
    const minimum =
      Math.round(
        basicFloor * V2_PATTERN_SKILL_MIN_BASIC_MULT_BY_TIER[def.tier],
      ) + preservedPayoff;
    return Math.max(throttled, minimum);
  })());
  const scaledMagicEnemyDamage =
    magicEnemyDamage <= 0
      ? 0
      : magicEnemyDamage >= enemyDamage
        ? scaledEnemyDamage
        : Math.floor(
            (scaledEnemyDamage * magicEnemyDamage) / Math.max(1, enemyDamage),
          );
  const singleHitPhysicalDamageMult = singleHitPhysicalBonusActive
    ? 1 + (input.attacker.singleHitPhysicalSkillDamagePct ?? 0) / 100
    : 1 + ilseomTwoHitPct(def.category, directDamageEffects, input.attacker.skillSecrets, input.attacker.singleHitPhysicalSkillDamagePct) / 100;
  const boostedEnemyDamage =
    singleHitPhysicalDamageMult === 1
      ? scaledEnemyDamage
      : Math.floor(scaledEnemyDamage * singleHitPhysicalDamageMult);
  const fortressImpactToConsume = def.consumesFortressImpact
    ? Math.max(0, Math.min(3, Math.floor(input.attacker.fortressImpact ?? 0)))
    : 0;
  const fortressImpactMult =
    fortressImpactToConsume > 0
      ? 1 +
        (fortressImpactToConsume *
          ((input.attacker.fortressImpactDamagePctPerStack ?? 0) + (def.fortressImpactDamagePctPerStack ?? 0))) /
          100
      : 1;
  const fortressBoostedEnemyDamage =
    fortressImpactMult === 1
      ? boostedEnemyDamage
      : Math.floor(boostedEnemyDamage * fortressImpactMult);
  const directPhysicalDamage = Math.max(
    0,
    fortressBoostedEnemyDamage - scaledMagicEnemyDamage,
  );
  const bloodScentBonus = bloodScentBonusPct(input.target.bleedStacks, input.attacker.bleedPhysicalSkillDamagePctPerStack, input.attacker.skillSecrets);
  const physicalMutationMult =
    weightPhysicalSkillMultiplier(mutationWeight) *
    (1 + bloodScentBonus / 100) *
    (1 + bleedHuntDamagePct / 100);
  const mutationPhysicalDamage =
    directPhysicalDamage > 0
      ? Math.floor(directPhysicalDamage * physicalMutationMult)
      : 0;
  const directAfterPhysicalMutation =
    mutationPhysicalDamage + scaledMagicEnemyDamage;
  const mutationPayoffPct =
    mutationWeight * Math.max(0, def.mutationWeightConsumePctPerStack ?? 0) +
    weightCycle.releaseDamagePct + mutantLine.damagePct;
  const mutationBoostedEnemyDamage =
    mutationPayoffPct > 0
      ? Math.floor(directAfterPhysicalMutation * (1 + mutationPayoffPct / 100))
      : directAfterPhysicalMutation;
  const mutationTransition = mutationCastTransition(
    mutationWeight,
    {
      weightGain: weightCycle.weightGain,
      consumeWeight: weightCycle.consumes,
      regainAfterConsume: weightCycle.regainAfterConsume,
      log: weightCycle.log,
    },
  );
  // 공격 피해를 기준으로 하는 흡혈형 회복은 이미 피해 증가 효과의 영향을 받는다.
  // 회복량 증가까지 곱하면 두 번 증폭되므로 healMult와 분리한다.
  const damageBasedHeal = Math.floor(
    (mutationBoostedEnemyDamage * healFromDamagePct) / 100,
  );
  const limitedRecoveryEffectMult =
    input.combatMode === "pvp" && isLimitedRecoverySkillId(id)
      ? PVP_LIMITED_RECOVERY_EFFECT_MULT
      : 1;
  const scaledSelfHeal = Math.floor(
    (selfHeal + damageBasedHeal) * limitedRecoveryEffectMult,
  );
  const scaledSelfHealOnMiss = Math.floor(
    selfHeal * limitedRecoveryEffectMult,
  );
  if (weightCycle.shieldMaxHpPct > 0) shieldToApply = { hp: (shieldToApply?.hp ?? 0) + Math.floor((input.attacker.maxHp * weightCycle.shieldMaxHpPct) / 100), mp: shieldToApply?.mp ?? 0, turns: shieldToApply?.turns ?? 3 };
  const shieldPowerMult =
    1 + (Number.isFinite(input.attacker.skillShieldPowerPct)
      ? Math.max(0, input.attacker.skillShieldPowerPct ?? 0) : 0) / 100;
  const boostedShield = shieldToApply
    ? {
        ...shieldToApply,
        hp: Math.floor(
          Math.floor(applyRitualPower(shieldToApply.hp) * shieldPowerMult) * limitedRecoveryEffectMult,
        ),
        mp: Math.floor(
          Math.floor(applyRitualPower(shieldToApply.mp) * shieldPowerMult) * limitedRecoveryEffectMult,
        ),
      }
    : undefined;
  const finalEnemyDamage = applyRitualPower(mutationBoostedEnemyDamage);
  if ((lawRelease?.magicVulnerabilityPct ?? 0) > 0) {
    enemyMagicVulnToApply = {
      pct: lawRelease!.magicVulnerabilityPct,
      turns: 3,
    };
  }
  const effectiveMpCost = castMpCost(def);
  const mpSpent = Math.min(Math.max(0, input.attacker.mp), effectiveMpCost);
  // 유료 스킬의 MP 회복은 이번 시전에서 실제 지불한 MP를 넘지 않는다. MP 부족 강제
  // 시전에서도 자원이 생성되지 않게 하며, 비용 0 명상은 기존 최대 MP 비례 회복을 유지한다.
  const appliedManaRestore =
    def.mpCost > 0 ? Math.min(manaRestore, manaRestoreCap(mpSpent, id, input.attacker.skillSecrets)) : manaRestore;
  return {
    nextMp: Math.max(0, input.attacker.mp - effectiveMpCost) + appliedManaRestore,
    mpSpent,
    nextCooldowns: {
      ...ticked,
      [id]:
        def.oncePerBattle && !(id === "v2c_hegemon_annihilation" && input.berserker != null)
          ? skillSecretOnceCooldown(def, input.attacker) ?? ONCE_PER_BATTLE_COOLDOWN
          : def.cooldown + 1,
    },
    ...skillSecretCastRuntime(def, input.attacker),
    castSkillId: id,
    // 원소술사 "속성 마법" → 로그에 시전자 속성으로 동적 표기("불 마법" 등). 그 외=정적 def.name.
    castSkillName:
      castVariant?.name ??
      (def.elementNamed ? `${V2_ELEMENT_LABEL[charEl]} 마법` : def.name),
    ...(selectedAlternatePairKey
      ? {
          patternAlternateTransition: {
            key: selectedAlternatePairKey,
            skillId: id,
          },
        }
      : {}),
    enemyDamage: finalEnemyDamage,
    magicEnemyDamage: applyRitualPower(scaledMagicEnemyDamage),
    frostChillGain: Math.max(0, Math.floor(def.frostChillGain ?? 0)),
    hitDamages:
      (singleHitPhysicalBonusActive || missingHpSingleHit) &&
      hitDamages.length === 1
        ? [finalEnemyDamage]
        : hitDamages,
    hitManaShieldEligible,
    ...(painCast && painEnabled ? { painCast } : {}),
    selfHeal: applyRitualPower(scaledSelfHeal),
    selfHealOnMiss: applyRitualPower(scaledSelfHealOnMiss),
    skillAccuracyBonusPct,
    healFromActualDamagePct,
    bleedChangeToApply,
    selfBuffsToApply,
    enemyDebuffsToApply,
    dotsToApplyToTarget,
    selfHpCost,
    selfBuffPctToApply,
    guaranteedEvadesToAdd,
    shieldToApply: boostedShield,
    selfRegenToApply,
    enemyVulnToApply,
    enemyMagicVulnToApply,
    enemyEvasionDownToApply,
    enemyAccuracyDownToApply,
    selfHasteToApply,
    enemyDelayToApply,
    enemyHealReduceToApply,
    enemyDamageDownToApply,
    enemySkillProcDownToApply,
    enemyDotVulnToApply,
    manaRestored: appliedManaRestore,
    berserkerTransition,
    lawInscriptionGain: input.attacker.lawInscription
      ? lawInscriptionGainForCast(id, input.skills.equipped)
      : emptyLawInscriptionState(),
    ...(lawRelease
      ? {
          lawInscriptionsToConsume: normalizeLawInscriptionState(
            lawRelease.state,
          ),
        }
      : {}),
    lawInscriptionComplete: lawRelease?.complete ?? false,
    fortressImpactToConsume,
    ironWallReflectToApply: cheolongIronWall(def.ironWallReflect, input.attacker.skillSecrets),
    refreshTripleWards: def.refreshTripleWards,
    mutationTransition,
  };
}

export { applyComboFinisherToHits, applyV2BuffsToMap } from "./castResultHelpers";
