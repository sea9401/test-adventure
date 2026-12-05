import {
  bulletinBuildSourceRows,
  captureBulletinBuildShare,
  type BulletinBuildSource,
  type BulletinBuildSourceRow,
} from "@/lib/bulletinBuildShare";
import { readSave, type DbExecutor } from "@/lib/server/savesKv";
import { COMBAT_LOADOUT_PRESETS_KEY } from "@/lib/storage-keys";

/** 글쓴이의 세이브에서 지금 세팅(또는 전투 프리셋 한 칸)을 게시판 공개용으로 복사한다. */
export async function captureBulletinBuildShareForUser(
  executor: DbExecutor,
  userId: string,
  source: BulletinBuildSource,
  jobName: string,
): Promise<ReturnType<typeof captureBulletinBuildShare>> {
  const [skillsRaw, equipmentRaw, character, presetsRaw] = await Promise.all([
    readSave<unknown>(executor, userId, "skills.v2", {}),
    readSave<unknown>(executor, userId, "equipment.v2", {}),
    readSave<Record<string, unknown>>(executor, userId, "character.v2", {}),
    source.source === "preset"
      ? readSave<unknown>(executor, userId, COMBAT_LOADOUT_PRESETS_KEY, [])
      : Promise.resolve([]),
  ]);
  return captureBulletinBuildShare({
    source,
    skillsRaw,
    equipmentRaw,
    presetsRaw,
    jobName,
    level: Number(character?.level) || 1,
  });
}

/** 글쓰기 화면의 고르는 목록. 현재 세팅과 저장된 전투 프리셋을 올라갈 내용 기준으로 센다. */
export async function readBulletinBuildSourceRows(
  executor: DbExecutor,
  userId: string,
): Promise<BulletinBuildSourceRow[]> {
  const [skillsRaw, equipmentRaw, presetsRaw] = await Promise.all([
    readSave<unknown>(executor, userId, "skills.v2", {}),
    readSave<unknown>(executor, userId, "equipment.v2", {}),
    readSave<unknown>(executor, userId, COMBAT_LOADOUT_PRESETS_KEY, []),
  ]);
  return bulletinBuildSourceRows({ skillsRaw, equipmentRaw, presetsRaw });
}
