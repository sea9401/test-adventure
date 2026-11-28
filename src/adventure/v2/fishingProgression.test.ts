import { describe, expect, it } from "vitest";
import { MULTTAE_CONDITIONS } from "@/adventure/data/v2/multtae";
import { equippedFishingBonuses } from "@/adventure/data/v2/v2Skills";
import {
  FISHING_LEVEL_CAP,
  FISHING_LURES,
  FISHING_LURE_IDS,
  FISHING_MASTER_LEVEL,
  FISHING_RODS,
  FISHING_ROD_IDS,
  addFishingBonusXp,
  addFishingCatchXp,
  buyFishingLure,
  buyFishingRod,
  emptyFishingProgression,
  equipFishingLure,
  equipFishingRod,
  fishingBonusesFromProgression,
  fishingGearPrice,
  fishingLevelBonuses,
  fishingLevelForXp,
  fishingLevelRewardCoins,
  fishingLevelXpThreshold,
  fishingProgressionView,
  fishingSizeBonusLabels,
  parseFishingProgression,
  parseFishingProgressionWithLevelMigration,
} from "./fishingProgression";

describe("낚시 크기 보정 표시", () => {
  it("모든 어종·희귀 이상·상위 20% 보정의 적용 범위를 구분한다", () => {
    expect(fishingSizeBonusLabels(FISHING_RODS.master_rod.bonuses)).toEqual([
      "모든 어종 크기 +3%",
      "희귀 이상 추가 크기 +5%",
      "상위 20% 굴림 추가 크기 +1%",
    ]);
  });

  it("폭풍 낚싯대에는 모든 어종 기본 크기 보정이 없음을 그대로 표시한다", () => {
    expect(fishingSizeBonusLabels(FISHING_RODS.storm_rod.bonuses)).toEqual([
      "희귀 이상 추가 크기 +3%",
      "상위 20% 굴림 추가 크기 +4%",
    ]);
  });
});

