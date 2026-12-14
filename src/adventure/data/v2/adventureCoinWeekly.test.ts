import { describe, expect, it } from "vitest";
import {
  WEEKLY_COIN_CONTENTS,
  WEEKLY_PARTICIPATION_MAX,
  pendingWeeklyParticipation,
  weeklyCoinEarnRows,
  weeklyParticipationCoins,
  weeklyRankBonus,
  type WeeklyCoinContent,
  type WeeklyCoinProgress,
} from "./adventureCoinWeekly";

const progress = (
  values: Partial<Record<WeeklyCoinContent, number | [number, number | null]>>,
): WeeklyCoinProgress =>
  Object.fromEntries(
    WEEKLY_COIN_CONTENTS.map((content) => {
      const raw = values[content] ?? 0;
      const [value, rank] = Array.isArray(raw) ? raw : [raw, null];
      return [content, { value, rank }];
    }),
  ) as WeeklyCoinProgress;

const total = (p: WeeklyCoinProgress) =>
  WEEKLY_COIN_CONTENTS.reduce(
    (sum, content) =>
      sum +
      weeklyParticipationCoins(content, p[content].value) +
      weeklyRankBonus(content, p[content].rank),
    0,
  );

describe("참여 보상", () => {
  it.each<[WeeklyCoinContent, number, number]>([
    ["raid", 0, 0],
    ["raid", 1, 200],
    ["raid", 4, 200],
    ["raid", 5, 250],
    ["arena", 4, 0],
    ["arena", 5, 200],
    ["arena", 19, 200],
    ["arena", 20, 250],
    ["tower", 9, 0],
    ["tower", 10, 200],
    ["tower", 49, 200],
    ["tower", 50, 250],
    ["festival", 0, 0],
    ["festival", 1, 200],
    ["festival", 9, 200],
    ["festival", 10, 250],
  ])("%s %d → %d", (content, value, coins) => {
    expect(weeklyParticipationCoins(content, value)).toBe(coins);
  });

  it("네 곳을 다 채우면 1,000이다", () => {
    expect(WEEKLY_PARTICIPATION_MAX).toBe(1000);
    expect(
      WEEKLY_COIN_CONTENTS.reduce(
        (sum, content) => sum + weeklyParticipationCoins(content, 9999),
        0,
      ),
    ).toBe(WEEKLY_PARTICIPATION_MAX);
  });
});

describe("순위 보너스", () => {
  it.each<[WeeklyCoinContent, number | null, number]>([
    ["arena", 1, 250],
    ["arena", 2, 150],
    ["arena", 3, 150],
    ["arena", 4, 100],
    ["arena", 10, 100],
    ["arena", 11, 0],
    ["tower", 1, 250],
    ["tower", 10, 100],
    ["tower", 11, 0],
    ["festival", 1, 250],
    ["festival", 3, 150],
    ["festival", 10, 100],
    ["festival", 11, 50],
    ["festival", 30, 50],
    ["festival", 31, 0],
    ["raid", 1, 150],
    ["raid", 2, 100],
    ["raid", 3, 100],
    ["raid", 4, 50],
    ["raid", 10, 50],
    ["raid", 11, 0],
    ["raid", null, 0],
    ["arena", 0, 0],
  ])("%s %s위 → %d", (content, rank, coins) => {
    expect(weeklyRankBonus(content, rank)).toBe(coins);
  });
});

describe("한 사람이 한 주에 받는 양(설계 문서 2절)", () => {
  it("세 곳을 꾸준히 하면 750", () => {
    expect(total(progress({ raid: 5, arena: 20, tower: 50 }))).toBe(750);
  });
  it("네 곳 모두 최소 기준만 채우면 800", () => {
    expect(total(progress({ raid: 1, arena: 5, tower: 10, festival: 1 }))).toBe(800);
  });
  it("네 곳을 꾸준히 하면 1,000", () => {
    expect(total(progress({ raid: 5, arena: 20, tower: 50, festival: 10 }))).toBe(1000);
  });
  it("네 곳을 꾸준히 하고 두 곳에서 4~10위면 1,200", () => {
    expect(
      total(progress({ raid: 5, arena: [20, 7], tower: [50, 4], festival: 10 })),
    ).toBe(1200);
  });
  it("네 곳 모두 1위면 1,900", () => {
    expect(
      total(progress({ raid: [5, 1], arena: [20, 1], tower: [50, 1], festival: [10, 1] })),
    ).toBe(1900);
  });
});

describe("아직 받지 않은 참여 보상", () => {
  it("채운 단계 가운데 받지 않은 것만 돌려준다", () => {
    const p = progress({ raid: 3, arena: 20, tower: 9 });

    expect(pendingWeeklyParticipation(p, new Set())).toEqual([
      { content: "raid", tier: 1, coins: 200 },
      { content: "arena", tier: 1, coins: 200 },
      { content: "arena", tier: 2, coins: 50 },
    ]);
    expect(pendingWeeklyParticipation(p, new Set(["raid:p1", "arena:p1"]))).toEqual([
      { content: "arena", tier: 2, coins: 50 },
    ]);
    expect(
      pendingWeeklyParticipation(p, new Set(["raid:p1", "arena:p1", "arena:p2"])),
    ).toEqual([]);
  });
});

describe("주화 얻는 곳 줄", () => {
  it("시안의 문구를 숫자에서 만든다", () => {
    const rows = weeklyCoinEarnRows(
      progress({ raid: [3, 4], arena: [3, 12], tower: [52, 14], festival: 0 }),
    );

    expect(rows).toEqual([
      {
        id: "raid",
        title: "길드 토벌전",
        status: "공격 3회 · 길드 4위",
        coins: 200,
        state: "2회 더 공격하면 +50",
        done: false,
      },
      {
        id: "arena",
        title: "아레나",
        status: "랭크전 3판 · 12위",
        coins: 0,
        state: "5판에 200, 20판에 250",
        done: false,
      },
      {
        id: "tower",
        title: "숙련의 탑",
        status: "이번 주 최고 52층 · 14위",
        coins: 250,
        state: "참여 보상 다 채움",
        done: true,
      },
      {
        id: "festival",
        title: "생활 축제",
        status: "납품 0회",
        coins: 0,
        state: "1회에 200, 10회에 250",
        done: false,
      },
    ]);
  });

  it("첫 단계만 채운 곳은 둘째 단계까지 남은 양을 알려 준다", () => {
    const rows = weeklyCoinEarnRows(
      progress({ arena: 5, tower: 10, festival: 4 }),
    );

    expect(rows.map((row) => row.state)).toEqual([
      "1회에 200, 5회에 250",
      "15판 더 하면 +50",
      "50층에 오르면 +50",
      "6회 더 납품하면 +50",
    ]);
    expect(rows[0].status).toBe("공격 0회");
    expect(rows[2].status).toBe("이번 주 최고 10층");
  });

  // 건의 #961: 같은 층이면 전투 시간으로 순위가 갈리므로 내 기록 시간을 함께 보인다.
  it("숙련의 탑은 그 층을 깬 가장 짧은 전투 시간을 함께 보인다", () => {
    const base = progress({ tower: [100, 3] });
    const rows = weeklyCoinEarnRows({ ...base, tower: { ...base.tower, ticks: 1_203 } });
    expect(rows[2].status).toBe("이번 주 최고 100층 · 3위 · 전투 1,203틱");

    const noTime = weeklyCoinEarnRows({ ...base, tower: { ...base.tower, ticks: null } });
    expect(noTime[2].status).toBe("이번 주 최고 100층 · 3위");
  });
});
