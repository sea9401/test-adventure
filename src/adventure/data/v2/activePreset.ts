import {
  combatLoadoutPresetMatches,
  parseCombatLoadoutPresets,
  type CombatLoadoutPreset,
} from "./combatLoadoutPresets";
import { activeLoadoutPresetName } from "./v2LoadoutPresets";

type CurrentLoadout = {
  skills: {
    equipped: readonly string[];
    pattern?: CombatLoadoutPreset["pattern"] | null;
    loadoutPresets?: readonly { name: string; skills: readonly string[] }[];
  };
  equipment: CombatLoadoutPreset["equipment"];
};

/**
 * 지금 장착한 세팅과 같은 프리셋의 이름. 메인 화면과 전투 화면에 띄운다.
 *
 * 전투 프리셋(스킬·패턴·장비를 함께 저장)이 맞으면 그 이름을, 아니면 스킬 화면의 스킬 프리셋이
 * 맞을 때 그 이름을 쓴다. 맞는 것이 없으면 null(프리셋에서 바꾼 세팅).
 */
export function activePresetName(
  input: CurrentLoadout & { combatPresetsRaw: unknown },
): string | null {
  const current = {
    skills: [...input.skills.equipped] as CombatLoadoutPreset["skills"],
    pattern: input.skills.pattern ?? null,
    equipment: input.equipment,
  };
  if (current.skills.length > 0) {
    const combat = parseCombatLoadoutPresets(input.combatPresetsRaw).find(
      (preset) => preset != null && combatLoadoutPresetMatches(preset, current),
    );
    if (combat) return combat.name;
  }
  return activeLoadoutPresetName(input.skills.loadoutPresets, input.skills.equipped);
}
