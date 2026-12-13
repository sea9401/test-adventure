import type { V2Equipment, V2EquipRoll } from "./v2Equipment";
import { rollItemStats, rollQualityPct } from "./v2EquipVariance";

// 품질 재굴림권 — 장비 하나의 굴림을 지금 품질 이상에서 다시 굴린다.
//
// 위력과 옵션을 각각 "지금 품질 위치부터 최고값" 사이에서 굴린다(드랍의 품질 하한 굴림과 같은
// 함수에 지금 품질을 하한으로 넣는다). 쓸 때마다 품질이 내려가지 않고, 100%까지 남은 거리가
// 평균 절반씩 줄어든다. 꺼져 있는 대장간 재련(무조건 덮어씀)과는 별개다.

export type QualityRerollError = "no_quality" | "max_quality";

export type QualityRerollResult =
  | { ok: true; roll: V2EquipRoll; before: number; after: number }
  | { ok: false; error: QualityRerollError };

/**
 * 굴림을 지금 품질 이상에서 다시 굴린다. 품질을 매길 수 없는 장비(굴림이 없거나 변동 능력치가
 * 없음)와 품질 100%인 장비는 거절한다. 반올림 때문에 결과 품질이 지금보다 낮게 나오면 지금
 * 굴림을 그대로 돌려준다. 폭풍 개량 위력대, 위력 보정 버전 같은 굴림 밖 값은 건드리지 않는다.
 */
export function rerollEquipQuality(
  item: V2Equipment,
  roll: V2EquipRoll | undefined,
  rng: () => number,
): QualityRerollResult {
  const before = rollQualityPct(item, roll);
  if (!roll || before === null) return { ok: false, error: "no_quality" };
  if (before >= 100) return { ok: false, error: "max_quality" };

  // 폭풍 개량 장비의 위력은 개량된 위력대(powerBase) 안에서 굴린다.
  const band = roll.powerBase != null ? { ...item, power: roll.powerBase } : item;
  const fresh = rollItemStats(band, rng, { minimumQualityPct: before });
  const next: V2EquipRoll = {
    ...roll,
    power: fresh.power,
    ...(fresh.options ? { options: fresh.options } : {}),
  };
  const after = rollQualityPct(item, next);
  if (after === null || after <= before) {
    return { ok: true, roll, before, after: before };
  }
  return { ok: true, roll: next, before, after };
}

/** 화면에서 재굴림권을 쓸 수 있는 장비인지와 지금 품질. */
export function qualityRerollTarget(
  item: V2Equipment,
  roll: V2EquipRoll | undefined,
):
  | { usable: true; quality: number }
  | { usable: false; quality: number | null; reason: QualityRerollError } {
  const quality = rollQualityPct(item, roll);
  if (!roll || quality === null) {
    return { usable: false, quality: null, reason: "no_quality" };
  }
  if (quality >= 100) return { usable: false, quality, reason: "max_quality" };
  return { usable: true, quality };
}
