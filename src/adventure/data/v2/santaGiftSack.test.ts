import { describe, expect, it } from "vitest";
import {
  SANTA_GIFT_BONUS_TABLE,
  SANTA_GIFT_SACK_POTIONS,
  SANTA_GIFT_TITLE_ID,
  drawSantaGiftBonus,
  santaGiftBonusOdds,
  santaGiftBonusWeight,
  santaGiftRewardLabel,
} from "./santaGiftSack";
import { TITLES } from "@/adventure/data/titles";

describe("산타의 선물 주머니", () => {
  it("확정 회복약 10개와 합이 1,000인 추가 보상 표를 가진다", () => {
    expect(SANTA_GIFT_SACK_POTIONS).toBe(10);
    expect(santaGiftBonusWeight(false)).toBe(1000);
    expect(SANTA_GIFT_BONUS_TABLE.every((entry) => entry.weight > 0)).toBe(true);
  });

  it("굴림 값 구간마다 표의 순서대로 보상을 고른다", () => {
    let start = 0;
    for (const entry of SANTA_GIFT_BONUS_TABLE) {
      expect(drawSantaGiftBonus(false, start)).toEqual(entry.reward);
      expect(drawSantaGiftBonus(false, start + entry.weight - 1)).toEqual(entry.reward);
      start += entry.weight;
    }
  });

  it("칭호를 이미 가졌으면 칭호를 빼고 다시 나눈다", () => {
    const titleWeight = SANTA_GIFT_BONUS_TABLE.find((entry) => entry.reward.kind === "title")!.weight;
    const total = santaGiftBonusWeight(true);
    expect(total).toBe(1000 - titleWeight);
    for (let roll = 0; roll < total; roll += 1) {
      expect(drawSantaGiftBonus(true, roll).kind).not.toBe("title");
    }
  });

  it("범위를 벗어난 굴림 값은 표 안으로 맞춘다", () => {
    expect(drawSantaGiftBonus(false, -5)).toEqual(SANTA_GIFT_BONUS_TABLE[0].reward);
    expect(drawSantaGiftBonus(false, 999_999)).toEqual(SANTA_GIFT_BONUS_TABLE.at(-1)!.reward);
  });

  it("칭호가 칭호 목록에 있고 보상마다 이름이 있다", () => {
    expect(TITLES[SANTA_GIFT_TITLE_ID]).toBeDefined();
    for (const entry of SANTA_GIFT_BONUS_TABLE) {
      expect(santaGiftRewardLabel(entry.reward).length).toBeGreaterThan(0);
    }
    expect(santaGiftRewardLabel({ kind: "stamina_potion", count: 7 })).toBe("스태미나 회복약 7개");
    expect(santaGiftRewardLabel({ kind: "cash_item", itemId: "enchant_scroll", count: 1 })).toBe("마법부여서 1장");
    expect(santaGiftRewardLabel({ kind: "boss_summon_scroll", count: 2 })).toBe("보스 소환서 2장");
  });

  it("기간이 지나면 사라지는 모험 지원권은 넣지 않는다", () => {
    const kinds: string[] = SANTA_GIFT_BONUS_TABLE.map((entry) => entry.reward.kind);
    expect(kinds).not.toContain("adventure_support");
    expect(santaGiftBonusOdds().some((entry) => entry.label.includes("지원권"))).toBe(false);
  });

  it("추가 회복약은 드물게만 나온다", () => {
    const potion = SANTA_GIFT_BONUS_TABLE.find((entry) => entry.reward.kind === "stamina_potion")!;
    expect(potion.weight).toBe(30);
    expect(potion.reward).toEqual({ kind: "stamina_potion", count: 7 });
  });

  it("주머니 하나의 추가 보상 기대치", () => {
    const expected = (match: (reward: (typeof SANTA_GIFT_BONUS_TABLE)[number]["reward"]) => boolean) =>
      SANTA_GIFT_BONUS_TABLE.reduce(
        (sum, { weight, reward }) =>
          match(reward) && "count" in reward ? sum + (weight / 1000) * reward.count : sum,
        0,
      );
    expect(expected((r) => r.kind === "cash_item" && r.itemId === "enchant_scroll")).toBeCloseTo(0.26, 6);
    expect(expected((r) => r.kind === "cash_item" && r.itemId === "emblem_box")).toBeCloseTo(0.26, 6);
    expect(expected((r) => r.kind === "mastery_certificate")).toBeCloseTo(26, 6);
    expect(expected((r) => r.kind === "coop_coin")).toBeCloseTo(3.6, 6);
    expect(expected((r) => r.kind === "boss_summon_scroll")).toBeCloseTo(0.24, 6);
    expect(expected((r) => r.kind === "stamina_potion")).toBeCloseTo(0.21, 6);
  });

  it("확률 표시는 합이 100%다", () => {
    const odds = santaGiftBonusOdds();
    expect(odds).toHaveLength(SANTA_GIFT_BONUS_TABLE.length);
    expect(odds.reduce((sum, entry) => sum + entry.percent, 0)).toBeCloseTo(100, 6);
  });
});