describe("낚시 진행도", () => {
  it("기존 50레벨 기준을 보존하고 100레벨 곡선으로 확장한다", () => {
    expect(fishingLevelXpThreshold(50)).toBe(84_035);
    expect(fishingLevelXpThreshold(100)).toBe(420_175);
    expect(fishingLevelForXp(fishingLevelXpThreshold(75))).toBe(75);
  });

  it("구 50레벨 초과 낚시 XP를 25%만 한 번 환산한다", () => {
    const parsed = parseFishingProgressionWithLevelMigration({
      ...emptyFishingProgression(),
      levelCurveVersion: undefined,
      xp: 999_999,
    });

    expect(parsed.levelCurveMigrated).toBe(true);
    expect(parsed.state.levelCurveVersion).toBe(2);
    expect(parsed.state.xp).toBe(fishingLevelXpThreshold(60));
  });

  it("깨진 저장값은 기본 낚싯대/미끼로 복구한다", () => {
    const parsed = parseFishingProgression({
      xp: 42.9,
      catches: -3,
      ownedRods: ["reed_rod", "ghost_rod", "lacquered_rod"],
      equippedRodId: "ghost_rod",
      ownedLures: ["ghost_lure"],
      equippedLureId: "trophy_lure",
      fishCounts: { carp: 3.8, ghost_fish: 9, trout: -1 },
      claimedGoals: ["g_carp_20", 123, "g_carp_20"],
    });

    expect(parsed.xp).toBe(42);
    expect(parsed.catches).toBe(0);
    expect(parsed.fishCounts).toEqual({ carp: 3 });
    expect(parsed.claimedGoals).toEqual(["g_carp_20"]);
    expect(parsed.ownedRods).toEqual(["reed_rod", "lacquered_rod"]);
    expect(parsed.equippedRodId).toBe("reed_rod");
    expect(parsed.ownedLures).toEqual(["dough_lure"]);
    expect(parsed.equippedLureId).toBe("dough_lure");
  });

  it("성공 어획으로 경험치와 누적 어획을 올린다", () => {
    const result = addFishingCatchXp(emptyFishingProgression(), "carp");
    const view = fishingProgressionView(result.state);

    expect(result.xpGained).toBe(4);
    expect(result.state.catches).toBe(1);
    expect(result.state.fishCounts.carp).toBe(1);
    expect(view.level).toBe(1);
    expect(view.xpIntoLevel).toBe(4);
  });

  it("누적 목표는 어종별 누적 카운트로 완료된다", () => {
    let state = emptyFishingProgression();
    for (let i = 0; i < 25; i += 1) {
      state = addFishingCatchXp(state, "crucian_carp").state;
    }

    const goal = fishingProgressionView(state).goals.find(
      (g) => g.id === "g_crucian_25",
    );
    expect(goal?.progress).toBe(25);
    expect(goal?.claimable).toBe(true);
  });

  it("레벨은 경험치 곡선에 따라 상승하고 100에서 멈춘다", () => {
    expect(fishingLevelForXp(0)).toBe(1);
    expect(fishingLevelForXp(35)).toBe(2);
    expect(fishingLevelForXp(140)).toBe(3);
    expect(fishingLevelForXp(29 * 29 * 35)).toBe(FISHING_MASTER_LEVEL);
    expect(fishingLevelForXp(49 * 49 * 35)).toBe(50);
    expect(fishingLevelForXp(999_999)).toBe(FISHING_LEVEL_CAP);
  });

  it("레벨 보너스는 30 이후 명인 구간에서만 희귀/대물 보정을 작게 더한다", () => {
    expect(fishingLevelBonuses(1)).toEqual({
      waitReductionPct: 0,
      sizeBonusPct: 0,
      rareSizeBonusPct: 0,
      bigCatchSizeBonusPct: 0,
      specialWeightPct: 0,
      tierWeightPct: {},
    });
    expect(fishingLevelBonuses(5).sizeBonusPct).toBe(1);
    expect(fishingLevelBonuses(5).specialWeightPct).toBe(2);
    expect(fishingLevelBonuses(30).sizeBonusPct).toBe(7);
    expect(fishingLevelBonuses(30).specialWeightPct).toBe(14);
    expect(fishingLevelBonuses(30).rareSizeBonusPct).toBe(0);
    expect(fishingLevelBonuses(30).bigCatchSizeBonusPct).toBe(0);
    expect(fishingLevelBonuses(35).sizeBonusPct).toBe(8);
    expect(fishingLevelBonuses(40).rareSizeBonusPct).toBe(1);
    expect(fishingLevelBonuses(50)).toEqual({
      waitReductionPct: 0,
      sizeBonusPct: 9,
      rareSizeBonusPct: 2,
      bigCatchSizeBonusPct: 1,
      specialWeightPct: 24,
      tierWeightPct: {},
    });
  });

  it("100레벨 + 최고 장비 + 낚시 패시브 + 물때 보정 합산도 안전선 안에 둔다", () => {
    let maxProgress = {
      sizeBonusPct: 0,
      rareSizeBonusPct: 0,
      bigCatchSizeBonusPct: 0,
      specialWeightPct: 0,
    };
    for (const rodId of FISHING_ROD_IDS) {
      for (const lureId of FISHING_LURE_IDS) {
        const state = {
          ...emptyFishingProgression(),
          xp: 999_999,
          ownedRods: FISHING_ROD_IDS,
          ownedLures: FISHING_LURE_IDS,
          equippedRodId: rodId,
          equippedLureId: lureId,
        };
        const b = fishingBonusesFromProgression(state);
        maxProgress = {
          sizeBonusPct: Math.max(maxProgress.sizeBonusPct, b.sizeBonusPct),
          rareSizeBonusPct: Math.max(maxProgress.rareSizeBonusPct, b.rareSizeBonusPct),
          bigCatchSizeBonusPct: Math.max(maxProgress.bigCatchSizeBonusPct, b.bigCatchSizeBonusPct),
          specialWeightPct: Math.max(maxProgress.specialWeightPct, b.specialWeightPct),
        };
      }
    }
    const skillBonuses = equippedFishingBonuses([
      "v2c_survivor_baitcraft",
      "v2c_camper_tidereading",
      "v2c_angler_pointreading",
      "v2c_masterangler_bigcatchsense",
      "v2c_fullcatchking_bountyhaul",
      "v2c_seagod_deepcurrent",
    ]);
    const maxMulttae = MULTTAE_CONDITIONS.reduce(
      (acc, c) => ({
        sizeBonusPct: Math.max(acc.sizeBonusPct, c.effect.sizeBonusPct ?? 0),
        rareSizeBonusPct: Math.max(
          acc.rareSizeBonusPct,
          c.effect.rareSizeBonusPct ?? 0,
        ),
        bigCatchSizeBonusPct: Math.max(
          acc.bigCatchSizeBonusPct,
          c.effect.bigCatchSizeBonusPct ?? 0,
        ),
        specialWeightPct: Math.max(
          acc.specialWeightPct,
          c.effect.specialWeightBonusPct ?? 0,
        ),
      }),
      {
        sizeBonusPct: 0,
        rareSizeBonusPct: 0,
        bigCatchSizeBonusPct: 0,
        specialWeightPct: 0,
      },
    );
    const total = {
      sizeBonusPct:
        maxProgress.sizeBonusPct +
        skillBonuses.sizeBonusPct +
        maxMulttae.sizeBonusPct,
      rareSizeBonusPct:
        maxProgress.rareSizeBonusPct +
        skillBonuses.rareSizeBonusPct +
        maxMulttae.rareSizeBonusPct,
      bigCatchSizeBonusPct:
        maxProgress.bigCatchSizeBonusPct +
        skillBonuses.bigCatchSizeBonusPct +
        maxMulttae.bigCatchSizeBonusPct,
      specialWeightPct:
        maxProgress.specialWeightPct +
        skillBonuses.specialWeightPct +
        maxMulttae.specialWeightPct,
    };

    expect(total).toEqual({
      sizeBonusPct: 25,
      rareSizeBonusPct: 22,
      bigCatchSizeBonusPct: 17,
      specialWeightPct: 129,
    });
    expect(total.sizeBonusPct).toBeLessThanOrEqual(25);
    expect(total.rareSizeBonusPct).toBeLessThanOrEqual(22);
    expect(total.bigCatchSizeBonusPct).toBeLessThanOrEqual(17);
    expect(total.specialWeightPct).toBeLessThanOrEqual(129);
  });

  it("레벨업 코인 보상은 2레벨부터 주고 5레벨 단위에서 커진다", () => {
    expect(fishingLevelRewardCoins(1)).toBe(0);
    expect(fishingLevelRewardCoins(2)).toBe(40);
    expect(fishingLevelRewardCoins(5)).toBe(140);
    expect(fishingLevelRewardCoins(10)).toBe(240);
  });

  it("도구 구매는 보유 목록에 추가하고 즉시 장착한다", () => {
    const withRod = buyFishingRod(emptyFishingProgression(), "lacquered_rod");
    const withLure = buyFishingLure(withRod, "trophy_lure");

    expect(withLure.ownedRods).toContain("lacquered_rod");
    expect(withLure.equippedRodId).toBe("lacquered_rod");
    expect(withLure.ownedLures).toContain("trophy_lure");
    expect(withLure.equippedLureId).toBe("trophy_lure");
  });

  it("미보유 도구 장착은 거부하고 보유 도구 보정은 합산한다", () => {
    const base = emptyFishingProgression();
    expect(equipFishingRod(base, "master_rod")).toBeNull();

    const withGear = buyFishingLure(
      buyFishingRod(base, "deepcurrent_rod"),
      "tide_lure",
    );
    const equipped = equipFishingLure(withGear, "tide_lure");
    expect(equipped).not.toBeNull();

    const bonuses = fishingBonusesFromProgression(equipped ?? withGear);
    const view = fishingProgressionView(equipped ?? withGear);
    expect(view.levelBonuses).toEqual(fishingLevelBonuses(view.level));
    expect(bonuses.waitReductionPct).toBe(
      FISHING_RODS.deepcurrent_rod.bonuses.waitReductionPct,
    );
    expect(bonuses.specialWeightPct).toBe(
      FISHING_LURES.tide_lure.bonuses.specialWeightPct,
    );
    expect(bonuses.sizeBonusPct).toBe(
      FISHING_LURES.tide_lure.bonuses.sizeBonusPct,
    );
  });

  it("등급 보정 미끼는 티어별 출현 가중치를 장착 총합에 더한다", () => {
    const withDaily = buyFishingLure(emptyFishingProgression(), "daily_bait");
    const dailyBonuses = fishingBonusesFromProgression(withDaily);
    expect(dailyBonuses.tierWeightPct.common).toBe(70);
    expect(dailyBonuses.tierWeightPct.uncommon).toBe(45);
    expect(dailyBonuses.tierWeightPct.epic).toBe(-35);

    const withRare = buyFishingLure(withDaily, "rare_lure");
    const rareBonuses = fishingBonusesFromProgression(withRare);
    expect(rareBonuses.tierWeightPct.rare).toBe(70);
    expect(rareBonuses.tierWeightPct.common).toBe(-25);
  });

  it("상점 도구 가격 조회는 등재 id만 허용한다", () => {
    expect(fishingGearPrice("rod", "lacquered_rod")).toBe(1200);
    expect(fishingGearPrice("rod", "storm_rod")).toBe(9000);
    expect(fishingGearPrice("lure", "daily_bait")).toBe(900);
    expect(fishingGearPrice("lure", "trophy_lure")).toBe(1800);
    expect(fishingGearPrice("lure", "rare_lure")).toBe(2200);
    expect(fishingGearPrice("lure", "prism_lure")).toBe(5000);
    expect(fishingGearPrice("rod", "ghost_rod")).toBeNull();
  });
});

