import { describe, expect, it } from "vitest";
import {
  V2_EQUIPMENT,
  V2_EQUIP_OPTION_KEYS,
  type V2Equipment,
  type V2EquipRoll,
} from "./v2Equipment";
import {
  equipStatRange,
  rollItemStats,
  rollQualityPct,
} from "./v2EquipVariance";
import {
  qualityRerollTarget,
  rerollEquipQuality,
} from "./qualityReroll";

function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

const ALL = Object.values(V2_EQUIPMENT) as V2Equipment[];
const TOP_TIER = Math.max(...ALL.map((item) => item.tier));
/** 위력과 옵션이 모두 굴려지는 최상위 티어 장비. */
const TOP_ITEMS = ALL.filter(
  (item) =>
    item.tier === TOP_TIER &&
    equipStatRange(item.power, 1) !== null &&
    Object.keys(item.options ?? {}).length > 0,
);
const SAMPLE = TOP_ITEMS[0];

/** 모든 능력치를 굴림 범위의 같은 위치(0~1)에 둔 굴림. */
function rollAt(item: V2Equipment, position: number): V2EquipRoll {
  const at = (base: number) => {
    const range = equipStatRange(base, 1);
    return range ? Math.round(range.lo + (range.hi - range.lo) * position) : base;
  };
  const options: Record<string, number> = {};
  for (const key of V2_EQUIP_OPTION_KEYS) {
    const base = item.options?.[key];
    if (base != null) options[key] = at(base);
  }
  return { power: at(item.power), weight: 0, options };
}

describe("품질 재굴림", () => {
  it("시험에 쓸 최상위 티어 장비가 충분히 있다", () => {
    expect(TOP_ITEMS.length).toBeGreaterThan(20);
  });

  it("가장 낮게 굴려도 지금 품질보다 내려가지 않는다", () => {
    for (const item of TOP_ITEMS.slice(0, 40)) {
      const roll = rollAt(item, 0.5);
      const before = rollQualityPct(item, roll)!;
      const result = rerollEquipQuality(item, roll, () => 0);
      expect(result.ok).toBe(true);
      if (!result.ok) continue;
      expect(result.before).toBe(before);
      expect(result.after).toBeGreaterThanOrEqual(before);
      expect(rollQualityPct(item, result.roll)).toBe(result.after);
    }
  });

  it("각 능력치는 지금 품질 위치 이상에서 나온다", () => {
    const roll = rollAt(SAMPLE, 0.5);
    const before = rollQualityPct(SAMPLE, roll)!;
    const rng = seeded(7);
    for (let i = 0; i < 200; i += 1) {
      const result = rerollEquipQuality(SAMPLE, roll, rng);
      if (!result.ok) throw new Error("unreachable");
      const floorOf = (base: number) => {
        const range = equipStatRange(base, 1)!;
        return Math.ceil(range.lo + ((range.hi - range.lo) * before) / 100);
      };
      expect(result.roll.power).toBeGreaterThanOrEqual(floorOf(SAMPLE.power));
      expect(result.roll.power).toBeLessThanOrEqual(equipStatRange(SAMPLE.power, 1)!.hi);
      for (const key of V2_EQUIP_OPTION_KEYS) {
        const base = SAMPLE.options?.[key];
        if (base == null || equipStatRange(base, 1) === null) continue;
        expect(result.roll.options?.[key]).toBeGreaterThanOrEqual(floorOf(base));
      }
    }
  });

  it("가장 높게 굴리면 품질 100%가 된다", () => {
    const result = rerollEquipQuality(SAMPLE, rollAt(SAMPLE, 0.2), () => 0.999999);
    expect(result).toMatchObject({ ok: true, after: 100 });
  });

  it("결과가 지금보다 낮게 계산되면 지금 굴림을 그대로 둔다", () => {
    // 위력만 최고이고 옵션은 바닥인 장비: 다시 굴리면 위력이 내려갈 수 있다.
    const roll = rollAt(SAMPLE, 0);
    roll.power = equipStatRange(SAMPLE.power, 1)!.hi;
    const before = rollQualityPct(SAMPLE, roll)!;
    const rng = seeded(11);
    for (let i = 0; i < 300; i += 1) {
      const result = rerollEquipQuality(SAMPLE, roll, rng);
      if (!result.ok) throw new Error("unreachable");
      expect(result.after).toBeGreaterThanOrEqual(before);
      if (result.after === before) expect(result.roll).toBe(roll);
    }
  });

  it("품질 100%인 장비에는 쓸 수 없다", () => {
    expect(rerollEquipQuality(SAMPLE, rollAt(SAMPLE, 1), Math.random)).toEqual({
      ok: false,
      error: "max_quality",
    });
  });

  it("굴림이 없거나 변동 능력치가 없는 장비에는 쓸 수 없다", () => {
    expect(rerollEquipQuality(SAMPLE, undefined, Math.random)).toEqual({
      ok: false,
      error: "no_quality",
    });
    // 위력 0에 옵션이 없으면 굴릴 범위가 없다(위력 1은 1~2로 굴려진다).
    const flat: V2Equipment = { ...SAMPLE, power: 0, options: undefined };
    expect(
      rerollEquipQuality(flat, { power: 0, weight: 0 }, Math.random),
    ).toEqual({ ok: false, error: "no_quality" });
  });

  it("폭풍 개량 장비는 개량된 위력대 안에서 굴리고 굴림 밖 값은 그대로 둔다", () => {
    const powerBase = SAMPLE.power * 2;
    const range = equipStatRange(powerBase, 1)!;
    const roll: V2EquipRoll = {
      ...rollAt(SAMPLE, 0.5),
      power: Math.round((range.lo + range.hi) / 2),
      powerBase,
      powerScaleVersion: 1,
      weight: 3,
    };
    const rng = seeded(3);
    for (let i = 0; i < 100; i += 1) {
      const result = rerollEquipQuality(SAMPLE, roll, rng);
      if (!result.ok) throw new Error("unreachable");
      expect(result.roll.powerBase).toBe(powerBase);
      expect(result.roll.powerScaleVersion).toBe(1);
      expect(result.roll.weight).toBe(3);
      expect(result.roll.power).toBeGreaterThanOrEqual(roll.power);
      expect(result.roll.power).toBeLessThanOrEqual(range.hi);
    }
  });

  it("쓸 수 있는지와 지금 품질을 화면용으로 알려 준다", () => {
    expect(qualityRerollTarget(SAMPLE, rollAt(SAMPLE, 0.5))).toEqual({
      usable: true,
      quality: rollQualityPct(SAMPLE, rollAt(SAMPLE, 0.5)),
    });
    expect(qualityRerollTarget(SAMPLE, rollAt(SAMPLE, 1))).toEqual({
      usable: false,
      quality: 100,
      reason: "max_quality",
    });
    expect(qualityRerollTarget(SAMPLE, undefined)).toEqual({
      usable: false,
      quality: null,
      reason: "no_quality",
    });
  });
});

