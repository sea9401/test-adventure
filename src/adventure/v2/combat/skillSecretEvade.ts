// 분영 비결: 확정 회피를 쓰는 지점(PvE 적 공격·적 스킬, PvP 회피)에서 부른다.
//   비결이 준비되지 않았으면 난수를 굴리지 않는다(기존 난수 흐름 보존).
import type { SkillSecretCombatEffect } from "@/adventure/data/v2/skillSecretLoadout";
import { combatRandom } from "./combatRandom";
import { skillSecretValue, type SkillSecretRuntime } from "./skillSecretEffects";

export const BUNYEONG_REFILL_LOG_TEXT = "[분영 비결] 확정 회피를 한 번 더 얻었다.";

type EvadeStacks = { evadesRemaining: number; skillSecretRuntime?: SkillSecretRuntime };

/**
 * 확정 회피 하나를 쓴 뒤의 상태. 그림자 도약을 쓴 뒤 처음 쓰는 확정 회피라면
 * 분영 수치 확률로 하나를 돌려받는다(성공·실패와 관계없이 전투당 한 번).
 */
export function consumeGuaranteedEvade<T extends EvadeStacks>(
  stacks: T,
  effects: readonly SkillSecretCombatEffect[] | undefined,
): { stacks: T; refilled: boolean } {
  const evadesRemaining = stacks.evadesRemaining - 1;
  const chance = skillSecretValue(effects, "bunyeong");
  if (!stacks.skillSecretRuntime?.bunyeongReady || chance === undefined) {
    return { stacks: { ...stacks, evadesRemaining }, refilled: false };
  }
  const refilled = combatRandom() * 100 < chance;
  return {
    stacks: {
      ...stacks,
      evadesRemaining: evadesRemaining + (refilled ? 1 : 0),
      skillSecretRuntime: { ...stacks.skillSecretRuntime, bunyeongReady: false },
    },
    refilled,
  };
}
