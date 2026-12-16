import { SKILL_SECRET_SLOT_COUNT } from "./skillSecrets";
import {
  V2_EQUIPMENT,
  type V2EquipInstance,
  type V2EquipSlot,
} from "./v2Equipment";
import type { V2SkillId } from "./v2Skills";
import {
  parseCombatPattern,
  type V2CombatPattern,
} from "@/adventure/v2/combat/combatPattern";
import {
  ADVENTURE_SUPPORT_PASS,
  PREMIUM_ADVENTURE_SUPPORT_PASS,
  adventureSupportBenefits,
  type AdventureSupportTier,
} from "./adventureSupport";

/** 누구나 쓰는 기본 칸 수. */
export const COMBAT_LOADOUT_PRESET_SLOTS = 10;
/**
 * 저장값이 담는 칸 수 = 기본 칸 + 지원권으로 열리는 칸.
 * 지원권이 끝나도 추가 칸에 저장해 둔 프리셋은 지우지 않으므로, 읽고 쓸 때는 늘 이 길이를 쓴다.
 */
export const COMBAT_LOADOUT_PRESET_STORED_SLOTS =
  COMBAT_LOADOUT_PRESET_SLOTS +
  Math.max(
    ADVENTURE_SUPPORT_PASS.combatPresetSlotBonus,
    PREMIUM_ADVENTURE_SUPPORT_PASS.combatPresetSlotBonus,
  );

/** 지금 쓸 수 있는 칸 수. 이 번호 이상의 칸은 지원권 이용 중에만 열린다. */
export function combatLoadoutPresetSlotLimit(
  tier: AdventureSupportTier,
): number {
  return (
    COMBAT_LOADOUT_PRESET_SLOTS +
    adventureSupportBenefits(tier).combatPresetSlotBonus
  );
}
export const COMBAT_LOADOUT_PRESET_NAME_MAX = 24;

export const COMBAT_LOADOUT_EQUIPMENT_SLOTS: readonly V2EquipSlot[] = [
  "weapon",
  "armor",
  "gloves",
  "boots",
  "ring",
  "necklace",
];

export type CombatLoadoutPreset = {
  name: string;
  savedAt: string;
  skills: V2SkillId[];
  pattern: V2CombatPattern | null;
  equipment: Partial<Record<V2EquipSlot, string>>;
  /** 룬 칸 3개(iid). 룬 전에 저장한 프리셋에는 없고, 그때는 불러와도 칸을 건드리지 않는다. */
  skillSecrets?: (string | null)[];
  /**
   * 연결한 스킬·패턴 프리셋의 이름. 없으면 이 칸에 직접 저장한 내용이다.
   * 위의 skills·pattern은 연결한 프리셋과 늘 같은 내용을 담는다(combatPresetLinks.ts).
   */
  links?: CombatPresetLinks;
};

export type CombatPresetLinks = { skills?: string; pattern?: string };

export type CombatLoadoutPresetSlots = Array<CombatLoadoutPreset | null>;

type CurrentCombatLoadout = Pick<
  CombatLoadoutPreset,
  "skills" | "pattern" | "equipment"
>;

function parseLinks(value: unknown): CombatPresetLinks | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  const links: CombatPresetLinks = {};
  for (const kind of ["skills", "pattern"] as const) {
    const name = raw[kind];
    if (typeof name === "string" && name.trim()) links[kind] = name.trim();
  }
  return Object.keys(links).length > 0 ? links : null;
}

function parseOne(value: unknown, slotIndex: number): CombatLoadoutPreset | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  const trimmedName = typeof raw.name === "string" ? raw.name.trim() : "";
  const name = (trimmedName || `프리셋 ${slotIndex + 1}`).slice(
    0,
    COMBAT_LOADOUT_PRESET_NAME_MAX,
  );
  const skills: V2SkillId[] = [];
  const seenSkills = new Set<string>();
  if (Array.isArray(raw.skills)) {
    for (const value of raw.skills) {
      if (typeof value !== "string" || seenSkills.has(value)) continue;
      seenSkills.add(value);
      skills.push(value as V2SkillId);
    }
  }
  const equipment: Partial<Record<V2EquipSlot, string>> = {};
  if (raw.equipment && typeof raw.equipment === "object") {
    const rawEquipment = raw.equipment as Record<string, unknown>;
    for (const slot of COMBAT_LOADOUT_EQUIPMENT_SLOTS) {
      const iid = rawEquipment[slot];
      if (typeof iid === "string" && iid.length > 0) equipment[slot] = iid;
    }
  }
  const links = parseLinks(raw.links);
  return {
    name,
    savedAt: typeof raw.savedAt === "string" ? raw.savedAt : "",
    skills,
    pattern: raw.pattern == null ? null : parseCombatPattern(raw.pattern),
    equipment,
    ...(Array.isArray(raw.skillSecrets)
      ? {
          skillSecrets: Array.from({ length: SKILL_SECRET_SLOT_COUNT }, (_, index) => {
            const iid = (raw.skillSecrets as unknown[])[index];
            return typeof iid === "string" && iid.length > 0 ? iid : null;
          }),
        }
      : {}),
    ...(links ? { links } : {}),
  };
}

