// 룬 칸 규칙: 같은 대상은 한 칸, 처음 끼면 귀속, 대상 스킬을 장착해야 효과가 있다.
import type { SkillSecretItem, SkillSecretSave, SkillSecretSlots } from "./skillSecretSave";
import {
  SKILL_SECRET_SLOT_COUNT,
  activeSkillSecretTargetSkill,
  skillSecretKind,
  skillSecretKindSkillIds,
  skillSecretKindTargetName,
  type SkillSecretKindId,
} from "./skillSecrets";
import type { V2SkillId } from "./v2Skills";

export type SkillSecretLoadoutError = "not_found" | "slot" | "same_target" | "listed";

/** skillId는 실제로 걸린 스킬이다. 계열을 여러 단계 장착했으면 가장 높은 단계다. */
export type SkillSecretCombatEffect = { kindId: SkillSecretKindId; value: number; skillId: V2SkillId };

export type SkillSecretSlotStatus = {
  iid: string | null;
  active: boolean;
  inactiveReason: string | null;
};

function isSlotIndex(slot: number): slot is 0 | 1 | 2 {
  return Number.isInteger(slot) && slot >= 0 && slot < SKILL_SECRET_SLOT_COUNT;
}

function targetOf(entry: SkillSecretItem): string {
  return skillSecretKind(entry.kindId)!.targetId;
}

function bindItem(items: SkillSecretItem[], iid: string): SkillSecretItem[] {
  return items.map((entry) => (entry.iid === iid && !entry.bound ? { ...entry, bound: true } : entry));
}

export function equipSkillSecret(
  save: SkillSecretSave,
  slot: number,
  iid: string,
): { ok: true; save: SkillSecretSave; newlyBound: boolean } | { ok: false; error: SkillSecretLoadoutError } {
  if (!isSlotIndex(slot)) return { ok: false, error: "slot" };
  const entry = save.items.find((candidate) => candidate.iid === iid);
  if (!entry) return { ok: false, error: "not_found" };
  const targetId = targetOf(entry);
  const byIid = new Map(save.items.map((candidate) => [candidate.iid, candidate]));
  const clash = save.slots.some((other, index) => {
    if (index === slot || other === null || other === iid) return false;
    const otherItem = byIid.get(other);
    return otherItem !== undefined && targetOf(otherItem) === targetId;
  });
  if (clash) return { ok: false, error: "same_target" };
  const slots = save.slots.map((other) => (other === iid ? null : other)) as SkillSecretSlots;
  slots[slot] = iid;
  return {
    ok: true,
    save: { ...save, items: bindItem(save.items, iid), slots },
    newlyBound: !entry.bound,
  };
}

export function unequipSkillSecret(save: SkillSecretSave, slot: number): SkillSecretSave {
  if (!isSlotIndex(slot) || save.slots[slot] === null) return save;
  const slots = [...save.slots] as SkillSecretSlots;
  slots[slot] = null;
  return { ...save, slots };
}

export function setSkillSecretLocked(
  save: SkillSecretSave,
  iid: string,
  locked: boolean,
): SkillSecretSave | null {
  if (!save.items.some((entry) => entry.iid === iid)) return null;
  return {
    ...save,
    items: save.items.map((entry) => (entry.iid === iid ? { ...entry, locked } : entry)),
  };
}

export function markSkillSecretsSeen(save: SkillSecretSave, iids: readonly string[]): SkillSecretSave {
  const targets = new Set(iids);
  return {
    ...save,
    items: save.items.map((entry) =>
      targets.has(entry.iid) && !entry.seen ? { ...entry, seen: true } : entry,
    ),
  };
}

function slotItems(save: SkillSecretSave): Array<SkillSecretItem | null> {
  const byIid = new Map(save.items.map((entry) => [entry.iid, entry]));
  return save.slots.map((iid) => (iid === null ? null : (byIid.get(iid) ?? null)));
}

/** 칸에 낀 룬 종류(대상 스킬을 장착했는지와 무관). */
export function slottedSkillSecretKindIds(save: SkillSecretSave): SkillSecretKindId[] {
  return slotItems(save).flatMap((entry) => (entry === null ? [] : [entry.kindId]));
}

/**
 * 종류와 수치로 전투 효과 하나를 만든다. 장착 스킬을 주면 그 가운데 가장 높은 단계에,
 * 주지 않으면 대상의 가장 높은 단계에 건다. 측정과 시험이 쓴다.
 */
