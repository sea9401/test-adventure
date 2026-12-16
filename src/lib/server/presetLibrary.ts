import { parseCombatLoadoutPresets } from "@/adventure/data/v2/combatLoadoutPresets";
import { syncCombatPresetLinks } from "@/adventure/data/v2/combatPresetLinks";
import {
  emptyV2SkillsState,
  parseV2SkillsState,
  type V2SkillsState,
} from "@/adventure/data/v2/v2Skills";
import { lockSaveForUpdate, upsertSave, type DbExecutor } from "@/lib/server/savesKv";
import { COMBAT_LOADOUT_PRESETS_KEY } from "@/lib/storage-keys";

/** 스킬·패턴 프리셋을 저장하면서 영향을 받은 전투 프리셋 이름. */
export type LinkedCombatPresetChanges = { updated: string[]; unlinked: string[] };

/**
 * 스킬 프리셋이나 패턴 프리셋을 고치고, 거기에 연결한 전투 프리셋도 같은 내용으로 맞춘다.
 * 잠금 순서는 전투 프리셋 다음 skills.v2로, 전투 프리셋 API와 같다.
 */
export async function savePresetLibrary(
  tx: DbExecutor,
  userId: string,
  change: (skills: V2SkillsState) => V2SkillsState,
): Promise<{ skills: V2SkillsState; linked: LinkedCombatPresetChanges }> {
  const combatPresets = parseCombatLoadoutPresets(
    await lockSaveForUpdate<unknown>(tx, userId, COMBAT_LOADOUT_PRESETS_KEY, []),
  );
  const skills = change(
    parseV2SkillsState(
      await lockSaveForUpdate<V2SkillsState>(tx, userId, "skills.v2", emptyV2SkillsState()),
    ),
  );
  await upsertSave(tx, userId, "skills.v2", skills);

  const { presets, updated, unlinked } = syncCombatPresetLinks(combatPresets, skills);
  if (presets !== combatPresets) {
    await upsertSave(tx, userId, COMBAT_LOADOUT_PRESETS_KEY, presets);
  }
  return { skills, linked: { updated, unlinked } };
}
