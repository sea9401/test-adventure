// 미답의 왕(미개척지 최종 우두머리) 보상 수령. coop/claim 경로가 소환자·처치·중복 수령을 확인한 뒤 부른다.
//   주는 것: SP 열매 VII(확률과 천장), 첫 처치 칭호, HP 성장 다섯째 단계,
//           위험도를 처음 넘을 때의 룬 조각과 칭호(위험도 사다리).
//   주지 않는 것: 우두머리 핵, 무리 재료, 고유 장비(핵은 소환 비용으로 쓰이는 쪽이다).
//   호출부가 character.v2를 잠근 트랜잭션 안에서 불러야 한다.
import { mergeDrops } from "@/adventure/data/v2/dungeonDrops";
import { SKILL_SECRETS_SAVE_KEY, parseSkillSecretSave } from "@/adventure/data/v2/skillSecretSave";
import { SP_FRUIT } from "@/adventure/data/v2/spFruit";
import { TITLES } from "@/adventure/data/titles";
import {
  UNEXPLORED_FINAL_BOSS,
  UNEXPLORED_FINAL_BOSS_ID,
  finalBossLadderReward,
  rollFinalBossFruit,
} from "@/adventure/data/v2/unexploredFinalBoss";
import { parseUnexploredSave } from "@/adventure/data/v2/unexploredState";
import { grantTitleIfMissingInTx } from "./grantTitle";
import { resolveHpGrowthStages } from "./hpGrowthStages";
import { lockSaveForUpdate, upsertSave, type DbTransactionExecutor } from "./savesKv";

export type FinalBossRewardSnapshot = {
  rewardMode: "unexplored_personal";
  /** 여섯 보스의 보상 기록과 구별하는 표시. */
  final: true;
  riskTier: number;
  spFruit: 0 | 1;
  spFruitMaterialId: string;
  spFruitName: string;
  /** 수령 뒤 천장 횟수(연속으로 못 얻은 처치 수). */
  fruitPity: number;
  titleId: string;
  /** 위험도 사다리: 이번 처치로 새로 넘은 위험도 단계와 그 보상. 사다리 전에 받은 기록에는 없다. */
  ladderFragments?: number;
  ladderTiers?: number[];
  ladderTitleNames?: string[];
};

const FRUIT = SP_FRUIT[7];

export async function claimUnexploredFinalBoss(
  tx: DbTransactionExecutor,
  args: {
    userId: string;
    charSave: { materials?: unknown; unexplored?: unknown; [key: string]: unknown };
    riskTier: number;
    now: number;
    rng?: () => number;
  },
): Promise<FinalBossRewardSnapshot> {
  const { userId, charSave, riskTier, now } = args;
  const unexplored = parseUnexploredSave(charSave.unexplored);
  const rolled = rollFinalBossFruit(unexplored.finalBoss.fruitPity, riskTier, args.rng ?? Math.random);
  // 최고 위험도를 올리기 전에, 이번 처치로 새로 넘은 단계를 센다.
  const ladder = finalBossLadderReward(unexplored.finalBoss, riskTier);
  const nextCharSave = {
    ...charSave,
    materials: rolled.fruit > 0
      ? mergeDrops(charSave.materials, { [FRUIT.materialId]: rolled.fruit })
      : charSave.materials,
    unexplored: {
      ...unexplored,
      finalBoss: {
        defeated: true,
        bestRisk: Math.max(unexplored.finalBoss.bestRisk, riskTier),
        fruitPity: rolled.pity,
      },
    },
  };
  await upsertSave(tx, userId, "character.v2", nextCharSave);

  // 가이드 퀘스트의 보스 처치 기록과 같은 자리에 남긴다(여섯 보스 업적 판정은 이 id를 무시한다).
  const logSave = await lockSaveForUpdate<{ coopBossKinds?: unknown; [key: string]: unknown }>(
    tx,
    userId,
    "adventure-log.v2",
    {},
  );
  const priorKinds = Array.isArray(logSave.coopBossKinds)
    ? logSave.coopBossKinds.filter((kind): kind is string => typeof kind === "string")
    : [];
  if (!priorKinds.includes(UNEXPLORED_FINAL_BOSS_ID)) {
    await upsertSave(tx, userId, "adventure-log.v2", {
      ...logSave,
      coopBossKinds: [...priorKinds, UNEXPLORED_FINAL_BOSS_ID],
    });
  }
  await grantTitleIfMissingInTx(tx, userId, UNEXPLORED_FINAL_BOSS.titleId, now);
  for (const titleId of ladder.titleIds) await grantTitleIfMissingInTx(tx, userId, titleId, now);
  if (ladder.fragments > 0) {
    // 룬 조각은 룬 저장에 있다. character.v2를 먼저 잠근 뒤에 잠그는 순서는 룬 합성·제작·드롭과 같다.
    const secrets = parseSkillSecretSave(await lockSaveForUpdate<unknown>(tx, userId, SKILL_SECRETS_SAVE_KEY, {}));
    await upsertSave(tx, userId, SKILL_SECRETS_SAVE_KEY, { ...secrets, fragments: secrets.fragments + ladder.fragments });
  }
  // 첫 처치면 HP 성장 다섯째 단계가 여기서 열린다(알림은 캐릭터 화면을 열 때 한 번).
  await resolveHpGrowthStages(tx, userId, nextCharSave, now);

  return {
    rewardMode: "unexplored_personal",
    final: true,
    riskTier,
    spFruit: rolled.fruit,
    spFruitMaterialId: FRUIT.materialId,
    spFruitName: FRUIT.name,
    fruitPity: rolled.pity,
    titleId: UNEXPLORED_FINAL_BOSS.titleId,
    ladderFragments: ladder.fragments,
    ladderTiers: ladder.tiers,
    ladderTitleNames: ladder.titleIds.map((titleId) => TITLES[titleId]?.name ?? titleId),
  };
}