export function skillSecretCombatEffect(
  kindId: string,
  value: number,
  equippedSkillIds?: readonly string[],
): SkillSecretCombatEffect {
  const kind = skillSecretKind(kindId);
  if (!kind) throw new Error(`룬 종류 없음: ${kindId}`);
  const skillIds = skillSecretKindSkillIds(kind);
  const skillId = equippedSkillIds
    ? activeSkillSecretTargetSkill(kind, equippedSkillIds)
    : skillIds[skillIds.length - 1];
  if (skillId === undefined) throw new Error(`룬 ${kindId}: 대상 스킬 미장착`);
  return { kindId: kind.id, value, skillId };
}

/** 칸에 낀 룬의 종류와 수치. 스킬 화면이 장착 패시브 합계를 전투와 같게 셈하는 데 쓴다. */
export type SlottedSkillSecret = { kindId: string; value: number };

export function slottedSkillSecrets(save: SkillSecretSave): SlottedSkillSecret[] {
  return slotItems(save).flatMap((entry) => (entry === null ? [] : [{ kindId: entry.kindId, value: entry.value }]));
}

/** 낀 룬 가운데 대상 스킬을 장착한 것의 효과. 받은 순서대로, 모르는 종류는 건너뛴다. */
export function skillSecretEffectsFor(
  slotted: readonly SlottedSkillSecret[],
  equippedSkillIds: readonly string[],
): SkillSecretCombatEffect[] {
  return slotted.flatMap(({ kindId, value }) => {
    const kind = skillSecretKind(kindId);
    const skillId = kind && activeSkillSecretTargetSkill(kind, equippedSkillIds);
    return kind && skillId !== undefined ? [{ kindId: kind.id, value, skillId }] : [];
  });
}

/** 전투에 실을 효과. 칸 순서대로, 대상 스킬을 장착한 것만. */
export function activeSkillSecretEffects(
  save: SkillSecretSave,
  equippedSkillIds: readonly string[],
): SkillSecretCombatEffect[] {
  return skillSecretEffectsFor(slottedSkillSecrets(save), equippedSkillIds);
}

const ROMAN_WITH_FINAL_CONSONANT = new Set(["I", "III"]);

function objectParticle(word: string): "을" | "를" {
  const last = word.trim().split(/\s+/).pop() ?? "";
  if (/^[IVX]+$/.test(last)) return ROMAN_WITH_FINAL_CONSONANT.has(last) ? "을" : "를";
  const code = last.charCodeAt(last.length - 1) - 0xac00;
  if (code < 0 || code > 11171) return "를";
  return code % 28 === 0 ? "를" : "을";
}

/** kindId의 대상 스킬(계열이면 그 가운데 하나)을 장착하라는 안내. */
export function skillSecretRequirementText(kindId: string): string {
  const kind = skillSecretKind(kindId);
  const name = kind ? skillSecretKindTargetName(kind) : kindId;
  return `${name}${objectParticle(name)} 장착해야 효과가 있습니다`;
}

export function skillSecretSlotStatus(
  save: SkillSecretSave,
  equippedSkillIds: readonly string[],
): SkillSecretSlotStatus[] {
  return slotItems(save).map((entry) => {
    if (!entry) return { iid: null, active: false, inactiveReason: null };
    return activeSkillSecretTargetSkill(skillSecretKind(entry.kindId)!, equippedSkillIds) !== undefined
      ? { iid: entry.iid, active: true, inactiveReason: null }
      : { iid: entry.iid, active: false, inactiveReason: skillSecretRequirementText(entry.kindId) };
  });
}

/** 프리셋의 룬 칸을 적용한다. 없는 룬과 앞 칸과 대상이 겹치는 칸은 비운다. */
export function applyPresetSkillSecrets(
  save: SkillSecretSave,
  presetSlots: readonly (string | null)[],
): SkillSecretSave {
  const byIid = new Map(save.items.map((entry) => [entry.iid, entry]));
  const usedTargets = new Set<string>();
  const usedIids = new Set<string>();
  const slots: SkillSecretSlots = [null, null, null];
  let items = save.items;
  for (let index = 0; index < SKILL_SECRET_SLOT_COUNT; index += 1) {
    const iid = presetSlots[index];
    if (typeof iid !== "string" || usedIids.has(iid)) continue;
    const entry = byIid.get(iid);
    if (!entry) continue;
    const targetId = targetOf(entry);
    if (usedTargets.has(targetId)) continue;
    usedTargets.add(targetId);
    usedIids.add(iid);
    slots[index] = iid;
    items = bindItem(items, iid);
  }
  return { ...save, items, slots };
}
