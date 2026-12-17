import { describe, expect, it } from "vitest";
import { COOP_BOSSES } from "./coopBosses";
import {
  LEGACY_MONTHLY_ATTENDANCE_REWARDS,
  MONTHLY_ATTENDANCE_REWARDS,
  NOVEMBER_2026_ATTENDANCE_REWARDS,
  monthlyAttendanceRewardsForMonth,
  monthlyAttendanceRewardLabel,
  monthlyAttendanceState,
  monthlyAttendanceStatus,
  type MonthlyAttendanceReward,
} from "./monthlyAttendance";
import { TORN_MAP_FRAGMENT_COMBINE_COST } from "./scavengedCrafting";

describe("월간 출석 (2026년 10월까지)", () => {
  it("1일차 보상은 월간 모험 지원권 15일이다", () => {
    expect(LEGACY_MONTHLY_ATTENDANCE_REWARDS).toHaveLength(28);
    expect(LEGACY_MONTHLY_ATTENDANCE_REWARDS[0]).toEqual({
      kind: "adventure_support",
      days: 15,
    });
  });

  it("강화석 없이 탐험 재화와 이정표 보상으로 28일 보상판을 구성한다", () => {
    expect(LEGACY_MONTHLY_ATTENDANCE_REWARDS).toHaveLength(28);
    const rewardKinds = LEGACY_MONTHLY_ATTENDANCE_REWARDS.map(
      (reward) => reward.kind,
    );
    for (const forbiddenKind of [
      "enhancement_stone",
      "enhancement_stone_bundle",
      "gold",
      "sp_fruit",
    ]) {
      expect(rewardKinds).not.toContain(forbiddenKind);
    }
    expect(
      [2, 6, 8, 11, 15, 17, 19, 22, 24, 26].map(
        (day) => LEGACY_MONTHLY_ATTENDANCE_REWARDS[day - 1],
      ),
    ).toEqual([
      { kind: "torn_map_fragment", count: 2 },
      { kind: "coop_coin", count: 20 },
      { kind: "boss_summon_scroll", count: 2 },
      { kind: "torn_map_fragment", count: 3 },
      { kind: "coop_coin", count: 25 },
      { kind: "boss_summon_scroll", count: 2 },
      { kind: "torn_map_fragment", count: 5 },
      { kind: "coop_coin", count: 35 },
      { kind: "boss_summon_scroll", count: 3 },
      { kind: "coop_coin", count: 40 },
    ]);
    expect(LEGACY_MONTHLY_ATTENDANCE_REWARDS[13]).toEqual({
      kind: "adventure_support",
      days: 7,
      cosmeticBox: "chat_badge_box",
    });
    expect(LEGACY_MONTHLY_ATTENDANCE_REWARDS[20]).toEqual({
      kind: "mastery_certificate",
      count: 300,
      adventureSupportDays: 7,
    });
    expect(monthlyAttendanceRewardLabel(LEGACY_MONTHLY_ATTENDANCE_REWARDS[20])).toBe(
      "숙련의 증표 300개 · 월간 모험 지원권 7일",
    );
    expect(LEGACY_MONTHLY_ATTENDANCE_REWARDS[27]).toEqual({
      kind: "mastery_certificate",
      count: 500,
      cosmeticBox: "profile_border_box",
    });
  });

  it("월간 합계는 지원권 29일과 탐험 재화 완결 수량을 지급한다", () => {
    const totals = {
      adventureSupportDays: 0,
      staminaPotions: 0,
      masteryCertificates: 0,
      bossSummonScrolls: 0,
      tornMapFragments: 0,
      coopCoins: 0,
    };

    for (const reward of LEGACY_MONTHLY_ATTENDANCE_REWARDS) {
      if (reward.kind === "adventure_support") {
        totals.adventureSupportDays += reward.days;
      }
      if ("adventureSupportDays" in reward) {
        totals.adventureSupportDays += reward.adventureSupportDays;
      }
      if (reward.kind === "stamina_potion") {
        totals.staminaPotions += reward.count;
      } else if (reward.kind === "mastery_certificate") {
        totals.masteryCertificates += reward.count;
      } else if (reward.kind === "boss_summon_scroll") {
        totals.bossSummonScrolls += reward.count;
      } else if (reward.kind === "torn_map_fragment") {
        totals.tornMapFragments += reward.count;
      } else if (reward.kind === "coop_coin") {
        totals.coopCoins += reward.count;
      }
    }

    expect(totals).toEqual({
      adventureSupportDays: 29,
      staminaPotions: 29,
      masteryCertificates: 800,
      bossSummonScrolls: 7,
      tornMapFragments: 10,
      coopCoins: 120,
    });
  });

  it("7·14·28일차에 닉네임·배지·프로필 꾸미기 상자를 추가한다", () => {
    expect(LEGACY_MONTHLY_ATTENDANCE_REWARDS[6].cosmeticBox).toBe(
      "chroma_name_box",
    );
    expect(LEGACY_MONTHLY_ATTENDANCE_REWARDS[13].cosmeticBox).toBe(
      "chat_badge_box",
    );
    expect(LEGACY_MONTHLY_ATTENDANCE_REWARDS[27].cosmeticBox).toBe(
      "profile_border_box",
    );
    expect(monthlyAttendanceRewardLabel(LEGACY_MONTHLY_ATTENDANCE_REWARDS[27])).toBe(
      "숙련의 증표 500개 · 프로필 꾸미기 상자",
    );
  });

  it("스태미나 회복약은 한 번에 2개 이상, 한 달에 총 29개 지급한다", () => {
    const potionRewards = LEGACY_MONTHLY_ATTENDANCE_REWARDS.filter(
      (reward) => reward.kind === "stamina_potion",
    );

    expect(potionRewards.every((reward) => reward.count >= 2)).toBe(true);
    expect(
      potionRewards.reduce((total, reward) => total + reward.count, 0),
    ).toBe(29);
  });

  it("같은 달에는 빠진 날이 있어도 누적 출석을 유지한다", () => {
    const now = new Date("2026-07-20T03:00:00Z");
    const status = monthlyAttendanceStatus(
      {
        monthKey: "2026-07",
        claimedDayKeys: ["2026-07-02", "2026-07-10"],
      },
      now,
    );

    expect(status.claimedCount).toBe(2);
    expect(status.nextDay).toBe(3);
    expect(status.canClaim).toBe(true);
  });

  it("KST 기준 월이 바뀌면 새 출석판으로 초기화한다", () => {
    const before = new Date("2026-07-31T14:59:59Z");
    const after = new Date("2026-07-31T15:00:00Z");
    const saved = {
      monthKey: "2026-07",
      claimedDayKeys: ["2026-07-31"],
    };

    expect(monthlyAttendanceState(saved, before).claimedDayKeys).toHaveLength(1);
    expect(monthlyAttendanceState(saved, after)).toEqual({
      monthKey: "2026-08",
      claimedDayKeys: [],
    });
  });

  it("같은 KST 날짜에는 두 번 받을 수 없다", () => {
    const now = new Date("2026-07-20T03:00:00Z");
    const status = monthlyAttendanceStatus(
      {
        monthKey: "2026-07",
        claimedDayKeys: ["2026-07-20"],
      },
      now,
    );

    expect(status.claimedToday).toBe(true);
    expect(status.canClaim).toBe(false);
  });
});

