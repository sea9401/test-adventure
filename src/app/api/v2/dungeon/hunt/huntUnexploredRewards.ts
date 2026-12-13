// 미개척지 사냥 보상 적용: 공용 굴림 결과에 노드 보상을 더하고, 최종 장비 개체를 새로 발급한다.
//   huntExecution.ts 모듈 예산 때문에 분리했다(동작은 그대로).
import type { DropResult } from "@/adventure/data/v2/dungeonDrops";
import {
  buildUnexploredRewardPlan,
  rollUnexploredHuntRewards,
  type UnexploredHuntRewardResult,
} from "@/adventure/data/v2/unexploredHuntRewards";
import { explorationGrade, unexploredTraceCap } from "@/adventure/data/v2/unexploredGrade";
import type { V2EquipInstance, V2EquipmentId } from "@/adventure/data/v2/v2Equipment";
import {
  mintUnexploredRewardEquipment,
  type PreparedUnexploredHunt,
} from "@/lib/server/unexploredHunt";

export function applyUnexploredHuntRewards(
  hunt: Pick<PreparedUnexploredHunt, "runtime" | "effects" | "save">,
  common: {
    gold: number;
    drops: DropResult;
    droppedEquipments: V2EquipmentId[];
    droppedUniques: V2EquipmentId[];
  },
  ownedEquip: readonly V2EquipInstance[],
  rng: () => number = Math.random,
): { rewards: UnexploredHuntRewardResult; nextOwned: V2EquipInstance[] } {
  const rewardPlan = buildUnexploredRewardPlan(hunt.runtime, hunt.effects);
  const qualityBonusPct = rewardPlan.commonBonusPct.quality;
  const rewards = rollUnexploredHuntRewards(rewardPlan, rng, {
    common,
    existingTraces: hunt.save.traces,
    traceCap: unexploredTraceCap(explorationGrade(hunt.save)),
  });
  // 공용 굴림이 만든 미저장 개체 대신 최종 보상 ID만 새로 발급한다. 감산형 노드로
  // 제거된 장비는 저장되지 않고, 추가 굴림 복사본은 서로 다른 iid/옵션을 갖는다.
  const nextOwned = [
    ...ownedEquip,
    ...[...rewards.droppedEquipments, ...rewards.droppedUniques].map((id) =>
      mintUnexploredRewardEquipment(id, qualityBonusPct, rng),
    ),
  ];
  return { rewards, nextOwned };
}
