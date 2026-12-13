import { describe, expect, it } from "vitest";
import { TITLES } from "@/adventure/data/titles";
import {
  mergeAdventureRewards,
  type AdventureReward,
} from "./adventureRewards";
import {
  SEASON_PASS_MAIN_LEVELS,
  SEASON_PASS_MAX_LEVEL,
  SEASON_PASS_QUEST_XP,
  activateSeasonPassPremium,
  claimSeasonPass,
  creditSeasonPassXp,
  parseSeasonPassSave,
  seasonPassLevel,
  seasonPassNeedsStart,
  seasonPassRewards,
  seasonPassSeasonAt,
  seasonPassSeasonById,
  seasonPassTitleId,
  seasonPassView,
  startSeasonPass,
  type SeasonPassSave,
  type SeasonPassTrack,
} from "./seasonPass";
import {
  REPEAT_QUESTS,
  snapshotOf,
  type RepeatSave,
  type RepeatSignals,
} from "./v2RepeatQuests";

const kst = (text: string) => Date.parse(`${text}+09:00`);
const DAY_MS = 24 * 60 * 60 * 1000;
const S1_START = kst("2026-12-14T00:00:00");
// 첫 시즌만 시작 주를 여유 주로 더해 9주(2027-02-15 0시까지), 그 뒤로는 8주씩.
const S1_END = S1_START + 63 * DAY_MS;
const S2_END = S1_END + 56 * DAY_MS;

const ZERO: RepeatSignals = {
  battleCount: 0,
  fishCaught: 0,
  enhanceAttempts: 0,
  farmHarvests: 0,
  woodcuttingCuts: 0,
  miningSuccesses: 0,
  workshopCrafts: 0,
  arenaTimes: [],
};

function repeatSave(dailyKey: string, weeklyKey: string): RepeatSave {
  const baseline = snapshotOf(ZERO);
  return {
    daily: { key: dailyKey, baseline, claimed: [] },
    weekly: { key: weeklyKey, baseline, claimed: [] },
  };
}

function started(now: number, newbie = false): SeasonPassSave {
  return startSeasonPass({ seasons: [] }, now, newbie);
}

function sum(track: SeasonPassTrack, from: number, to: number) {
  let coins = 0;
  const items: AdventureReward[] = [];
  for (let level = from; level <= to; level += 1) {
    const reward = seasonPassRewards(track, level);
    coins += reward.coins;
    items.push(...reward.items);
  }
  return { coins, items: mergeAdventureRewards(items) };
}

describe("시즌 일정", () => {
  it("첫 시즌은 2026년 12월 14일 0시(한국 시간)에 시작해 여유 주 1주를 더한 9주 동안 이어진다", () => {
    expect(S1_END).toBe(kst("2027-02-15T00:00:00"));
    expect(seasonPassSeasonAt(S1_START - 1)).toBeNull();
    expect(seasonPassSeasonAt(S1_START)).toEqual({
      id: "s1",
      number: 1,
      startsAt: S1_START,
      endsAt: S1_END,
      claimUntil: S1_END + 7 * DAY_MS,
    });
    expect(seasonPassSeasonAt(S1_END - 1)?.id).toBe("s1");
  });

  it("시즌은 쉬는 주 없이 이어진다", () => {
    expect(seasonPassSeasonAt(S1_END)).toMatchObject({
      id: "s2",
      number: 2,
      startsAt: S1_END,
    });
    expect(seasonPassSeasonById("s2")).toEqual(seasonPassSeasonAt(S1_END));
    expect(seasonPassSeasonAt(S1_END)?.endsAt).toBe(S2_END);
    expect(seasonPassSeasonAt(S2_END)).toMatchObject({ id: "s3", startsAt: S2_END, endsAt: S2_END + 56 * DAY_MS });
    expect(seasonPassSeasonAt(S2_END - 1)?.id).toBe("s2");
    expect(seasonPassSeasonById("s0")).toBeNull();
    expect(seasonPassSeasonById("weird")).toBeNull();
  });

  it("시즌 1의 한정 칭호가 칭호 목록에 있다", () => {
    const titleId = seasonPassTitleId("s1");
    expect(titleId).toBe("season_pass_1");
    expect(TITLES[titleId!]).toMatchObject({ name: "첫 시즌의 모험가" });
    expect(seasonPassTitleId("s2")).toBeNull();
  });
});