describe("월간 출석 (2026년 11~12월)", () => {
  it("10월까지는 기존 출석판, 11~12월은 마법부여서 3장 출석판을 쓴다", () => {
    expect(monthlyAttendanceRewardsForMonth("2026-10")).toBe(
      LEGACY_MONTHLY_ATTENDANCE_REWARDS,
    );
    expect(monthlyAttendanceRewardsForMonth("2026-11")).toBe(
      NOVEMBER_2026_ATTENDANCE_REWARDS,
    );
    expect(monthlyAttendanceRewardsForMonth("2026-12")).toBe(
      NOVEMBER_2026_ATTENDANCE_REWARDS,
    );
  });

  it("월간 모험 지원권과 꾸미기 상자를 지급하지 않는다", () => {
    expect(NOVEMBER_2026_ATTENDANCE_REWARDS).toHaveLength(28);
    for (const reward of NOVEMBER_2026_ATTENDANCE_REWARDS) {
      expect(reward.kind).not.toBe("adventure_support");
      expect(reward).not.toHaveProperty("adventureSupportDays");
      expect(reward).not.toHaveProperty("cosmeticBox");
    }
  });

  it("특수 보상 칸에 마법부여서와 문장 상자를 배치한다", () => {
    const day = (n: number) => NOVEMBER_2026_ATTENDANCE_REWARDS[n - 1];
    expect(day(1)).toEqual({ kind: "enchant_scroll", count: 1 });
    expect(day(7)).toEqual({ kind: "stamina_potion", count: 2, emblemBoxes: 1 });
    expect(day(14)).toEqual({ kind: "enchant_scroll", count: 1 });
    expect(day(21)).toEqual({ kind: "mastery_certificate", count: 300 });
    expect(day(28)).toEqual({
      kind: "mastery_certificate",
      count: 500,
      enchantScrolls: 1,
      emblemBoxes: 1,
    });
  });

  it("나머지 칸은 기존 출석판과 같다", () => {
    for (let index = 0; index < 28; index += 1) {
      if ([0, 6, 13, 20, 27].includes(index)) continue;
      expect(NOVEMBER_2026_ATTENDANCE_REWARDS[index]).toEqual(
        LEGACY_MONTHLY_ATTENDANCE_REWARDS[index],
      );
    }
  });

  it("한 달에 마법부여서 3장과 문장 상자 2개를 지급한다", () => {
    let enchantScrolls = 0;
    let emblemBoxes = 0;
    for (const reward of NOVEMBER_2026_ATTENDANCE_REWARDS) {
      if (reward.kind === "enchant_scroll") enchantScrolls += reward.count;
      enchantScrolls += reward.enchantScrolls ?? 0;
      emblemBoxes += reward.emblemBoxes ?? 0;
    }
    expect({ enchantScrolls, emblemBoxes }).toEqual({
      enchantScrolls: 3,
      emblemBoxes: 2,
    });
  });

  it("보상 이름에 마법부여서와 문장 상자를 함께 표시한다", () => {
    expect(monthlyAttendanceRewardLabel(NOVEMBER_2026_ATTENDANCE_REWARDS[0])).toBe(
      "마법부여서 1장",
    );
    expect(monthlyAttendanceRewardLabel(NOVEMBER_2026_ATTENDANCE_REWARDS[6])).toBe(
      "스태미나 회복약 2개 · 문장 상자 1개",
    );
    expect(monthlyAttendanceRewardLabel(NOVEMBER_2026_ATTENDANCE_REWARDS[27])).toBe(
      "숙련의 증표 500개 · 마법부여서 1장 · 문장 상자 1개",
    );
  });
});

