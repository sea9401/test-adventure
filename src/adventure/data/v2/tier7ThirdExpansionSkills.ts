import { V2_DOT_PRESETS } from "./statusEffects";
import type { V2SkillDefinition } from "./v2Skills";

export type Tier7ThirdExpansionSkillId =
  | "v2c_abaddon_locusts" | "v2c_abaddon_abyss" | "v2c_abaddon_king"
  | "v2c_thunderblade_flash" | "v2c_thunderblade_judgment" | "v2c_thunderblade_unity";

/** 아바돈(독황 + 종말예언자)·뇌제(마검황 + 뇌천제). 기존 공통 효과만 쓴다.
 * 피해는 tier7ExpansionBalanceSim 기준(선행 6차 고유 세트 대비 사냥 1.10~1.15배, PvP 1.05~1.10배)에 맞춘다.
 */
export const TIER7_THIRD_EXPANSION_SKILLS: Record<Tier7ThirdExpansionSkillId, V2SkillDefinition> = {
  v2c_abaddon_locusts: {
    id: "v2c_abaddon_locusts", name: "황충 떼", stat: "luk", category: "attack", tier: 3,
    description: "무저갱에서 풀려난 황충 떼가 적을 뒤덮어 살을 파먹고 독을 남긴다.",
    detail: {
      mechanics: ["행운 기반 직접 피해를 주고 중독 5중첩을 부여한다."],
      synergies: ["MP 소모가 적고 자주 발동해 중독을 빠르게 최대 중첩까지 쌓는다. 파멸의 왕을 장착하면 적중할 때마다 마법취약도 쌓인다."],
      limitations: ["중독은 기존 중첩·갱신 규칙을 따른다."],
    },
    // 선행에 종말예언자가 있어 마법사 계열 MP 단가로 분류되지만 저장 직군은 도적이다. 도적 계열 수준으로 고정한다.
    mpCost: 35, fixedMpCost: 36, cooldown: 0, procChance: 65, learnCost: 20000, spCost: 14,
    effects: [
      { kind: "damage", scaling: "luk", statCoef: 0.25, attackCoef: 0.25 },
      { kind: "dot", ...V2_DOT_PRESETS.중독, flatPerStack: 33, stacks: 5 },
    ],
  },
  v2c_abaddon_abyss: {
    id: "v2c_abaddon_abyss", name: "무저갱 개방", stat: "luk", category: "attack", tier: 3,
    description: "무저갱의 문을 열어 적에게 쌓인 독과 저주를 한꺼번에 끓어오르게 한다.",
    detail: {
      mechanics: ["행운 기반 직접 피해를 주고, 대상의 중독 중첩과 마법취약 중첩 수에 비례한 추가 피해를 각각 더한다.", "3턴 동안 대상이 받는 지속 피해를 30% 높인다."],
      synergies: ["황충 떼로 중독을, 파멸의 왕으로 마법취약을 쌓은 뒤에 쓸수록 강하다."],
      limitations: ["추가 피해를 계산해도 중독과 마법취약 중첩은 소비하지 않는다. 중독을 새로 부여하지 않는다.", "중독과 마법취약은 각각 10중첩까지만 센다.", "기본 패턴은 대상의 중독이 8중첩 이상일 때만 시전한다."],
    },
    mpCost: 90, fixedMpCost: 64, cooldown: 0, procChance: 40, learnCost: 20000, spCost: 16, tempo: "payoff",
    defaultPattern: { priority: 600, condition: { kind: "enemy_status", tag: "poison", op: "atLeast", stacks: 8 } },
    effects: [
      { kind: "damage", scaling: "luk", statCoef: 0.25, attackCoef: 0.25 },
      { kind: "stackPayoffDamage", tag: "poison", statCoef: 0.08, baseFlatByTier: [70, 70, 70], perStackFlat: 21, scaling: "luk" },
      { kind: "stackPayoffDamage", tag: "magicVuln", statCoef: 0.08, baseFlatByTier: [56, 56, 56], perStackFlat: 18, scaling: "luk" },
      { kind: "enemyDotVuln", pct: 30, turns: 3 },
    ],
  },
  v2c_abaddon_king: {
    id: "v2c_abaddon_king", name: "파멸의 왕", stat: "luk", category: "passive", tier: 3,
    description: "독과 재앙을 함께 거느려, 손이 닿는 것마다 저주가 스민다.",
    detail: {
      mechanics: ["행운 25%, 지능 10%, 중독 피해 30%, 최대 HP 10% 증가.", "직접 피해 스킬이 적중하면 대상에게 마법취약을 1중첩 쌓는다(최대 12). 중첩당 대상이 받는 스킬 피해가 4% 늘어난다. 10중첩을 넘긴 몫은 마법 피해에만 적용된다."],
      synergies: ["직업을 바꿔도 장착 중에는 적용된다. 불길한 계시 등 다른 마법취약 패시브와 함께 장착하면 중첩당 수치가 더해진다."],
      limitations: ["기본 공격과 지속 피해로는 마법취약이 쌓이지 않으며, 한 번 시전에 1중첩만 쌓인다."],
    },
    mpCost: 0, cooldown: 0, learnCost: 20000, spCost: 16, effects: [],
    passive: { statPct: { luk: 25, int: 10 }, poisonDamagePct: 30, maxHpPct: 10, enemyMagicVulnPctPerStack: 4, enemyMagicVulnApplyChancePct: 100 },
  },
  v2c_thunderblade_flash: {
    id: "v2c_thunderblade_flash", name: "뇌광 연참", stat: "str", category: "attack", tier: 3,
    description: "번개를 두른 검을 빠르게 두 번 그어 방어에 틈을 낸다.",
    detail: {
      mechanics: ["물리 타격과 마법 타격을 한 번씩 주고 대상에게 취약 12%를 3턴 동안 건다."],
      synergies: ["MP 소모가 적고 자주 발동한다. 먼저 취약을 걸어 두면 천뢰참의 추가 관통이 열린다."],
      limitations: ["취약은 중첩되지 않고 지속시간을 갱신한다."],
    },
    // 선행에 뇌천제가 있어 마법사 계열 MP 단가로 분류된다. 힘·지능 반반이라 MP가 적으므로 단가를 낮춰 고정한다.
    mpCost: 40, fixedMpCost: 48, cooldown: 0, procChance: 60, learnCost: 20000, spCost: 13,
    tier7Mechanic: { kind: "pvpDirectDamage", pvpDirectDamagePct: 112 },
    effects: [
      { kind: "damage", statCoef: 0.8, attackCoef: 0.8, primaryStatCoef: 0.6 },
      { kind: "damage", scaling: "magic", statCoef: 0.8, attackCoef: 0.8, primaryStatCoef: 0.6 },
      { kind: "enemyVuln", pct: 12, turns: 3 },
    ],
  },
  v2c_thunderblade_judgment: {
    id: "v2c_thunderblade_judgment", name: "천뢰참", stat: "str", category: "attack", tier: 3,
    description: "하늘의 벼락을 검에 내려받아 그대로 내리친다. 이미 벌어진 틈은 더 깊이 갈라진다.",
    detail: {
      mechanics: ["강한 물리 타격과 마법 타격을 한 번씩 준다. 각 타격은 방어 적용 전 피해의 15%를 방어 무시 추가 피해로 더한다.", "대상이 이미 취약 상태면 방어 적용 전 피해의 20%를 방어 무시 추가 피해로 더 얹는다."],
      synergies: ["뇌광 연참이나 마검 해방·만뢰 강림으로 취약을 먼저 걸면 조건을 채운다."],
      limitations: ["관통은 추가 피해이며 대상의 방어력을 낮추지 않는다. 이 스킬은 취약을 걸지 않는다.", "기본 패턴은 대상이 이미 취약 상태일 때만 시전한다."],
    },
    mpCost: 110, fixedMpCost: 96, cooldown: 0, procChance: 40, learnCost: 20000, spCost: 17, tempo: "payoff",
    vulnerableTargetPiercePct: 20,
    tier7Mechanic: { kind: "pvpDirectDamage", pvpDirectDamagePct: 112 },
    defaultPattern: { priority: 600, condition: { kind: "enemy_debuff", target: "vulnerability", active: true } },
    effects: [
      { kind: "damage", statCoef: 2.4, attackCoef: 2.4, primaryStatCoef: 1.9, pierceDamagePct: 15 },
      { kind: "damage", scaling: "magic", statCoef: 2.4, attackCoef: 2.4, primaryStatCoef: 1.9, pierceDamagePct: 15 },
    ],
  },
  v2c_thunderblade_unity: {
    id: "v2c_thunderblade_unity", name: "뇌검합일", stat: "str", category: "passive", tier: 3,
    description: "검과 벼락이 한 몸처럼 움직여, 급소에 꽂히는 일격이 한층 무거워진다.",
    detail: { mechanics: ["힘 22%, 지능 22%, 최대 HP 10%, 스킬 치명타 피해 20% 증가."], synergies: ["직업을 바꿔도 장착 중에는 적용된다. 축전·뇌정과 함께 장착하면 스킬 치명타 피해가 더해진다."] },
    mpCost: 0, cooldown: 0, learnCost: 20000, spCost: 16, effects: [],
    passive: { statPct: { str: 22, int: 22 }, maxHpPct: 10, skillCritDmgPct: 20 },
  },
};