describe("단계와 보상표", () => {
  it("경험치 100이 1단계이고 75단계에서 멈춘다", () => {
    expect([0, 99, 100, 250, 5000, 7499, 7500, 99999].map(seasonPassLevel)).toEqual([
      0, 0, 1, 2, 50, 74, 75, 75,
    ]);
    expect(SEASON_PASS_MAIN_LEVELS).toBe(50);
    expect(SEASON_PASS_MAX_LEVEL).toBe(75);
  });

  it("기본 줄은 5단계 주기로 돌고 단계마다 주화 20을 준다", () => {
    expect([1, 2, 3, 4, 5, 6].map((level) => seasonPassRewards("basic", level))).toEqual([
      { coins: 20, items: [{ kind: "cash_item", itemId: "enchant_scroll", count: 1 }] },
      { coins: 20, items: [{ kind: "bound_stamina_potion", count: 3 }] },
      { coins: 20, items: [{ kind: "mastery_certificate", count: 50 }] },
      { coins: 20, items: [{ kind: "rune_fragment", count: 10 }] },
      { coins: 20, items: [{ kind: "cash_item", itemId: "emblem_box", count: 1 }] },
      { coins: 20, items: [{ kind: "cash_item", itemId: "enchant_scroll", count: 1 }] },
    ]);
  });

  it("기본 줄 한 시즌 합계는 설계 문서의 값과 같다", () => {
    expect(sum("basic", 1, 50)).toEqual({
      coins: 1000,
      items: [
        { kind: "cash_item", itemId: "enchant_scroll", count: 10 },
        { kind: "bound_stamina_potion", count: 30 },
        { kind: "mastery_certificate", count: 500 },
        { kind: "rune_fragment", count: 100 },
        { kind: "cash_item", itemId: "emblem_box", count: 10 },
      ],
    });
    expect(sum("basic", 51, 75)).toEqual({ coins: 1000, items: [] });
  });

  it("프리미엄 줄은 아이템 한 벌에 재굴림권 둘과 지원 14일, 주화 5,000을 더한다", () => {
    expect(seasonPassRewards("premium", 1)).toEqual({
      coins: 50,
      items: [
        { kind: "cash_item", itemId: "enchant_scroll", count: 1 },
        { kind: "adventure_support_days", days: 7 },
      ],
    });
    expect(seasonPassRewards("premium", 25).items).toEqual([
      { kind: "cash_item", itemId: "quality_reroll_ticket", count: 1 },
    ]);
    expect(seasonPassRewards("premium", 26).items).toEqual([
      { kind: "cash_item", itemId: "enchant_scroll", count: 1 },
      { kind: "adventure_support_days", days: 7 },
    ]);
    expect(seasonPassRewards("premium", 50).items).toEqual([
      { kind: "cash_item", itemId: "quality_reroll_ticket", count: 1 },
    ]);
    expect(sum("premium", 1, 50)).toEqual({
      coins: 2500,
      items: [
        { kind: "cash_item", itemId: "enchant_scroll", count: 10 },
        { kind: "adventure_support_days", days: 14 },
        { kind: "bound_stamina_potion", count: 30 },
        { kind: "mastery_certificate", count: 500 },
        { kind: "rune_fragment", count: 100 },
        { kind: "cash_item", itemId: "emblem_box", count: 8 },
        { kind: "cash_item", itemId: "quality_reroll_ticket", count: 2 },
      ],
    });
    expect(sum("premium", 51, 75)).toEqual({ coins: 2500, items: [] });
  });


  it("모든 단계에서 프리미엄 줄이 기본 줄보다 주화를 더 주고 아이템 수는 적지 않다", () => {
    for (let level = 1; level <= SEASON_PASS_MAX_LEVEL; level += 1) {
      const basic = seasonPassRewards("basic", level);
      const premium = seasonPassRewards("premium", level);
      expect(premium.coins, `${level}단계 주화`).toBeGreaterThan(basic.coins);
      expect(premium.items.length, `${level}단계 아이템`).toBeGreaterThanOrEqual(
        basic.items.length,
      );
    }
  });
  it("신규 줄은 본 구간 단계마다 회복약 2개, 고비마다 숙련 증서 500개를 준다", () => {
    expect(seasonPassRewards("newbie", 4)).toEqual({
      coins: 0,
      items: [{ kind: "bound_stamina_potion", count: 2 }],
    });
    expect(sum("newbie", 1, 50)).toEqual({
      coins: 0,
      items: [
        { kind: "bound_stamina_potion", count: 100 },
        { kind: "mastery_certificate", count: 5000 },
      ],
    });
    expect(seasonPassRewards("newbie", 51)).toEqual({ coins: 0, items: [] });
  });

  it("범위 밖 단계에는 보상이 없다", () => {
    for (const track of ["basic", "premium", "newbie"] as const) {
      expect(seasonPassRewards(track, 0)).toEqual({ coins: 0, items: [] });
      expect(seasonPassRewards(track, 76)).toEqual({ coins: 0, items: [] });
    }
  });

  it("주간 경험치는 전부 1,780, 묶음 목표만 1,060, 가볍게 480이다", () => {
    const daily = REPEAT_QUESTS.filter((quest) => quest.scope === "daily").length;
    const weekly = REPEAT_QUESTS.filter((quest) => quest.scope === "weekly").length;
    const week = (d: number, w: number) =>
      d * 7 * SEASON_PASS_QUEST_XP.daily + w * SEASON_PASS_QUEST_XP.weekly;

    expect([daily, weekly]).toEqual([7, 8]);
    expect(week(daily, weekly)).toBe(1780);
    expect(week(4, 5)).toBe(1060);
    expect(week(2, 2)).toBe(480);
  });
});

