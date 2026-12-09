// 비결 칸 규칙: 같은 스킬은 한 칸, 처음 끼면 귀속, 대상 스킬을 장착해야 효과가 있다.
import type { SkillSecretItem, SkillSecretSave, SkillSecretSlots } from "./skillSecretSave";
import { SKILL_SECRET_SLOT_COUNT, skillSecretKind, type SkillSecretKindId } from "./skillSecrets";
import { V2_SKILLS, type V2SkillId } from "./v2Skills";

export type SkillSecretLoadoutError = "not_found" | "slot" | "same_skill" | "listed";

export type SkillSecretCombatEffect = { kindId: SkillSecretKindId; value: number };

export type SkillSecretSlotStatus = {
  iid: string | null;
  active: boolean;
  inactiveReason: string | null;
};

function isSlotIndex(slot: number): slot is 0 | 1 | 2 {
  return Number.isInteger(slot) && slot >= 0 && slot < SKILL_SECRET_SLOT_COUNT;
}

function targetSkillOf(entry: SkillSecretItem): V2SkillId {
  return skillSecretKind(entry.kindId)!.skillId;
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
  const skillId = targetSkillOf(entry);
  const byIid = new Map(save.items.map((candidate) => [candidate.iid, candidate]));
  const clash = save.slots.some((other, index) => {
    if (index === slot || other === null || other === iid) return false;
    const otherItem = byIid.get(other);
    return otherItem !== undefined && targetSkillOf(otherItem) === skillId;
  });
  if (clash) return { ok: false, error: "same_skill" };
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

/** 전투에 실을 효과. 칸 순서대로, 대상 스킬을 장착한 것만. */
export function activeSkillSecretEffects(
  save: SkillSecretSave,
  equippedSkillIds: readonly string[],
): SkillSecretCombatEffect[] {
  const equipped = new Set(equippedSkillIds);
  return slotItems(save)
    .filter((entry): entry is SkillSecretItem => entry !== null && equipped.has(targetSkillOf(entry)))
    .map((entry) => ({ kindId: entry.kindId, value: entry.value }));
}

const ROMAN_WITH_FINAL_CONSONANT = new Set(["I", "III"]);

function objectParticle(word: string): "을" | "를" {
  const last = word.trim().split(/\s+/).pop() ?? "";
  if (/^[IVX]+$/.test(last)) return ROMAN_WITH_FINAL_CONSONANT.has(last) ? "을" : "를";
  const code = last.charCodeAt(last.length - 1) - 0xac00;
  if (code < 0 || code > 11171) return "를";
  return code % 28 === 0 ? "를" : "을";
}

export function skillSecretRequirementText(skillId: V2SkillId): string {
  const name = V2_SKILLS[skillId]?.name ?? skillId;
  return `${name}${objectParticle(name)} 장착해야 효과가 있습니다`;
}

export function skillSecretSlotStatus(
  save: SkillSecretSave,
  equippedSkillIds: readonly string[],
): SkillSecretSlotStatus[] {
  const equipped = new Set(equippedSkillIds);
  return slotItems(save).map((entry) => {
    if (!entry) return { iid: null, active: false, inactiveReason: null };
    const skillId = targetSkillOf(entry);
    return equipped.has(skillId)
      ? { iid: entry.iid, active: true, inactiveReason: null }
      : { iid: entry.iid, active: false, inactiveReason: skillSecretRequirementText(skillId) };
  });
}

/** 프리셋의 비결 칸을 적용한다. 없는 비결과 앞 칸과 스킬이 겹치는 칸은 비운다. */
export function applyPresetSkillSecrets(
  save: SkillSecretSave,
  presetSlots: readonly (string | null)[],
): SkillSecretSave {
  const byIid = new Map(save.items.map((entry) => [entry.iid, entry]));
  const usedSkills = new Set<V2SkillId>();
  const usedIids = new Set<string>();
  const slots: SkillSecretSlots = [null, null, null];
  let items = save.items;
  for (let index = 0; index < SKILL_SECRET_SLOT_COUNT; index += 1) {
    const iid = presetSlots[index];
    if (typeof iid !== "string" || usedIids.has(iid)) continue;
    const entry = byIid.get(iid);
    if (!entry) continue;
    const skillId = targetSkillOf(entry);
    if (usedSkills.has(skillId)) continue;
    usedSkills.add(skillId);
    usedIids.add(iid);
    slots[index] = iid;
    items = bindItem(items, iid);
  }
  return { ...save, items, slots };
}
