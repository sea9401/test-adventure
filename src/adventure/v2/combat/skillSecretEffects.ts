// 비결 전투 효과의 공용 진입점. 엔진은 대상 스킬을 판정하는 지점에서 이 값으로 규칙을 바꾼다.
//   값이 없으면(비결 없음·대상 스킬 미장착) 지금 동작 그대로다.
import type { SkillSecretCombatEffect } from "@/adventure/data/v2/skillSecretLoadout";
import type { SkillSecretKindId } from "@/adventure/data/v2/skillSecrets";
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