describe("경험치 적립", () => {
  const now = kst("2027-01-05T12:00:00");
  const repeat = repeatSave("2027-01-05", "2027-01-04");

  it("시즌을 시작하지 않은 저장에는 넣지 않는다", () => {
    expect(seasonPassNeedsStart({ seasons: [] }, now)).toBe(true);
    expect(seasonPassNeedsStart({ seasons: [] }, S1_START - 1)).toBe(false);
    const result = creditSeasonPassXp({
      save: { seasons: [] },
      repeat,
      signals: { ...ZERO, battleCount: 30 },
      now,
    });
    expect(result).toMatchObject({ gained: 0, changed: false });
  });

  it("일일 퀘스트 하나에 20, 주간 하나에 100을 한 번씩만 넣는다", () => {
    const signals: RepeatSignals = { ...ZERO, battleCount: 30, enhanceAttempts: 5 };

    const first = creditSeasonPassXp({ save: started(now), repeat, signals, now });
    // 사냥 30회(일일), 단조 1회(일일), 단조 5회(주간)
    expect(first.gained).toBe(20 + 20 + 100);
    expect(first.changed).toBe(true);
    expect(first.save.seasons[0]).toMatchObject({
      xp: 140,
      credited: {
        daily: { key: "2027-01-05", ids: ["d_battles", "d_enhance"] },
        weekly: { key: "2027-01-04", ids: ["w_enhance"] },
      },
    });

    const again = creditSeasonPassXp({ save: first.save, repeat, signals, now });
    expect(again).toMatchObject({ gained: 0, changed: false });

    const more = creditSeasonPassXp({
      save: first.save,
      repeat,
      signals: { ...signals, fishCaught: 3 },
      now,
    });
    expect(more.gained).toBe(20);
    expect(more.save.seasons[0].xp).toBe(160);
  });

  it("주기가 넘어가기 전의 저장으로 불러 지난 주기에서 빠진 것을 넣는다", () => {
    const yesterday = repeatSave("2027-01-05", "2027-01-04");
    const first = creditSeasonPassXp({
      save: started(now),
      repeat: yesterday,
      signals: { ...ZERO, battleCount: 30 },
      now,
    });
    const nextDay = kst("2027-01-06T08:00:00");

    // 자정 전에 낚시 3마리를 채웠지만 그 뒤로 서버가 확인하지 못한 경우.
    const late = creditSeasonPassXp({
      save: first.save,
      repeat: yesterday,
      signals: { ...ZERO, battleCount: 30, fishCaught: 3 },
      now: nextDay,
    });
    expect(late.gained).toBe(20);

    // 주기가 넘어간 뒤의 새 일일 주기는 다시 0에서 센다.
    const today: RepeatSave = {
      daily: {
        key: "2027-01-06",
        baseline: { ...yesterday.daily!.baseline, battleCount: 30, fishCaught: 3 },
        claimed: [],
      },
      weekly: yesterday.weekly,
    };
    const fresh = creditSeasonPassXp({
      save: late.save,
      repeat: today,
      signals: { ...ZERO, battleCount: 60, fishCaught: 3 },
      now: nextDay,
    });
    expect(fresh.gained).toBe(20);
    expect(fresh.save.seasons[0].credited.daily).toEqual({
      key: "2027-01-06",
      ids: ["d_battles"],
    });
    expect(fresh.save.seasons[0].xp).toBe(60);
  });

  it("주기가 넘어가며 남긴 완료 목록에서 빠진 경험치를 넣는다", () => {
    // 1월 5일에 전투와 낚시를 채웠지만 그날 퀘스트 화면을 열지 않았다. 6일 새벽 낚시가
    // 주기를 넘기며 완료 목록을 남겼고, 그 뒤 처음으로 패스를 읽는다.
    const nextDay = kst("2027-01-06T08:00:00");
    const rolled: RepeatSave = {
      ...repeatSave("2027-01-06", "2027-01-04"),
      finished: [
        { scope: "daily", key: "2027-01-05", ids: ["d_battles", "d_fish"] },
      ],
    };
    const first = creditSeasonPassXp({
      save: started(now),
      repeat: rolled,
      signals: { ...ZERO, battleCount: 30 },
      now: nextDay,
    });
    // 지난 주기 둘(40) + 오늘 전투(20)
    expect(first.gained).toBe(60);
    expect(first.save.seasons[0].credited.daily).toEqual({
      key: "2027-01-06",
      ids: ["d_battles"],
    });

    // 같은 저장으로 다시 읽어도 지난 주기를 또 넣지 않는다.
    const again = creditSeasonPassXp({
      save: first.save,
      repeat: rolled,
      signals: { ...ZERO, battleCount: 30 },
      now: nextDay,
    });
    expect(again.gained).toBe(0);
    expect(again.changed).toBe(false);
  });

  it("넘어가기 전에 이미 넣은 퀘스트는 남긴 목록에서 빼고 넣는다", () => {
    const seen = creditSeasonPassXp({
      save: started(now),
      repeat: repeatSave("2027-01-05", "2027-01-04"),
      signals: { ...ZERO, battleCount: 30 },
      now,
    });
    expect(seen.gained).toBe(20);

    const result = creditSeasonPassXp({
      save: seen.save,
      repeat: {
        ...repeatSave("2027-01-06", "2027-01-04"),
        finished: [
          { scope: "daily", key: "2027-01-05", ids: ["d_battles", "d_fish"] },
        ],
      },
      signals: ZERO,
      now: kst("2027-01-06T08:00:00"),
    });
    expect(result.gained).toBe(20);
    expect(result.save.seasons[0].xp).toBe(40);
  });

  it("여러 날 읽지 않아 쌓인 목록을 오래된 것부터 한 번씩 넣는다", () => {
    const later = kst("2027-01-12T08:00:00");
    const piled: RepeatSave = {
      ...repeatSave("2027-01-12", "2027-01-11"),
      finished: [
        { scope: "daily", key: "2027-01-09", ids: ["d_fish"] },
        { scope: "daily", key: "2027-01-10", ids: ["d_fish", "d_farm"] },
        { scope: "weekly", key: "2027-01-04", ids: ["w_fish"] },
        { scope: "daily", key: "2027-01-11", ids: ["d_fish"] },
      ],
    };
    const first = creditSeasonPassXp({
      save: started(now),
      repeat: piled,
      signals: ZERO,
      now: later,
    });
    expect(first.gained).toBe(4 * 20 + 100);
    expect(
      creditSeasonPassXp({ save: first.save, repeat: piled, signals: ZERO, now: later }).gained,
    ).toBe(0);
  });

  it("시즌을 시작하기 전에 끝난 주기도 그 시즌 안이면 넣는다", () => {
    // 시즌 둘째 날에 처음 패스를 읽는다. 첫날 채운 퀘스트가 남긴 목록에 있다.
    const second = kst("2026-12-15T09:00:00");
    const result = creditSeasonPassXp({
      save: started(second),
      repeat: {
        ...repeatSave("2026-12-15", "2026-12-14"),
        finished: [
          { scope: "daily", key: "2026-12-13", ids: ["d_battles"] },
          { scope: "weekly", key: "2026-12-07", ids: ["w_battles"] },
          { scope: "daily", key: "2026-12-14", ids: ["d_battles", "d_arena"] },
        ],
      },
      signals: ZERO,
      now: second,
    });
    // 시즌 전(12월 13일, 12월 7일 주)은 빼고 12월 14일 것만.
    expect(result.gained).toBe(40);
  });

  it("시즌 전의 주기는 넣지 않는다", () => {
    const before = kst("2026-12-13T23:00:00");
    const result = creditSeasonPassXp({
      save: { seasons: [] },
      repeat: repeatSave("2026-12-13", "2026-12-07"),
      signals: { ...ZERO, battleCount: 300 },
      now: before,
    });
    expect(result.gained).toBe(0);

    // 시즌 첫날에 확인해도 지난주(시즌 전)의 주간 퀘스트는 들어가지 않는다.
    const firstDay = creditSeasonPassXp({
      save: started(S1_START + 1000),
      repeat: repeatSave("2026-12-13", "2026-12-07"),
      signals: { ...ZERO, battleCount: 300 },
      now: S1_START + 1000,
    });
    expect(firstDay.gained).toBe(0);
  });

  it("시즌 마지막 날의 주기는 그 시즌에, 다음 날의 주기는 새 시즌에 넣는다", () => {
    const lastDay = kst("2027-02-14T22:00:00");
    const s1 = started(lastDay);
    const nextSeason = S1_END + 60_000;
    const both = startSeasonPass(s1, nextSeason, false);
    expect(both.seasons.map((season) => season.seasonId)).toEqual(["s1", "s2"]);

    // 새 시즌 첫 접속 때 지난 시즌 마지막 날의 일일 주기를 확인한다.
    const closing = creditSeasonPassXp({
      save: both,
      repeat: repeatSave("2027-02-14", "2027-02-08"),
      signals: { ...ZERO, battleCount: 30 },
      now: nextSeason,
    });
    expect(closing.save.seasons.map((season) => season.xp)).toEqual([20, 0]);

    const opening = creditSeasonPassXp({
      save: closing.save,
      repeat: repeatSave("2027-02-15", "2027-02-15"),
      signals: { ...ZERO, battleCount: 30 },
      now: nextSeason,
    });
    expect(opening.save.seasons.map((season) => season.xp)).toEqual([20, 20]);
  });

  it("수령 유예가 끝난 시즌에는 넣지 않고 저장에서 뺀다", () => {
    const s1 = started(kst("2027-02-14T22:00:00"));
    const late = S1_END + 7 * DAY_MS;
    const result = creditSeasonPassXp({
      save: startSeasonPass(s1, late, false),
      repeat: repeatSave("2027-02-14", "2027-02-08"),
      signals: { ...ZERO, battleCount: 30 },
      now: late,
    });
    expect(result.gained).toBe(0);
    expect(result.save.seasons.map((season) => season.seasonId)).toEqual(["s2"]);
  });
});

