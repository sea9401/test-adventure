import { describe, expect, it } from "vitest";
import { UNEXPLORED_BOSSES, UNEXPLORED_BOSS_IDS, UNEXPLORED_BOSS_SHARED_MAX_HP } from "./unexploredBosses";
import { parseUnexploredSave } from "./unexploredState";
import { UNEXPLORED_BOSS_RISK_MAX, riskHpMultiplier } from "./unexploredBossRisk";
import {
  FINAL_BOSS_FRUIT_BASE_PCT,
  FINAL_BOSS_FRUIT_PER_RISK_PCT,
  FINAL_BOSS_FRUIT_PITY,
  FINAL_BOSS_FRUIT_RISK_CAP,
  FINAL_BOSS_LADDER_TITLES,
  finalBossLadderFragments,
  finalBossLadderReward,
  UNEXPLORED_FINAL_BOSS,
  UNEXPLORED_FINAL_BOSS_ID,
  UNEXPLORED_FINAL_BOSS_RISK_MAX,
  maxSelectableFinalBossRisk,
  UNEXPLORED_FINAL_BOSS_SEGMENT_ORDER,
  UNEXPLORED_FINAL_BOSS_STONE_COST,
  canSummonFinalBoss,
  finalBossFruitChancePct,
  finalBossRewardLines,
  finalBossSegmentIndex,
  finalBossSegmentLabel,
  finalBossStoneGoldCost,
  finalBossSegmentMonster,
  parseUnexploredFinalBoss,
  rollFinalBossFruit,
} from "./unexploredFinalBoss";

