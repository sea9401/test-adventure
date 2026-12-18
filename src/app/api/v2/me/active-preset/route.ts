import { db } from "@/db";
import { activePresetStatus } from "@/adventure/data/v2/activePreset";
import { parseEquipmentSave } from "@/adventure/data/v2/v2Equipment";
import { parseV2SkillsState } from "@/adventure/data/v2/v2Skills";
import { ensureUser } from "@/lib/server/ensureUser";
import { readSave } from "@/lib/server/savesKv";
import { COMBAT_LOADOUT_PRESETS_KEY } from "@/lib/storage-keys";

/**
 * 상단 바의 프리셋 이름 칸이 세팅을 바꾼 뒤와 화면을 옮길 때 다시 묻는 가벼운 조회.
 * 전체 게임 상태(/api/v2/me/state)를 다시 받지 않도록 프리셋 판정에 필요한 저장 셋만 읽는다.
 */
export async function GET() {
  const userId = await ensureUser();
  if (!userId) {
    return Response.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }
  const [combatPresetsRaw, skillsRaw, equipmentRaw] = await Promise.all([
    readSave<unknown>(db, userId, COMBAT_LOADOUT_PRESETS_KEY, null),
    readSave<unknown>(db, userId, "skills.v2", null),
    readSave<unknown>(db, userId, "equipment.v2", null),
  ]);
  return Response.json({
    ok: true,
    activePreset: activePresetStatus({
      combatPresetsRaw,
      skills: parseV2SkillsState(skillsRaw),
      equipment: parseEquipmentSave(equipmentRaw).equipped,
    }),
  });
}