describe("시즌 시작과 신규 줄", () => {
  it("시즌마다 한 번만 시작하고 신규 여부는 바뀌지 않는다", () => {
    const now = kst("2027-01-05T12:00:00");
    const save = startSeasonPass({ seasons: [] }, now, true);
    expect(save.seasons).toEqual([
      {
        seasonId: "s1",
        xp: 0,
        premium: false,
        newbie: true,
        claimed: { basic: 0, premium: 0, newbie: 0 },
        credited: { daily: null, weekly: null },
      },
    ]);
    expect(seasonPassNeedsStart(save, now)).toBe(false);
    expect(startSeasonPass(save, now + DAY_MS, false)).toBe(save);
  });

  it("깨진 저장은 빈 저장으로 읽는다", () => {
    expect(parseSeasonPassSave(null)).toEqual({ seasons: [] });
    expect(parseSeasonPassSave({ seasons: [{ seasonId: 3 }, "x"] })).toEqual({ seasons: [] });
    const save = startSeasonPass({ seasons: [] }, kst("2027-01-05T12:00:00"), true);
    expect(parseSeasonPassSave(JSON.parse(JSON.stringify(save)))).toEqual(save);
  });
});

describe("수령", () => {
  const now = kst("2027-01-20T12:00:00");
  const withXp = (xp: number, patch: Partial<SeasonPassSave["seasons"][number]> = {}) => {
    const save = started(now);
    return { seasons: [{ ...save.seasons[0], xp, ...patch }] };
  };

  it("오른 단계까지 기본 줄을 한 번에 받고 다시 받을 것이 없다", () => {
    const result = claimSeasonPass(withXp(310), now);

    expect(result.grants).toEqual([
      { seasonId: "s1", track: "basic", from: 1, to: 3, ...sum("basic", 1, 3) },
    ]);
    expect(result.save.seasons[0].claimed).toEqual({ basic: 3, premium: 0, newbie: 0 });
    expect(claimSeasonPass(result.save, now).grants).toEqual([]);
  });

  it("프리미엄을 중간에 켜면 지난 단계의 프리미엄 보상을 소급해서 받는다", () => {
    const claimed = claimSeasonPass(withXp(500), now).save;
    const premium = activateSeasonPassPremium(claimed, now);
    if (!premium.ok) throw new Error("프리미엄 켜기 실패");

    const result = claimSeasonPass(premium.save, now);

    expect(result.grants).toEqual([
      { seasonId: "s1", track: "premium", from: 1, to: 5, ...sum("premium", 1, 5) },
    ]);
    expect(result.save.seasons[0].claimed).toEqual({ basic: 5, premium: 5, newbie: 0 });
  });

  it("신규 대상만 신규 줄을 받고 본 구간까지만 받는다", () => {
    expect(
      claimSeasonPass(withXp(200), now).grants.map((grant) => grant.track),
    ).toEqual(["basic"]);

    const result = claimSeasonPass(withXp(5300, { newbie: true }), now);
    expect(result.grants.map((grant) => [grant.track, grant.from, grant.to])).toEqual([
      ["basic", 1, 53],
      ["newbie", 1, 50],
    ]);
    expect(result.save.seasons[0].claimed).toEqual({ basic: 53, premium: 0, newbie: 50 });
  });

  it("시즌이 끝난 뒤 7일 동안 받을 수 있고 그 뒤에는 받을 수 없다", () => {
    const save = withXp(1000);

    const inGrace = claimSeasonPass(save, S1_END + 6 * DAY_MS);
    expect(inGrace.grants.map((grant) => [grant.seasonId, grant.to])).toEqual([["s1", 10]]);

    const expired = claimSeasonPass(save, S1_END + 7 * DAY_MS);
    expect(expired.grants).toEqual([]);
    expect(expired.save.seasons).toEqual([]);
  });
});