describe("재굴림권 기대치(설계 문서 6절)", () => {
  /** 품질 from인 장비가 target 이상이 될 때까지 쓴 권의 평균. */
  function averageTickets(from: number, target: number): number {
    const rng = seeded(20261213);
    let tickets = 0;
    let runs = 0;
    for (const item of TOP_ITEMS) {
      for (let trial = 0; trial < 40; trial += 1) {
        let roll = rollAt(item, from / 100);
        let used = 0;
        while ((rollQualityPct(item, roll) ?? 100) < target && used < 50) {
          const result = rerollEquipQuality(item, roll, rng);
          if (!result.ok) break;
          roll = result.roll;
          used += 1;
        }
        tickets += used;
        runs += 1;
      }
    }
    return tickets / runs;
  }

  it("품질 50%인 장비는 평균 2장 안쪽에 80%를 넘는다", () => {
    const average = averageTickets(50, 80);
    expect(average).toBeGreaterThan(1.2);
    expect(average).toBeLessThan(2.2);
  });

  it("품질 80%인 장비는 평균 3장 안쪽에 95%를 넘는다", () => {
    const average = averageTickets(80, 95);
    expect(average).toBeGreaterThan(1.2);
    expect(average).toBeLessThan(3);
  });

  it("보통 굴림은 80% 이상이 드물다(재굴림권이 값을 하는 이유)", () => {
    const rng = seeded(5);
    let high = 0;
    let total = 0;
    for (const item of TOP_ITEMS) {
      for (let i = 0; i < 100; i += 1) {
        if ((rollQualityPct(item, rollItemStats(item, rng)) ?? 0) >= 80) high += 1;
        total += 1;
      }
    }
    expect(high / total).toBeLessThan(0.12);
  });
});