describe("미답의 왕 정의", () => {
  it("시작값", () => {
    expect(UNEXPLORED_FINAL_BOSS_ID).toBe("unreached_king");
    expect(UNEXPLORED_FINAL_BOSS).toMatchObject({
      id: "unreached_king",
      name: "미답의 왕",
      summonMaterialId: "v2_unexplored_unreached_king_summon_stone",
      titleId: "v2_unexplored_unreached_king",
      sharedMaxHp: 110_565_000,
      anchorDepth: 120,
    });
    // 2026-12-13: 전투 길이 상한 6,000틱에 맞춰 1.5배 → 2.625배(예전 값의 1.75배).
    expect(UNEXPLORED_FINAL_BOSS.sharedMaxHp).toBe(UNEXPLORED_BOSS_SHARED_MAX_HP * 2.625);
    expect(UNEXPLORED_FINAL_BOSS_RISK_MAX).toBe(30);
    expect(UNEXPLORED_FINAL_BOSS_STONE_COST).toEqual({ bossCore: 30, gold: 10_000_000 });
    expect([FINAL_BOSS_FRUIT_BASE_PCT, FINAL_BOSS_FRUIT_PER_RISK_PCT, FINAL_BOSS_FRUIT_RISK_CAP, FINAL_BOSS_FRUIT_PITY]).toEqual([4, 0.4, 30, 25]);
  });

  it("여섯 보스 표에는 들어가지 않는다", () => {
    expect(UNEXPLORED_BOSS_IDS).toHaveLength(6);
    expect(UNEXPLORED_BOSS_IDS as readonly string[]).not.toContain(UNEXPLORED_FINAL_BOSS_ID);
    expect([...UNEXPLORED_FINAL_BOSS_SEGMENT_ORDER].sort()).toEqual([...UNEXPLORED_BOSS_IDS].sort());
    expect(UNEXPLORED_FINAL_BOSS_SEGMENT_ORDER).toEqual([
      "tracking_weapon", "toxic_blood_lord", "glacial_colossus", "invincible_fortress", "skyward_crystal_eye", "immortal_berserker",
    ]);
  });

  it("세션 체력 구간", () => {
    const max = 63_180_000;
    expect(finalBossSegmentIndex(max, max)).toBe(0);
    expect(finalBossSegmentIndex(max - max / 6 + 1, max)).toBe(0);
    expect(finalBossSegmentIndex(max - max / 6, max)).toBe(1);
    expect(finalBossSegmentIndex(max / 2, max)).toBe(3);
    expect(finalBossSegmentIndex(1, max)).toBe(5);
    expect(finalBossSegmentIndex(0, max)).toBe(5);
    expect(finalBossSegmentIndex(max * 1.5, max * 1.5)).toBe(0); // 위험도로 커진 세션
    expect(finalBossSegmentIndex(max * 1.5 - (max * 1.5) / 6, max * 1.5)).toBe(1);
    expect(new Set([0, 1, 2, 3, 4, 5].map((i) => finalBossSegmentMonster(i).atk)).size).toBeGreaterThan(1);
  });

  it("체력이 최대보다 크거나 입력이 잘못되면 첫 구간이다", () => {
    expect(finalBossSegmentIndex(200, 100)).toBe(0);
    expect(finalBossSegmentIndex(Number.NaN, 100)).toBe(0);
    expect(finalBossSegmentIndex(50, 0)).toBe(0);
    expect(finalBossSegmentIndex(50, Number.NaN)).toBe(0);
    expect(finalBossSegmentIndex(-5, 100)).toBe(5);
  });

  it("구간의 모습은 그 보스의 수치와 스킬을 빌리고 이름만 미답의 왕이다", () => {
    UNEXPLORED_FINAL_BOSS_SEGMENT_ORDER.forEach((bossId, index) => {
      const monster = finalBossSegmentMonster(index);
      const { name: _name, ...borrowed } = monster;
      const { name: _sourceName, ...source } = UNEXPLORED_BOSSES[bossId].monster;
      expect(monster.name).toBe("미답의 왕");
      expect(borrowed).toEqual(source);
    });
    expect(finalBossSegmentMonster(9).atk).toBe(finalBossSegmentMonster(5).atk);
    expect(finalBossSegmentMonster(-1).atk).toBe(finalBossSegmentMonster(0).atk);
    expect(UNEXPLORED_BOSSES.tracking_weapon.monster.name).toBe("추적 병기");
  });

  it("소환 조건", () => {
    expect(canSummonFinalBoss([])).toEqual({ ok: false, defeated: 0 });
    expect(canSummonFinalBoss(UNEXPLORED_BOSS_IDS.slice(0, 5).map((id) => `defeat_${id}`))).toEqual({ ok: false, defeated: 5 });
    expect(canSummonFinalBoss(UNEXPLORED_BOSS_IDS.map((id) => `defeat_${id}`))).toEqual({ ok: true, defeated: 6 });
    expect(canSummonFinalBoss(["defeat_all_personal_bosses", "first_personal_boss", "defeat_tracking_weapon", "defeat_tracking_weapon"])).toEqual({ ok: false, defeated: 1 });
  });

  it("열매 확률과 천장", () => {
    expect(finalBossFruitChancePct(0)).toBe(4);
    expect(finalBossFruitChancePct(5)).toBe(6);
    expect(finalBossFruitChancePct(10)).toBe(8);
    // 위험도 10 위로는 1마다 +0.2%p씩 한도(30)까지 오른다.
    expect(finalBossFruitChancePct(11)).toBe(8.2);
    expect(finalBossFruitChancePct(20)).toBe(10);
    expect(finalBossFruitChancePct(30)).toBe(12);
    expect(finalBossFruitChancePct(60)).toBe(12);
    expect(FINAL_BOSS_FRUIT_RISK_CAP).toBe(UNEXPLORED_FINAL_BOSS_RISK_MAX);
    expect(finalBossFruitChancePct(-3)).toBe(4);
    expect(finalBossFruitChancePct(Number.NaN)).toBe(4);
    expect(rollFinalBossFruit(0, 0, () => 0.99)).toEqual({ fruit: 0, pity: 1 });
    expect(rollFinalBossFruit(24, 0, () => 0.99)).toEqual({ fruit: 0, pity: 25 });
    expect(rollFinalBossFruit(25, 0, () => 0.99)).toEqual({ fruit: 1, pity: 0 });
    expect(rollFinalBossFruit(7, 0, () => 0.01)).toEqual({ fruit: 1, pity: 0 });
    expect(rollFinalBossFruit(7, 0, () => 0.04)).toEqual({ fruit: 0, pity: 8 });
    expect(rollFinalBossFruit(7, 10, () => 0.079)).toEqual({ fruit: 1, pity: 0 });
    expect(rollFinalBossFruit(999, 0, () => 0.99)).toEqual({ fruit: 1, pity: 0 });
  });

  it("저장 파싱", () => {
    expect(parseUnexploredFinalBoss(undefined)).toEqual({ defeated: false, bestRisk: 0, fruitPity: 0 });
    expect(parseUnexploredFinalBoss("x")).toEqual({ defeated: false, bestRisk: 0, fruitPity: 0 });
    expect(parseUnexploredFinalBoss({ defeated: "yes", bestRisk: -2, fruitPity: 3.9 })).toEqual({ defeated: false, bestRisk: 0, fruitPity: 3 });
    expect(parseUnexploredFinalBoss({ defeated: true, bestRisk: 999, fruitPity: 999 })).toEqual({ defeated: true, bestRisk: 30, fruitPity: 25 });
  });

  it("고를 수 있는 위험도는 30까지이고, 그 체력은 세션 체력 열(정수)에 들어간다", () => {
    expect(maxSelectableFinalBossRisk({ defeated: false, bestRisk: 0 })).toBe(0);
    expect(maxSelectableFinalBossRisk({ defeated: true, bestRisk: 4 })).toBe(5);
    expect(maxSelectableFinalBossRisk({ defeated: true, bestRisk: 30 })).toBe(30);
    expect(Math.round(UNEXPLORED_FINAL_BOSS.sharedMaxHp * riskHpMultiplier(UNEXPLORED_FINAL_BOSS_RISK_MAX))).toBeLessThanOrEqual(2_147_483_647);
    for (const id of UNEXPLORED_BOSS_IDS) {
      expect(Math.round(UNEXPLORED_BOSSES[id].sharedMaxHp * riskHpMultiplier(UNEXPLORED_BOSS_RISK_MAX))).toBeLessThanOrEqual(2_147_483_647);
    }
  });

  it("저장에 finalBoss가 없으면 처치 전이다", () => {
    expect(parseUnexploredSave({}).finalBoss).toEqual({ defeated: false, bestRisk: 0, fruitPity: 0 });
    expect(parseUnexploredSave({ finalBoss: { defeated: true, bestRisk: 4, fruitPity: 2 } }).finalBoss).toEqual({ defeated: true, bestRisk: 4, fruitPity: 2 });
  });
});