export function parseCombatLoadoutPresets(
  value: unknown,
): CombatLoadoutPresetSlots {
  const rawSlots = Array.isArray(value) ? value : [];
  return Array.from(
    { length: COMBAT_LOADOUT_PRESET_STORED_SLOTS },
    (_, slotIndex) => parseOne(rawSlots[slotIndex], slotIndex),
  );
}

export type CombatLoadoutPresetMoveDirection = "up" | "down";

/**
 * 저장한 프리셋을 목록에서 한 줄 위나 아래로 옮긴다. 옮길 곳이 없으면 받은 값을 그대로 돌려준다.
 *
 * 화면은 빈 칸을 보여 주지 않으므로 빈 칸은 건너뛰고 앞 칸부터 채운다. 지원권이 끝나면 뒤쪽 칸부터
 * 잠기는데, 이렇게 하면 앞에 빈 칸이 있는데도 아래로 옮긴 프리셋이 잠기는 칸으로 가지 않는다.
 * slotLimit 번째부터의 잠긴 칸은 건드리지 않는다.
 */
export function moveCombatLoadoutPreset(
  presets: CombatLoadoutPresetSlots,
  slot: number,
  direction: CombatLoadoutPresetMoveDirection,
  slotLimit: number,
): CombatLoadoutPresetSlots {
  const order = presets.flatMap((preset, index) =>
    preset && index < slotLimit ? [index] : [],
  );
  const from = order.indexOf(slot);
  const to = direction === "up" ? from - 1 : from + 1;
  if (from < 0 || to < 0 || to >= order.length) return presets;
  [order[from], order[to]] = [order[to], order[from]];
  return presets.map((preset, index) =>
    index < slotLimit ? (presets[order[index]] ?? null) : preset,
  );
}

function orderedEqual(
  left: readonly string[],
  right: readonly string[],
): boolean {
  return (
    left.length === right.length &&
    left.every((value, index) => value === right[index])
  );
}

export function combatLoadoutPresetMatches(
  preset: CombatLoadoutPreset,
  current: CurrentCombatLoadout,
): boolean {
  if (!orderedEqual(preset.skills, current.skills)) return false;
  if (JSON.stringify(preset.pattern) !== JSON.stringify(current.pattern)) {
    return false;
  }
  return COMBAT_LOADOUT_EQUIPMENT_SLOTS.every(
    (slot) => preset.equipment[slot] === current.equipment[slot],
  );
}

export function eligiblePresetSkills(
  preset: CombatLoadoutPreset,
  learned: readonly V2SkillId[],
): { skills: V2SkillId[]; unavailableSkillIds: V2SkillId[] } {
  const learnedSet = new Set(learned);
  const skills: V2SkillId[] = [];
  const unavailableSkillIds: V2SkillId[] = [];
  for (const skillId of preset.skills) {
    if (learnedSet.has(skillId)) skills.push(skillId);
    else unavailableSkillIds.push(skillId);
  }
  return { skills, unavailableSkillIds };
}

export function eligiblePresetEquipment(
  preset: CombatLoadoutPreset,
  owned: readonly V2EquipInstance[],
): {
  equipment: Partial<Record<V2EquipSlot, string>>;
  unavailableEquipmentIids: string[];
} {
  const ownedByIid = new Map(owned.map((instance) => [instance.iid, instance]));
  const equipment: Partial<Record<V2EquipSlot, string>> = {};
  const unavailableEquipmentIids: string[] = [];
  for (const slot of COMBAT_LOADOUT_EQUIPMENT_SLOTS) {
    const iid = preset.equipment[slot];
    if (!iid) continue;
    const instance = ownedByIid.get(iid);
    if (instance && V2_EQUIPMENT[instance.id]?.slot === slot) {
      equipment[slot] = iid;
    } else {
      unavailableEquipmentIids.push(iid);
    }
  }
  return { equipment, unavailableEquipmentIids };
}