describe("프리미엄", () => {
  const now = kst("2027-01-20T12:00:00");

  it("시즌 중에 한 번만 켤 수 있다", () => {
    const first = activateSeasonPassPremium(started(now), now);
    if (!first.ok) throw new Error("프리미엄 켜기 실패");
    expect(first.save.seasons[0].premium).toBe(true);
    expect(activateSeasonPassPremium(first.save, now)).toEqual({
      ok: false,
      error: "already_premium",
    });
  });

  it("시즌 전과 수령 유예 기간에는 켤 수 없다", () => {
    expect(activateSeasonPassPremium({ seasons: [] }, S1_START - 1)).toEqual({
      ok: false,
      error: "no_season",
    });
    // 유예 기간이지만 다음 시즌이 이미 시작했으므로 다음 시즌 것으로 켜진다.
    const s1 = started(now);
    const next = activateSeasonPassPremium(startSeasonPass(s1, S1_END + DAY_MS, false), S1_END + DAY_MS);
    if (!next.ok) throw new Error("다음 시즌 프리미엄 켜기 실패");
    expect(next.save.seasons.map((season) => [season.seasonId, season.premium])).toEqual([
      ["s1", false],
      ["s2", true],
    ]);
  });

  it("이번 시즌을 시작하지 않은 저장에는 켜지 않는다(서버가 먼저 시작시킨다)", () => {
    const result = activateSeasonPassPremium({ seasons: [] }, now);
    expect(result).toEqual({ ok: false, error: "not_started" });
  });
});

