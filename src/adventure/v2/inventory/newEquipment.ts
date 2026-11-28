// 인벤토리의 "새 장비" 판정.
//   장비에는 얻은 시각이 없고 보유 목록이 얻은 순서로 쌓인다. 그래서 분류(무기·갑옷 등)마다
//   "마지막으로 봤을 때 목록 끝에 있던 장비"를 이 기기에 적어 두고, 그 뒤에 놓인 장비를 새 장비로 본다.
//   끝의 한 점만 적으면 그 장비를 팔았을 때 기준을 잃으므로 끝에서 여러 점을 적는다.

import type { V2EquipSlot } from "@/adventure/data/v2/v2Equipment";

export const SEEN_EQUIPMENT_STORAGE_KEY = "v2-inventory-seen-equipment.v1";
/** 분류마다 기준으로 적어 두는 장비 수(목록 끝에서부터). */
export const SEEN_MARKER_SIZE = 30;

const SLOTS: readonly V2EquipSlot[] = ["weapon", "armor", "gloves", "boots", "ring", "necklace"];

/** 분류별 기준. 값이 없는 분류는 아직 한 번도 기준을 잡지 않은 것이다. */
export type SeenEquipmentMarkers = Partial<Record<V2EquipSlot, string[]>>;

type HasIid = { iid: string };

/** 지금 목록을 다 본 것으로 칠 때 적어 둘 기준(목록 끝의 장비들, 얻은 순서 그대로). */
export function seenMarkerFor(instances: readonly HasIid[]): string[] {
  return instances.slice(-SEEN_MARKER_SIZE).map((instance) => instance.iid);
}

/**
 * 기준 뒤에 얻은 장비의 iid.
 * - 기준이 없으면(처음) 새 장비도 없다. 지금 가진 것은 전부 본 것으로 친다.
 * - 기준이 빈 목록이면(봤을 때 그 분류가 비어 있었음) 지금 있는 장비가 모두 새 장비다.
 * - 기준에 적힌 장비가 하나도 남아 있지 않으면 어디까지 봤는지 알 수 없으므로 표시하지 않는다.
 */
export function newEquipmentIids(
  instances: readonly HasIid[],
  marker: readonly string[] | undefined,
): Set<string> {
  if (marker === undefined) return new Set();
  if (marker.length === 0) return new Set(instances.map((instance) => instance.iid));
  const seen = new Set(marker);
  let lastSeenIndex = -1;
  for (let index = instances.length - 1; index >= 0; index -= 1) {
    if (seen.has(instances[index].iid)) {
      lastSeenIndex = index;
      break;
    }
  }
  if (lastSeenIndex < 0) return new Set();
  return new Set(instances.slice(lastSeenIndex + 1).map((instance) => instance.iid));
}

export function parseSeenEquipmentMarkers(raw: string | null): SeenEquipmentMarkers {
  if (!raw) return {};
  try {
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== "object") return {};
    const out: SeenEquipmentMarkers = {};
    for (const slot of SLOTS) {
      const list = (value as Record<string, unknown>)[slot];
      if (!Array.isArray(list)) continue;
      out[slot] = list
        .filter((iid): iid is string => typeof iid === "string" && iid.length > 0)
        .slice(-SEEN_MARKER_SIZE);
    }
    return out;
  } catch {
    return {};
  }
}

export function readSeenEquipmentMarkers(): SeenEquipmentMarkers {
  try {
    return parseSeenEquipmentMarkers(localStorage.getItem(SEEN_EQUIPMENT_STORAGE_KEY));
  } catch {
    return {};
  }
}

export function writeSeenEquipmentMarkers(markers: SeenEquipmentMarkers): void {
  try {
    localStorage.setItem(SEEN_EQUIPMENT_STORAGE_KEY, JSON.stringify(markers));
  } catch {}
}

/** 아직 기준이 없는 분류에 지금 목록을 기준으로 채운다. 채운 것이 있으면 새 객체를, 없으면 받은 것을 그대로 돌려준다. */
export function withMissingSeenMarkers(
  markers: SeenEquipmentMarkers,
  ownedBySlot: Record<V2EquipSlot, readonly HasIid[]>,
): SeenEquipmentMarkers {
  let next = markers;
  for (const slot of SLOTS) {
    if (markers[slot] !== undefined) continue;
    if (next === markers) next = { ...markers };
    next[slot] = seenMarkerFor(ownedBySlot[slot]);
  }
  return next;
}

export const SEEN_EQUIPMENT_SLOTS = SLOTS;