describe("미답의 왕 화면 글", () => {
  it("보상 줄은 상수에서 만든다", () => {
    expect(finalBossRewardLines()).toEqual([
      "SP 열매 VII 4% (위험도 10까지 1마다 +0.4%p, 그 위는 +0.2%p, 위험도 30에서 12%)",
      "25번 연속으로 못 얻으면 다음 처치에서 확정",
      "첫 처치: HP 성장 단계",
      "위험도를 처음 넘을 때마다 룬 조각 30개 (5단계마다 220개)",
      "위험도 10, 20, 30 첫 처치: 칭호",
    ]);
  });

  it("위험도 사다리: 처음 넘는 단계마다 룬 조각, 5단계마다 상급 제작 한 번 분량", () => {
    expect(finalBossLadderFragments(0)).toBe(0);
    expect(finalBossLadderFragments(1)).toBe(30);
    expect(finalBossLadderFragments(4)).toBe(30);
    expect(finalBossLadderFragments(5)).toBe(220);
    expect(finalBossLadderFragments(30)).toBe(220);
    expect(finalBossLadderFragments(31)).toBe(0);
    expect(finalBossLadderFragments(Number.NaN)).toBe(0);
    // 0부터 30까지 다 오르면 24 × 30 + 6 × 220.
    expect(Array.from({ length: 31 }, (_, tier) => finalBossLadderFragments(tier)).reduce((sum, n) => sum + n, 0)).toBe(2_040);
  });

  it("위험도 사다리: 새로 넘은 단계만 준다", () => {
    expect(finalBossLadderReward({ defeated: false, bestRisk: 0 }, 0)).toEqual({ fragments: 0, titleIds: [], tiers: [] });
    expect(finalBossLadderReward({ defeated: true, bestRisk: 0 }, 1)).toEqual({ fragments: 30, titleIds: [], tiers: [1] });
    expect(finalBossLadderReward({ defeated: true, bestRisk: 4 }, 5)).toEqual({ fragments: 220, titleIds: [], tiers: [5] });
    expect(finalBossLadderReward({ defeated: true, bestRisk: 9 }, 10)).toEqual({ fragments: 220, titleIds: [FINAL_BOSS_LADDER_TITLES[10]], tiers: [10] });
    // 이미 넘은 단계나 더 낮은 단계는 다시 주지 않는다.
    expect(finalBossLadderReward({ defeated: true, bestRisk: 10 }, 10)).toEqual({ fragments: 0, titleIds: [], tiers: [] });
    expect(finalBossLadderReward({ defeated: true, bestRisk: 10 }, 3)).toEqual({ fragments: 0, titleIds: [], tiers: [] });
    // 한 번에 여러 단계를 넘는 일은 화면에서는 없지만, 생기면 넘은 단계를 모두 준다.
    expect(finalBossLadderReward({ defeated: false, bestRisk: 0 }, 3)).toEqual({ fragments: 90, titleIds: [], tiers: [1, 2, 3] });
    expect(finalBossLadderReward({ defeated: true, bestRisk: 18 }, 60).tiers.at(-1)).toBe(30);
    expect(Object.keys(FINAL_BOSS_LADDER_TITLES).map(Number)).toEqual([10, 20, 30]);
  });

  it("구간 표시", () => {
    const max = 63_180_000;
    expect(finalBossSegmentLabel(max, max)).toBe("구간 1/6 · 추적 병기의 모습");
    expect(finalBossSegmentLabel(max * 0.7, max)).toBe("구간 2/6 · 독혈 군주의 모습");
    expect(finalBossSegmentLabel(1, max)).toBe("구간 6/6 · 불멸의 광전왕의 모습");
  });
});

describe("미답의 왕 소환석 제작 골드", () => {
  it("장비 해방 할인을 내림으로 반영한다", () => {
    expect(finalBossStoneGoldCost(0)).toBe(10_000_000);
    expect(finalBossStoneGoldCost(7)).toBe(9_300_000);
    expect(finalBossStoneGoldCost(100)).toBe(0);
    expect(finalBossStoneGoldCost(Number.NaN)).toBe(10_000_000);
    expect(finalBossStoneGoldCost(-5)).toBe(10_000_000);
  });
});