describe("화면용 상태", () => {
  it("시즌 전에는 시작 시각만 알려 준다", () => {
    expect(seasonPassView({ seasons: [] }, S1_START - DAY_MS)).toEqual({
      season: null,
      nextStartsAt: S1_START,
      current: null,
      past: [],
    });
  });

  it("단계, 다음 단계까지 경험치, 받을 수 있는 수를 알려 준다", () => {
    const now = kst("2027-01-20T12:00:00");
    const base = started(now, true);
    const save = { seasons: [{ ...base.seasons[0], xp: 260, premium: true }] };

    const view = seasonPassView(save, now);

    expect(view.season).toMatchObject({ id: "s1", number: 1, endsAt: S1_END });
    expect(view.current).toEqual({
      seasonId: "s1",
      xp: 260,
      level: 2,
      xpIntoLevel: 60,
      xpPerLevel: 100,
      premium: true,
      newbie: true,
      claimed: { basic: 0, premium: 0, newbie: 0 },
      claimable: 6,
    });
    expect(view.past).toEqual([]);
  });

  it("끝난 시즌에 받을 것이 남아 있으면 따로 알려 준다", () => {
    const s1 = started(kst("2027-02-10T12:00:00"));
    const now = S1_END + DAY_MS;
    const save = startSeasonPass({ seasons: [{ ...s1.seasons[0], xp: 400 }] }, now, false);

    const view = seasonPassView(save, now);

    expect(view.season?.id).toBe("s2");
    expect(view.current).toMatchObject({ seasonId: "s2", level: 0, claimable: 0 });
    expect(view.past).toEqual([
      { seasonId: "s1", number: 1, claimUntil: S1_END + 7 * DAY_MS, claimable: 4 },
    ]);
  });
});