describe("addFishingBonusXp — 어획 수를 올리지 않는 경험치", () => {
  it("경험치만 더하고 어획 수와 어종별 마릿수는 그대로 둔다", () => {
    const before = { ...emptyFishingProgression(), catches: 7, fishCounts: { carp: 3 } };
    const r = addFishingBonusXp(before, 215);
    expect(r.xpGained).toBe(215);
    expect(r.state.xp).toBe(215);
    expect(r.state.catches).toBe(7);
    expect(r.state.fishCounts).toEqual({ carp: 3 });
    expect(r.levelBefore).toBe(1);
    expect(r.levelAfter).toBe(fishingLevelForXp(215));
    expect(r.levelAfter).toBeGreaterThan(1);
  });

  it("최고 레벨에서는 더 오르지 않는다", () => {
    const capXp = fishingLevelXpThreshold(FISHING_LEVEL_CAP);
    const r = addFishingBonusXp({ ...emptyFishingProgression(), xp: capXp }, 500);
    expect(r.xpGained).toBe(0);
    expect(r.state.xp).toBe(capXp);
    expect(r.levelAfter).toBe(FISHING_LEVEL_CAP);
  });

  it("0 이하의 경험치는 상태를 바꾸지 않는다", () => {
    const before = emptyFishingProgression();
    expect(addFishingBonusXp(before, 0).state.xp).toBe(0);
    expect(addFishingBonusXp(before, -9).xpGained).toBe(0);
  });
});
