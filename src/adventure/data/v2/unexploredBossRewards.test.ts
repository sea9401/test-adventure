import { describe, expect, it, vi } from "vitest";
import { UNEXPLORED_BOSSES, UNEXPLORED_BOSS_IDS } from "./unexploredBosses";
import {
  UNEXPLORED_BOSS_COOP_COIN,
  rollUnexploredBossReward,
  rollUnexploredBossUniques,
} from "./unexploredBossRewards";
import { COOP_COIN_MATERIAL_ID } from "./coopRewards";

function sequence(values: number[]) {
  let index = 0;
  return vi.fn(() => values[index++] ?? 0.999);
}

describe("unexploredBossRewards", () => {
  it("모든 개인 보스의 30%·10%·0.5%를 서로 다른 RNG 호출로 굴린다", () => {
    for (const bossId of UNEXPLORED_BOSS_IDS) {
      const successRng = sequence([0.29, 0.09, 0.004]);
      expect(rollUnexploredBossUniques(bossId, successRng)).toEqual(
        UNEXPLORED_BOSSES[bossId].uniqueDrops.map(
          (drop) => drop.equipmentId,
        ),
      );
      expect(successRng).toHaveBeenCalledTimes(3);

      const failRng = sequence([0.31, 0.11, 0.006]);
      expect(rollUnexploredBossUniques(bossId, failRng)).toEqual([]);
      expect(failRng).toHaveBeenCalledTimes(3);
    }
  });

  it("앞 고유의 성공 여부가 초희귀 RNG 호출과 결과를 바꾸지 않는다", () => {
    const withCommons = sequence([0, 0, 0.004]);
    const withoutCommons = sequence([0.99, 0.99, 0.004]);
    const rareId =
      UNEXPLORED_BOSSES.toxic_blood_lord.uniqueDrops[2].equipmentId;
    expect(
      rollUnexploredBossUniques("toxic_blood_lord", withCommons),
    ).toContain(rareId);
    expect(
      rollUnexploredBossUniques("toxic_blood_lord", withoutCommons),
    ).toEqual([rareId]);
    expect(withCommons).toHaveBeenCalledTimes(3);
    expect(withoutCommons).toHaveBeenCalledTimes(3);
  });

  it("핵 1개와 연결 풀 재료 중 하나를 확정하고 골드는 주지 않는다", () => {
    const first = rollUnexploredBossReward(
      "glacial_colossus",
      sequence([0.99, 0.99, 0.99]),
      () => 0,
    );
    const second = rollUnexploredBossReward(
      "glacial_colossus",
      sequence([0.99, 0.99, 0.99]),
      () => 0.999,
    );
    expect(first).toMatchObject({
      bossCore: 1,
      poolMaterialCount: 1,
      uniqueIds: [],
    });
    expect(second).toMatchObject({
      bossCore: 1,
      poolMaterialCount: 1,
      uniqueIds: [],
    });
    expect(first.poolMaterialId).not.toBe(second.poolMaterialId);
    expect(first).not.toHaveProperty("gold");
  });

  it("여섯 개인 보스 모두 협동 주화 15개를 확정으로 주고 위험도로는 늘지 않는다", () => {
    expect(UNEXPLORED_BOSS_COOP_COIN).toBe(15);
    for (const bossId of UNEXPLORED_BOSS_IDS) {
      for (const riskTier of [0, 10, 60]) {
        const reward = rollUnexploredBossReward(
          bossId,
          sequence([0.99, 0.99, 0.99]),
          () => 0,
          riskTier,
        );
        expect(reward.coopCoin).toBe(15);
        expect(reward.coopCoinMaterialId).toBe(COOP_COIN_MATERIAL_ID);
      }
    }
  });
});
