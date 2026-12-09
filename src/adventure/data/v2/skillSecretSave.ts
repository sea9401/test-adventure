// 비결 저장(saves_kv `skill-secrets.v1`). 읽을 때 잘못된 값은 버리거나 범위 안으로 자른다.
import {
  SKILL_SECRET_ITEM_CAP,
  SKILL_SECRET_SLOT_COUNT,
  isSkillSecretGrade,
  skillSecretKind,
  type SkillSecretGrade,
  type SkillSecretKind,
  type SkillSecretKindId,
} from "./skillSecrets";

export const SKILL_SECRETS_SAVE_KEY = "skill-secrets.v1";

export type SkillSecretItem = {
  iid: string;
  kindId: SkillSecretKindId;
  grade: SkillSecretGrade;
  value: number;
  /** 한 번이라도 끼면 true. 묶인 비결은 거래할 수 없다. */
  bound: boolean;
  locked: boolean;
  obtainedAt: string;
  /** false면 비결 화면에 "새로 얻음"으로 보인다. */
  seen: boolean;
};

export type SkillSecretSlots = [string | null, string | null, string | null];

export type SkillSecretSave = {
  items: SkillSecretItem[];
  fragments: number;
  slots: SkillSecretSlots;
};

export function emptySkillSecretSave(): SkillSecretSave {
  return { items: [], fragments: 0, slots: [null, null, null] };
}

/** 그 종류·등급 범위 안으로 자르고 단위(정수 또는 소수 첫째 자리)에 맞춘다. */
export function normalizeSkillSecretValue(
  kind: SkillSecretKind,
  grade: SkillSecretGrade,
  value: number,
): number {
  const [min, max] = kind.ranges[grade];
  const finite = Number.isFinite(value) ? value : min;
  const clamped = Math.min(max, Math.max(min, finite));
  return kind.step === 1 ? Math.round(clamped) : Math.round(clamped * 10) / 10;
}

function parseItem(raw: unknown): SkillSecretItem | null {
  if (!raw || typeof raw !== "object") return null;
  const record = raw as Record<string, unknown>;
  if (typeof record.iid !== "string" || record.iid.length === 0) return null;
  const kind = typeof record.kindId === "string" ? skillSecretKind(record.kindId) : undefined;
  if (!kind || !isSkillSecretGrade(record.grade)) return null;
  return {
    iid: record.iid,
    kindId: kind.id,
    grade: record.grade,
    value: normalizeSkillSecretValue(kind, record.grade, Number(record.value)),
    bound: record.bound === true,
    locked: record.locked === true,
    obtainedAt: typeof record.obtainedAt === "string" ? record.obtainedAt : "",
    seen: record.seen !== false,
  };
}

export function parseSkillSecretSave(raw: unknown): SkillSecretSave {
  const record = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const items: SkillSecretItem[] = [];
  const seenIids = new Set<string>();
  for (const entry of Array.isArray(record.items) ? record.items : []) {
    const parsed = parseItem(entry);
    if (!parsed || seenIids.has(parsed.iid)) continue;
    seenIids.add(parsed.iid);
    items.push(parsed);
  }
  const fragmentsRaw = Number(record.fragments);
  const fragments =
    Number.isFinite(fragmentsRaw) && fragmentsRaw > 0 ? Math.floor(fragmentsRaw) : 0;
  const rawSlots = Array.isArray(record.slots) ? record.slots : [];
  const slots: SkillSecretSlots = [null, null, null];
  const usedIids = new Set<string>();
  for (let index = 0; index < SKILL_SECRET_SLOT_COUNT; index += 1) {
    const iid = rawSlots[index];
    if (typeof iid !== "string" || !seenIids.has(iid) || usedIids.has(iid)) continue;
    usedIids.add(iid);
    slots[index] = iid;
  }
  return { items, fragments, slots };
}

export function skillSecretCapReached(save: SkillSecretSave): boolean {
  return save.items.length >= SKILL_SECRET_ITEM_CAP;
}

/** 사냥 드롭용. 보유 한도와 상관없이 더한다. */
export function addSkillSecretItems(
  save: SkillSecretSave,
  items: readonly SkillSecretItem[],
): SkillSecretSave {
  if (items.length === 0) return save;
  return { ...save, items: [...save.items, ...items] };
}

export function isSkillSecretEquipped(save: SkillSecretSave, iid: string): boolean {
  return save.slots.includes(iid);
}
