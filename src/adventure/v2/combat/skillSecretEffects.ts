// 비결 전투 효과의 공용 진입점. 엔진은 대상 스킬을 판정하는 지점에서 이 값으로 규칙을 바꾼다.
//   값이 없으면(비결 없음·대상 스킬 미장착) 지금 동작 그대로다.
import type { SkillSecretCombatEffect } from "@/adventure/data/v2/skillSecretLoadout";
import type { SkillSecretKindId } from "@/adventure/data/v2/skillSecrets";

export function skillSecretValue(
  effects: readonly SkillSecretCombatEffect[] | undefined,
  kindId: SkillSecretKindId,
): number | undefined {
  return effects?.find((effect) => effect.kindId === kindId)?.value;
}
