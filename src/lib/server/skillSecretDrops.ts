// 미개척지 사냥의 비결 드롭. 드롭이 났을 때만 비결 저장을 잠그고 쓴다(1/1,500이라 드물다).
//   huntExecution.ts·huntRequest.ts는 모듈 예산이 꽉 차 있어 판정·합치기·소식 고르기를 여기 둔다.
import { randomUUID } from "node:crypto";
import { mintSkillSecretItem, rollSkillSecretDrop } from "@/adventure/data/v2/skillSecretRolls";
import {
  SKILL_SECRETS_SAVE_KEY,
  addSkillSecretItems,
  parseSkillSecretSave,
  type SkillSecretItem,
  type SkillSecretSave,
} from "@/adventure/data/v2/skillSecretSave";
import type { SkillSecretGrade, SkillSecretKindId } from "@/adventure/data/v2/skillSecrets";
import type { UnexploredRuntimeMonster } from "@/adventure/data/v2/unexploredMonsters";
import type { UnexploredEffects } from "@/adventure/data/v2/unexploredTree";
import { lockSaveForUpdate, upsertSave, type DbExecutor } from "@/lib/server/savesKv";
import type { PreparedUnexploredHunt } from "@/lib/server/unexploredHunt";

export type SkillSecretDropSummary = {
  kindId: SkillSecretKindId;
  grade: SkillSecretGrade;
  value: number;
};

export function grantUnexploredSkillSecret(params: {
  save: SkillSecretSave;
  runtime: Pick<UnexploredRuntimeMonster, "kind" | "poolId">;
  effects: Pick<UnexploredEffects, "secretPoolIds">;
  rng: () => number;
  now: Date;
  newIid: () => string;
}): { save: SkillSecretSave; item: SkillSecretItem | null } {
  const rolled = rollSkillSecretDrop(
    {
      monsterKind: params.runtime.kind,
      poolId: params.runtime.poolId,
      secretPoolIds: params.effects.secretPoolIds,
    },
    params.rng,
  );
  if (!rolled) return { save: params.save, item: null };
  const item = mintSkillSecretItem(rolled, params.newIid(), params.now);
  return { save: addSkillSecretItems(params.save, [item]), item };
}

/** 이긴 미개척지 사냥 한 판의 비결 드롭. 드롭이 없으면 저장을 건드리지 않는다. */
export async function grantHuntSkillSecrets(
  tx: DbExecutor,
  userId: string,
  hunt: Pick<PreparedUnexploredHunt, "runtime" | "effects"> | null,
  rng: () => number = Math.random,
): Promise<SkillSecretDropSummary[]> {
  if (!hunt || hunt.effects.secretPoolIds.length === 0) return [];
  const probe = grantUnexploredSkillSecret({
    save: parseSkillSecretSave(undefined),
    runtime: hunt.runtime,
    effects: hunt.effects,
    rng,
    now: new Date(),
    newIid: randomUUID,
  });
  if (!probe.item) return [];
  const save = parseSkillSecretSave(
    await lockSaveForUpdate<unknown>(tx, userId, SKILL_SECRETS_SAVE_KEY, {}),
  );
  await upsertSave(tx, userId, SKILL_SECRETS_SAVE_KEY, addSkillSecretItems(save, [probe.item]));
  const { kindId, grade, value } = probe.item;
  return [{ kindId, grade, value }];
}

/** 일괄 사냥: 요약은 마지막 판 것을 쓰되, 판마다 얻은 비결은 모두 모은다. */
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
