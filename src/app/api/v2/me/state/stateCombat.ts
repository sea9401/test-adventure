import {
  derivePlayerCombatV2FromSaves,
  type SavedCharacterV2,
} from "@/lib/server/derivePlayerCombatV2";
import { SKILL_SECRETS_SAVE_KEY } from "@/adventure/data/v2/skillSecretSave";
import type { StateSaveKey } from "./stateSaveKeys";

/** 상태 조회(캐릭터 화면 능력치·홈 HP/MP)의 전투 능력치. 전투와 같은 저장값으로 계산한다. */
export function deriveStateCombat(stateSaves: ReadonlyMap<StateSaveKey, unknown>) {
  return derivePlayerCombatV2FromSaves({
    character: stateSaves.get("character.v2") as SavedCharacterV2 | undefined,
    equipmentSave: stateSaves.get("equipment.v2"),
    proficiencyRaw: stateSaves.get("proficiency.v2"),
    skillsRaw: stateSaves.get("skills.v2"),
    skillSecretsRaw: stateSaves.get(SKILL_SECRETS_SAVE_KEY),
  });
}
