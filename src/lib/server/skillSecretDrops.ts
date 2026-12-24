// 미개척지 사냥의 룬 드롭. 확률에 든 판에서만 룬 저장을 잠그고 읽는다(1/1,500이라 드물다).
//   탐색·표적 지정·정련 가지는 룬 저장에 있으므로, 확률을 먼저 굴리고 든 판에서만 가지를 읽는다.
//   가지는 탐사망 프리셋마다 따로라서 그 판을 사냥한 프리셋(hunt.save.activePresetIndex)의 것을 쓴다.
//   huntExecution.ts·huntRequest.ts는 모듈 예산이 꽉 차 있어 판정·합치기·소식 고르기를 여기 둔다.
import { randomUUID } from "node:crypto";
import { secretBranchState } from "@/adventure/data/v2/skillSecretBranch";
import { grantSecretMastery, secretPointsForMastery } from "@/adventure/data/v2/skillSecretMastery";
import {
  mintSkillSecretItem,
  rollSkillSecretDrop,
  rollSkillSecretReward,
  skillSecretDropChanceHit,
  type RolledSkillSecret,
} from "@/adventure/data/v2/skillSecretRolls";
import {
  SKILL_SECRETS_SAVE_KEY,
  addSkillSecretItems,
  parseSkillSecretSave,
  type SkillSecretItem,
  type SkillSecretSave,
} from "@/adventure/data/v2/skillSecretSave";
import type { SkillSecretGrade, SkillSecretKindId } from "@/adventure/data/v2/skillSecrets";
import type { UnexploredRuntimeMonster } from "@/adventure/data/v2/unexploredMonsters";
import type { UnexploredPresetIndex } from "@/adventure/data/v2/unexploredState";
import { lockSaveForUpdate, upsertSave, type DbExecutor } from "@/lib/server/savesKv";
import type { PreparedUnexploredHunt } from "@/lib/server/unexploredHunt";

export type SkillSecretDropSummary = {
  kindId: SkillSecretKindId;
  grade: SkillSecretGrade;
  value: number;
  /** 이 룬으로 오른 숙련 덕에 새로 얻은 탐색 포인트. 얻었을 때만 싣는다. */
  pointsGained?: number;
};

/** 드롭한 룬을 저장에 넣고 탐색 숙련을 올린다. 숙련은 여기서만 오른다. */
function withDroppedSecret(
  save: SkillSecretSave,
  rolled: RolledSkillSecret,
  iid: string,
  now: Date,
): { save: SkillSecretSave; item: SkillSecretItem } {
  const item = mintSkillSecretItem(rolled, iid, now);
  return { save: grantSecretMastery(addSkillSecretItems(save, [item]), item.grade), item };
}

export function grantUnexploredSkillSecret(params: {
  save: SkillSecretSave;
  presetIndex: UnexploredPresetIndex;
  runtime: Pick<UnexploredRuntimeMonster, "kind" | "poolId">;
  rng: () => number;
  now: Date;
  newIid: () => string;
}): { save: SkillSecretSave; item: SkillSecretItem | null } {
  const rolled = rollSkillSecretDrop(
    {
      monsterKind: params.runtime.kind,
      poolId: params.runtime.poolId,
      branch: secretBranchState(params.save, params.presetIndex),
    },
    params.rng,
  );
  if (!rolled) return { save: params.save, item: null };
  return withDroppedSecret(params.save, rolled, params.newIid(), params.now);
}

/** 이긴 미개척지 사냥 한 판의 룬 드롭. 확률에 들지 않으면 저장을 읽지도 않는다. */
export async function grantHuntSkillSecrets(
  tx: DbExecutor,
  userId: string,
  hunt: Pick<PreparedUnexploredHunt, "runtime" | "save"> | null,
  rng: () => number = Math.random,
): Promise<SkillSecretDropSummary[]> {
  if (!hunt) return [];
  const encounter = { monsterKind: hunt.runtime.kind, poolId: hunt.runtime.poolId };
  if (!skillSecretDropChanceHit(encounter, rng)) return [];
  const save = parseSkillSecretSave(
    await lockSaveForUpdate<unknown>(tx, userId, SKILL_SECRETS_SAVE_KEY, {}),
  );
  const rolled = rollSkillSecretReward(encounter.poolId, secretBranchState(save, hunt.save.activePresetIndex), rng);
  if (!rolled) return [];
  const dropped = withDroppedSecret(save, rolled, randomUUID(), new Date());
  await upsertSave(tx, userId, SKILL_SECRETS_SAVE_KEY, dropped.save);
  const { kindId, grade, value } = dropped.item;
  const pointsGained = secretPointsForMastery(dropped.save.mastery) - secretPointsForMastery(save.mastery);
  return [{ kindId, grade, value, ...(pointsGained > 0 ? { pointsGained } : {}) }];
}

/** 일괄 사냥: 요약은 마지막 판 것을 쓰되, 판마다 얻은 룬은 모두 모은다. */
export function mergeUnexploredSummaries(
  previous: Record<string, unknown> | null,
  next: object,
): Record<string, unknown> {
  const { skillSecrets: nextSecrets, ...rest } = next as Record<string, unknown>;
  const secrets = [
    ...(Array.isArray(previous?.skillSecrets) ? previous.skillSecrets : []),
    ...(Array.isArray(nextSecrets) ? nextSecrets : []),
  ];
  return secrets.length > 0 ? { ...rest, skillSecrets: secrets } : rest;
}

type HuntBodyWithSummary = {
  result?: { unexploredSummary?: { skillSecrets?: readonly unknown[] } | null };
  batch?: { unexploredSummary?: { skillSecrets?: readonly unknown[] } | null };
};

export function apexSkillSecretDrops(body: HuntBodyWithSummary): SkillSecretDropSummary[] {
  const summary = body.batch ? body.batch.unexploredSummary : body.result?.unexploredSummary;
  return ((summary?.skillSecrets ?? []) as SkillSecretDropSummary[]).filter(
    (entry) => entry?.grade === "apex",
  );
}