describe("월간 출석 (2027년 1월부터)", () => {
  it("2027년 1월부터는 마법부여서를 늘린 출석판을 쓴다", () => {
    expect(monthlyAttendanceRewardsForMonth("2027-01")).toBe(
      MONTHLY_ATTENDANCE_REWARDS,
    );
    expect(monthlyAttendanceRewardsForMonth("2027-03")).toBe(
      MONTHLY_ATTENDANCE_REWARDS,
    );
  });

  it("7일마다 마법부여서를 준다", () => {
    const day = (n: number) => MONTHLY_ATTENDANCE_REWARDS[n - 1];
    expect(day(1)).toEqual({ kind: "enchant_scroll", count: 2 });
    expect(day(7)).toEqual({
      kind: "stamina_potion",
      count: 2,
      enchantScrolls: 1,
      emblemBoxes: 1,
    });
    expect(day(14)).toEqual({ kind: "enchant_scroll", count: 2 });
    expect(day(21)).toEqual({
      kind: "mastery_certificate",
      count: 300,
      enchantScrolls: 1,
    });
    expect(day(28)).toEqual({
      kind: "mastery_certificate",
      count: 500,
      enchantScrolls: 2,
      emblemBoxes: 1,
    });
  });

  it("소환서는 받을 때마다 협동 보스 하나를 부를 만큼, 지도 조각은 희귀 지도 한 장 분량을 준다", () => {
    const day = (n: number) => MONTHLY_ATTENDANCE_REWARDS[n - 1];
    const scrollCost = (kind: keyof typeof COOP_BOSSES) =>
      COOP_BOSSES[kind].scrollCost;
    expect([day(8), day(17), day(24)]).toEqual([
      { kind: "boss_summon_scroll", count: scrollCost("mountain_chief") },
      { kind: "boss_summon_scroll", count: scrollCost("canyon_predator") },
      { kind: "boss_summon_scroll", count: scrollCost("lake_sovereign") },
    ]);
    for (const n of [2, 11, 19]) {
      expect(day(n)).toEqual({
        kind: "torn_map_fragment",
        count: TORN_MAP_FRAGMENT_COMBINE_COST,
      });
    }
  });

  it("한 달에 소환서 45장, 지도 조각 30개, 스태미나 회복약 29개를 지급한다", () => {
    const total = (kind: MonthlyAttendanceReward["kind"]) =>
      MONTHLY_ATTENDANCE_REWARDS.reduce(
        (sum, reward) =>
          reward.kind === kind && "count" in reward ? sum + reward.count : sum,
        0,
      );
    expect({
      bossSummonScrolls: total("boss_summon_scroll"),
      tornMapFragments: total("torn_map_fragment"),
      staminaPotions: total("stamina_potion"),
    }).toEqual({
      bossSummonScrolls: 45,
      tornMapFragments: 30,
      staminaPotions: 29,
    });
  });

  it("나머지 칸은 2026년 11월 출석판과 같다", () => {
    expect(MONTHLY_ATTENDANCE_REWARDS).toHaveLength(28);
    for (let index = 0; index < 28; index += 1) {
      if ([0, 1, 6, 7, 10, 13, 16, 18, 20, 23, 27].includes(index)) continue;
      expect(MONTHLY_ATTENDANCE_REWARDS[index]).toEqual(
        NOVEMBER_2026_ATTENDANCE_REWARDS[index],
      );
    }
  });

  it("한 달에 마법부여서 8장과 문장 상자 2개를 지급한다", () => {
    let enchantScrolls = 0;
    let emblemBoxes = 0;
    for (const reward of MONTHLY_ATTENDANCE_REWARDS) {
      if (reward.kind === "enchant_scroll") enchantScrolls += reward.count;
      enchantScrolls += reward.enchantScrolls ?? 0;
      emblemBoxes += reward.emblemBoxes ?? 0;
    }
    expect({ enchantScrolls, emblemBoxes }).toEqual({
      enchantScrolls: 8,
      emblemBoxes: 2,
    });
  });

  it("보상 이름에 늘어난 마법부여서 수량을 표시한다", () => {
    expect(monthlyAttendanceRewardLabel(MONTHLY_ATTENDANCE_REWARDS[0])).toBe(
      "마법부여서 2장",
    );
    expect(monthlyAttendanceRewardLabel(MONTHLY_ATTENDANCE_REWARDS[6])).toBe(
      "스태미나 회복약 2개 · 마법부여서 1장 · 문장 상자 1개",
    );
    expect(monthlyAttendanceRewardLabel(MONTHLY_ATTENDANCE_REWARDS[20])).toBe(
      "숙련의 증표 300개 · 마법부여서 1장",
    );
    expect(monthlyAttendanceRewardLabel(MONTHLY_ATTENDANCE_REWARDS[27])).toBe(
      "숙련의 증표 500개 · 마법부여서 2장 · 문장 상자 1개",
    );
  });
});
