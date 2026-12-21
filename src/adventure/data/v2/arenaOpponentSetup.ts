// 아레나 전투 기록에 남기는 "상대 세팅" — 그 전투에 실제로 쓰인 장비·장착 스킬·룬(건의 #994).
// 상대가 나중에 세팅을 바꿔도 싸운 그대로 남도록 전투 때 굳혀 다시보기 payload에 싣는다.
// 전투 패턴(스킬을 쓰는 조건)은 담지 않는다. 무슨 스킬을 썼는지는 전투 기록에 이미 나온다.

import { parseSkillSecretSave, type SkillSecretItem } from "./skillSecretSave";
import { skillSecretSlotStatus } from "./skillSecretLoadout";
import { isSkillSecretGrade, skillSecretKind } from "./skillSecrets";
import {
  V2_EQUIPMENT,
  parseEquipmentSave,
  type V2EquipInstance,
  type V2EquipSlot,
} from "./v2Equipment";
import { V2_SKILLS, isLifestyleSkill, type V2SkillId } from "./v2Skills";

const SLOTS: readonly V2EquipSlot[] = [
  "weapon",
  "armor",
  "gloves",
  "boots",
  "ring",
  "necklace",
];

/** 공개 캐릭터 화면이 내보내는 것과 같은 항목. 잠금·귀속 같은 사적 표시는 뺀다. */
export type ArenaSetupEquipment = Pick<
  V2EquipInstance,
  "id" | "roll" | "enhance" | "craftQuality" | "craftedBy" | "liberation"
>;

export type ArenaSetupRune = Pick<SkillSecretItem, "kindId" | "grade" | "value">;

export type ArenaOpponentSetup = {
  equipment: Partial<Record<V2EquipSlot, ArenaSetupEquipment>>;
  /** 장착 순서대로. 전투 밖에서만 쓰는 생활 스킬은 뺀다. */
  skills: V2SkillId[];
  /** 대상 스킬을 장착해 실제로 효과가 난 룬. */
  runes: ArenaSetupRune[];
};

function publicEquipment(inst: V2EquipInstance): ArenaSetupEquipment {
  const { id, roll, enhance, craftQuality, craftedBy, liberation } = inst;
  return {
    id,
    ...(roll ? { roll } : {}),
    ...(enhance ? { enhance } : {}),
    ...(craftQuality ? { craftQuality } : {}),
    ...(craftedBy ? { craftedBy } : {}),
    ...(liberation ? { liberation } : {}),
  };
}

/**
 * 전투 입력 그대로 세팅을 굳힌다. 세 값 모두 아레나 세팅을 입힌 뒤의 것이어야 한다
 * (전투 능력치를 만들 때 넘긴 것과 같은 값).
 */
export function buildArenaOpponentSetup(args: {
  equipmentSave: unknown;
  skills: { equipped: readonly V2SkillId[] };
  skillSecretsRaw: unknown;
}): ArenaOpponentSetup {
  const { owned, equipped } = parseEquipmentSave(args.equipmentSave);
  const ownedByIid = new Map(owned.map((item) => [item.iid, item]));
  const equipment: ArenaOpponentSetup["equipment"] = {};
  for (const slot of SLOTS) {
    const iid = equipped[slot];
    const inst = iid ? ownedByIid.get(iid) : undefined;
    if (inst) equipment[slot] = publicEquipment(inst);
  }

  const skills = args.skills.equipped.filter((id) => {
    const skill = V2_SKILLS[id];
    return skill != null && !isLifestyleSkill(skill);
  });

  const secrets = parseSkillSecretSave(args.skillSecretsRaw);
  const runes = skillSecretSlotStatus(secrets, args.skills.equipped).flatMap(
    ({ iid, active }) => {
      const item = active ? secrets.items.find((entry) => entry.iid === iid) : undefined;
      return item
        ? [{ kindId: item.kindId, grade: item.grade, value: item.value }]
        : [];
    },
  );

  return { equipment, skills, runes };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value != null && typeof value === "object" && !Array.isArray(value);
}

/** 다시보기에 실린 세팅을 읽는다. 세팅을 저장하기 전의 기록은 null. 없어진 장비·스킬·룬은 건너뛴다. */
export function parseArenaOpponentSetup(raw: unknown): ArenaOpponentSetup | null {
  if (!isRecord(raw)) return null;

  const equipment: ArenaOpponentSetup["equipment"] = {};
  if (isRecord(raw.equipment)) {
    for (const slot of SLOTS) {
      const item = raw.equipment[slot];
      if (!isRecord(item) || typeof item.id !== "string") continue;
      if (!(item.id in V2_EQUIPMENT)) continue;
      equipment[slot] = item as ArenaSetupEquipment;
    }
  }

  const skills = (Array.isArray(raw.skills) ? raw.skills : []).filter(
    (id): id is V2SkillId => typeof id === "string" && id in V2_SKILLS,
  );

  const runes: ArenaSetupRune[] = [];
  for (const entry of Array.isArray(raw.runes) ? raw.runes : []) {
    if (!isRecord(entry) || typeof entry.kindId !== "string") continue;
    const kind = skillSecretKind(entry.kindId);
    const value = Number(entry.value);
    if (!kind || !isSkillSecretGrade(entry.grade) || !Number.isFinite(value)) continue;
    runes.push({ kindId: kind.id, grade: entry.grade, value });
  }

  return { equipment, skills, runes };
}
