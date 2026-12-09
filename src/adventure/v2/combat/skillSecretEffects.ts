// 비결 전투 효과의 공용 진입점. 엔진은 대상 스킬을 판정하는 지점에서 이 값으로 규칙을 바꾼다.
//   값이 없으면(비결 없음·대상 스킬 미장착) 지금 동작 그대로다.
import type { SkillSecretCombatEffect } from "@/adventure/data/v2/skillSecretLoadout";
import type { SkillSecretKindId } from "@/adventure/data/v2/skillSecrets";
import type { V2SkillDefinition, V2SkillId } from "@/adventure/data/v2/v2Skills";
import type { PlayerCombat } from "./engineState";

export function skillSecretValue(
  effects: readonly SkillSecretCombatEffect[] | undefined,
  kindId: SkillSecretKindId,
): number | undefined {
  return effects?.find((effect) => effect.kindId === kindId)?.value;
}

/** 결사: 극한일격이 검의 두 개를 주는 체력 비율(기본 40%). */
export function limitStrikeLowHpRatio(
  effects: readonly SkillSecretCombatEffect[] | undefined,
): number {
  return (skillSecretValue(effects, "gyeolsa") ?? 40) / 100;
}

/**
 * 능력치 단계에서 바로 거는 비결. 전투 시작 전에 한 번 적용한다.
 *   간파: 갑주 간파 I의 방어 감소가 마법 공격에도 걸린다(마법 방어 n% 감소).
 */
export function withSkillSecretPassives(player: PlayerCombat): PlayerCombat {
  const ganpa = skillSecretValue(player.skillSecrets, "ganpa");
  if (ganpa === undefined) return player;
  return {
    ...player,
    enemyMagicDefReductionPct: (player.enemyMagicDefReductionPct ?? 0) + ganpa,
  };
}

/** 전투 안에서만 쓰는 비결 상태. 전투가 끝나면 버린다. */
export type SkillSecretRuntime = {
  /** 전투당 한 번 스킬을 이번 전투에 쓴 횟수(두 번 쓰게 하는 비결이 있을 때만 센다). */
  onceUses?: Partial<Record<V2SkillId, number>>;
};

/** 전투당 한 번 스킬을 두 번 쓰게 하는 종류. */
const SECOND_USE_KINDS: Partial<Record<V2SkillId, SkillSecretKindId>> = {
  v2c_lawguardian_inviolable: "jaerim",
  v2c_shadow_shadowstep: "bunyeong",
};

/** 두 번째 사용 비결 수치(대상 스킬에 그 비결이 있을 때만). */
export function onceSkillSecondUseValue(
  skillId: V2SkillId,
  effects: readonly SkillSecretCombatEffect[] | undefined,
): number | undefined {
  const kindId = SECOND_USE_KINDS[skillId];
  return kindId ? skillSecretValue(effects, kindId) : undefined;
}

export function onceSkillUses(runtime: SkillSecretRuntime | undefined, skillId: V2SkillId): number {
  return runtime?.onceUses?.[skillId] ?? 0;
}

type OnceCastAttacker = {
  skillSecrets?: readonly SkillSecretCombatEffect[];
  skillSecretRuntime?: SkillSecretRuntime;
};

/**
 * 첫 사용 뒤 두 번째를 쓸 수 있을 때의 재사용 대기. 첫 사용 효과가 끝난 뒤에 열린다.
 *   두 번째 사용이 없으면 undefined(원래 전투당 한 번 대기).
 */
export function skillSecretOnceCooldown(
  def: V2SkillDefinition,
  attacker: OnceCastAttacker,
): number | undefined {
  if (onceSkillSecondUseValue(def.id, attacker.skillSecrets) === undefined) return undefined;
  if (onceSkillUses(attacker.skillSecretRuntime, def.id) > 0) return undefined;
  const turns = def.effects.map((effect) => ("turns" in effect ? Number(effect.turns) || 0 : 0));
  return Math.max(1, ...turns) + 1;
}

/** 두 번째 사용 비결이 있으면 이번 사용을 센 다음 상태를 돌려준다. */
export function skillSecretCastRuntime(
  def: V2SkillDefinition,
  attacker: OnceCastAttacker,
): { skillSecretRuntime?: SkillSecretRuntime } {
  if (!def.oncePerBattle) return {};
  if (onceSkillSecondUseValue(def.id, attacker.skillSecrets) === undefined) return {};
  const runtime = attacker.skillSecretRuntime ?? {};
  return {
    skillSecretRuntime: {
      ...runtime,
      onceUses: { ...runtime.onceUses, [def.id]: onceSkillUses(runtime, def.id) + 1 },
    },
  };
}

/** 흉음: 마법 취약 중첩마다 중독·화상·출혈 피해 +n%. */
export function omenDotDamage(
  damage: number,
  effects: readonly SkillSecretCombatEffect[] | undefined,
  magicVulnStacks: number,
): number {
  const pct = skillSecretValue(effects, "heungeum");
  if (pct === undefined || damage <= 0 || magicVulnStacks <= 0) return damage;
  return Math.floor(damage * (1 + (magicVulnStacks * pct) / 100));
}
