import { describe, expect, it } from "vitest";
import {
  ADVENTURE_COIN_FIXED_GOODS,
  ADVENTURE_COIN_SHOP_REFRESH_COSTS,
} from "./adventureCoinShop";
import {
  WEEKLY_COIN_CONTENTS,
  WEEKLY_PARTICIPATION_MAX,
  WEEKLY_RANK_BONUS,
} from "./adventureCoinWeekly";
import {
  ADVENTURE_COIN_PRODUCT_IDS,
  MUSEUN_CASH_ITEMS,
  QUALITY_REROLL_TICKET_ITEM_ID,
  SEASON_PASS_PREMIUM_PRICE,
} from "./museunCashItems";
import {
  SEASON_PASS_MAX_LEVEL,
  SEASON_PASS_WEEKS,
  seasonPassRewards,
  type SeasonPassTrack,
} from "./seasonPass";

// 설계 문서 5절의 격차 표를 값이 바뀔 때마다 다시 확인한다.
//   결제자가 어느 정도 앞서가도 되지만 너무 나가지는 않게(오너 결정 2026-12-13).

function trackCoins(track: SeasonPassTrack): number {
  let coins = 0;
  for (let level = 1; level <= SEASON_PASS_MAX_LEVEL; level += 1) {
    coins += seasonPassRewards(track, level).coins;
  }
  return coins;
}

function trackItemCount(track: SeasonPassTrack, itemId: string): number {
  let count = 0;
  for (let level = 1; level <= SEASON_PASS_MAX_LEVEL; level += 1) {
    for (const reward of seasonPassRewards(track, level).items) {
      if (reward.kind === "cash_item" && reward.itemId === itemId) count += reward.count;
    }
  }
  return count;
}

/** 꾸준히 하는 무과금 계정이 한 시즌에 버는 주화: 패스 기본 줄 + 주간 참여 보상. */
const FREE_SEASON = trackCoins("basic") + WEEKLY_PARTICIPATION_MAX * SEASON_PASS_WEEKS;
const PREMIUM_SEASON = FREE_SEASON + trackCoins("premium");
/** 한 시즌(8주, 두 달) 동안 매달 가장 큰 주화 상품을 하나씩 산 계정. */
const LARGEST_COIN_PRODUCT = Math.max(
  ...ADVENTURE_COIN_PRODUCT_IDS.map((id) => MUSEUN_CASH_ITEMS[id].effect.coins),
);
const PAYER_SEASON = PREMIUM_SEASON + LARGEST_COIN_PRODUCT * 2;

describe("시즌 패스·주화 격차(설계 5절)", () => {
  it("무과금으로 꾸준히 하면 한 시즌에 13,000주화를 번다", () => {
    expect(trackCoins("basic")).toBe(5000);
    expect(WEEKLY_PARTICIPATION_MAX).toBe(1000);
    expect(FREE_SEASON).toBe(13_000);
  });

  it("프리미엄 패스만 사면 무과금의 1.2배 안쪽이다", () => {
    expect(trackCoins("premium")).toBe(2000);
    expect(PREMIUM_SEASON).toBe(15_000);
    expect(PREMIUM_SEASON / FREE_SEASON).toBeLessThan(1.2);
  });

  it("패스와 매달 5,000주화를 사도 무과금의 2배 안쪽이다", () => {
    expect(LARGEST_COIN_PRODUCT).toBe(5000);
    expect(PAYER_SEASON).toBe(25_000);
    expect(PAYER_SEASON / FREE_SEASON).toBeLessThan(2);
  });

  it("프리미엄 패스의 주화는 패스 값보다 적다(주화를 싸게 사는 길이 아니다)", () => {
    expect(trackCoins("premium")).toBeLessThan(SEASON_PASS_PREMIUM_PRICE);
  });

  it("주화 상품은 무슨 코인 1개에 주화 1개다", () => {
    for (const id of ADVENTURE_COIN_PRODUCT_IDS) {
      const item = MUSEUN_CASH_ITEMS[id];
      expect(item.effect.coins).toBe(item.coinPrice);
    }
  });

  it("재굴림권을 뺀 고정 상품 한 벌은 3,400주화다", () => {
    const set = ADVENTURE_COIN_FIXED_GOODS.filter((good) => good.id !== "reroll").reduce(
      (total, good) => total + good.price * good.stock,
      0,
    );
    expect(set).toBe(3400);
    // 무과금 주간 수입(참여 1,000 + 패스 약 625)으로 한 주에 한 벌을 다 사지는 못한다.
    expect(set).toBeGreaterThan(FREE_SEASON / SEASON_PASS_WEEKS);
  });

  it("품질 재굴림권은 무과금으로 한 시즌에 여섯 장 남짓, 패스로는 두 장을 더 받는다", () => {
    const reroll = ADVENTURE_COIN_FIXED_GOODS.find((good) => good.id === "reroll")!;
    expect(reroll.price).toBe(2000);
    expect(Math.floor(FREE_SEASON / reroll.price)).toBe(6);
    expect(trackItemCount("basic", QUALITY_REROLL_TICKET_ITEM_ID)).toBe(0);
    expect(trackItemCount("premium", QUALITY_REROLL_TICKET_ITEM_ID)).toBe(2);
  });

  it("순위 보너스는 참여 보상보다 작다(1위를 해도 한 주 참여 보상 안쪽)", () => {
    for (const content of WEEKLY_COIN_CONTENTS) {
      const top = Math.max(...WEEKLY_RANK_BONUS[content].map((tier) => tier.coins));
      expect(top).toBeLessThanOrEqual(250);
    }
  });

  it("새로고침은 600주화에서 더 오르지 않는다", () => {
    expect([...ADVENTURE_COIN_SHOP_REFRESH_COSTS]).toEqual([0, 150, 300, 600]);
  });
});
