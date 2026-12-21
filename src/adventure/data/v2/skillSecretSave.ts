// 룬 저장(saves_kv `skill-secrets.v1`). 읽을 때 잘못된 값은 버리거나 범위 안으로 자른다.
import { sanitizeSecretBranchPresets, sanitizeSecretTargets } from "./skillSecretBranch";
import type { UnexploredPoolId } from "./unexploredMonsterPools";
import { UNEXPLORED_PRESET_INDEXES } from "./unexploredState";
import {
  SKILL_SECRET_ITEM_CAP,
  SKILL_SECRET_KINDS,
  SKILL_SECRET_SLOT_COUNT,
  isSkillSecretGrade,
  skillSecretKind,
  type SkillSecretGrade,
  type SkillSecretKind,
  type SkillSecretKindId,
} from "./skillSecrets";

import { SKILL_SECRET_LEGACY_RANGES } from "./skillSecretLegacyRanges";

export const SKILL_SECRETS_SAVE_KEY = "skill-secrets.v1";

export type SkillSecretItem = {
  iid: string;
  kindId: SkillSecretKindId;
  grade: SkillSecretGrade;
  value: number;
  /** 한 번이라도 끼면 true. 묶인 룬은 거래할 수 없다. */
  bound: boolean;
  locked: boolean;
  obtainedAt: string;
  /** false면 룬 화면에 "새로 얻음"으로 보인다. */
  seen: boolean;
};

export type SkillSecretSlots = [string | null, string | null, string | null];

export type SkillSecretSave = {
  items: SkillSecretItem[];
  fragments: number;
  slots: SkillSecretSlots;
  /** 탐색 숙련. 사냥에서 떨어진 룬으로만 오른다(skillSecretMastery.ts). */
  mastery: number;
  /** 탐사망 프리셋마다 찍은 룬 가지 노드(skillSecretBranch.ts). 칸마다 찍은 순서다. */
  branchPresets: string[][];
  /** 표적 지정: 무리 → 대상 ID. 표적 지정 칸을 찍은 무리에서만 쓰인다. */
  targets: Partial<Record<UnexploredPoolId, string>>;
  /** 한 번이라도 얻은 종류(룬 목록 표시용). 종류표 순서다. */
  discovered: SkillSecretKindId[];
};

export function emptySkillSecretSave(): SkillSecretSave {
  return {
    items: [],
    fragments: 0,
    slots: [null, null, null],
    mastery: 0,
    branchPresets: UNEXPLORED_PRESET_INDEXES.map(() => []),
    targets: {},
    discovered: [],
  };
}

/** 얻은 종류를 종류표 순서로 모은다. 지금 가진 룬의 종류도 넣는다. */
export function discoveredSkillSecretKinds(
  known: readonly unknown[],
  items: readonly Pick<SkillSecretItem, "kindId">[],
): SkillSecretKindId[] {
  const found = new Set<string>(items.map((item) => item.kindId));
  for (const entry of known) if (typeof entry === "string") found.add(entry);
  return SKILL_SECRET_KINDS.filter((kind) => found.has(kind.id)).map((kind) => kind.id);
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

/**
 * 저장된 수치를 지금 범위의 수치로 읽는다. 등급 범위를 올리기 전(2026-12-22)에 굴린 수치는 새 범위의 같은 자리로 옮기고,
 * 그 밖에는 범위 안으로 자르기만 한다. 옛 범위가 한 값뿐이던 등급은 가운데로 옮긴다. 옮긴 값은 새 범위 안이라 다시 옮겨지지 않는다.
 */
export function storedSkillSecretValue(
  kind: SkillSecretKind,
  grade: SkillSecretGrade,
  value: number,
): number {
  const legacy = SKILL_SECRET_LEGACY_RANGES[kind.id]?.[grade];
  const [min, max] = kind.ranges[grade];
  if (!legacy || !Number.isFinite(value) || value >= min) return normalizeSkillSecretValue(kind, grade, value);
  const [oldMin, oldMax] = legacy;
  const position = oldMax > oldMin ? (Math.min(oldMax, Math.max(oldMin, value)) - oldMin) / (oldMax - oldMin) : 0.5;
  return normalizeSkillSecretValue(kind, grade, min + position * (max - min));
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
    value: storedSkillSecretValue(kind, record.grade, Number(record.value)),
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
  const masteryRaw = Number(record.mastery);
  const mastery = Number.isFinite(masteryRaw) && masteryRaw > 0 ? Math.floor(masteryRaw) : 0;
  return {
    items,
    fragments,
    slots,
    mastery,
    branchPresets: sanitizeSecretBranchPresets(record.branchPresets, record.branch, mastery),
    targets: sanitizeSecretTargets(record.targets),
    discovered: discoveredSkillSecretKinds(Array.isArray(record.discovered) ? record.discovered : [], items),
  };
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
  return {
    ...save,
    items: [...save.items, ...items],
    discovered: discoveredSkillSecretKinds(save.discovered, items),
  };
}

export function isSkillSecretEquipped(save: SkillSecretSave, iid: string): boolean {
  return save.slots.includes(iid);
}
