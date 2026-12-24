// 룬 화면과 룬 가지의 요청 처리(끼기·빼기·잠금·읽음·분해·합성·제작, 가지 찍기·되돌리기·표적).
//   라우트는 인증과 트랜잭션만 맡는다. 가지 되돌리기는 탐사망 노드 되돌리기와 같은 골드를 받는다.
//   잠금 순서는 사냥과 같게 character.v2 → skill-secrets.v1 이다(교착 방지).
//   가지는 탐사망 프리셋마다 따로다. 찍기·되돌리기·표적은 화면이 보낸 프리셋 번호에 적용하고, 번호가
//   없는 예전 요청과 분해(회수)·합성(표적)은 캐릭터 저장의 켜진 탐사망 프리셋을 따른다.
//   소모 기록과 극의 소식은 커밋 뒤 라우트가 effects를 보고 남긴다.
import { spendGold, spendGoldWalletFirstWithBank } from "@/adventure/data/v2/coreLoopConfig";
import {
  allocateSecretBranch,
  refundSecretBranch,
  secretBranchRefundCount,
  setSecretTarget,
  type SecretBranchAllocateError,
  type SecretBranchRefundError,
  type SecretTargetError,
} from "@/adventure/data/v2/skillSecretBranch";
import {
  equipSkillSecret,
  markSkillSecretsSeen,
  setSkillSecretLocked,
  unequipSkillSecret,
  type SkillSecretLoadoutError,
} from "@/adventure/data/v2/skillSecretLoadout";
import {
  SKILL_SECRETS_SAVE_KEY,
  parseSkillSecretSave,
  type SkillSecretItem,
  type SkillSecretSave,
} from "@/adventure/data/v2/skillSecretSave";
import {
  craftSkillSecret,
  dismantleSkillSecrets,
  mergeSkillSecrets,
  type SkillSecretWorkshopError,
} from "@/adventure/data/v2/skillSecretWorkshop";
import {
  SKILL_SECRET_ACTION_GOLD,
  SKILL_SECRET_ACTION_MATERIAL,
  SKILL_SECRET_ITEM_CAP,
  isSkillSecretGrade,
  isSkillSecretKindId,
  skillSecretKind,
  type SkillSecretGrade,
  type SkillSecretKindId,
} from "@/adventure/data/v2/skillSecrets";
import {
  UNEXPLORED_POOL_BY_ID,
  UNEXPLORED_POOL_IDS,
  type UnexploredPoolId,
} from "@/adventure/data/v2/unexploredMonsterPools";
import { isUnexploredPresetIndex, type UnexploredPresetIndex } from "@/adventure/data/v2/unexploredState";
import { lockSaveForUpdate, upsertSave, type DbExecutor } from "@/lib/server/savesKv";
import { UNEXPLORED_REFUND_GOLD_COST } from "@/lib/server/unexploredService";

export type SkillSecretActionBody =
  | { action: "equip"; slot: number; iid: string }
  | { action: "unequip"; slot: number }
  | { action: "lock"; iid: string; locked: boolean }
  | { action: "seen"; iids: string[] }
  | { action: "dismantle"; iids: string[] }
  | { action: "merge"; iids: string[] }
  | { action: "craft"; kindId: SkillSecretKindId; grade: SkillSecretGrade }
  | { action: "branch_allocate"; nodeId: string; presetIndex?: UnexploredPresetIndex }
  | { action: "branch_refund"; nodeId: string; presetIndex?: UnexploredPresetIndex }
  | { action: "set_target"; poolId: UnexploredPoolId; targetId: string | null; presetIndex?: UnexploredPresetIndex };

export type SkillSecretActionError =
  | SkillSecretWorkshopError
  | SkillSecretLoadoutError
  | SecretBranchAllocateError
  | SecretBranchRefundError
  | SecretTargetError
  | "gold"
  | "material";

export type SkillSecretEconomyEffect = {
  eventType: "sink.skill_secret.merge" | "sink.skill_secret.craft";
  goldDelta: number;
  itemKind: "material";
  itemId: string;
  quantity: number;
  detail: Record<string, unknown>;
};

export type SkillSecretActionResult =
  | {
      ok: true;
      save: SkillSecretSave;
      result?: {
        newlyBound?: boolean;
        success?: boolean;
        item?: SkillSecretItem | null;
        fragmentsGained?: number;
        /** fragmentsGained 가운데 회수 가지로 더 얻은 몫. */
        salvageBonus?: number;
      };
      effects: { economy?: SkillSecretEconomyEffect; apexKindId?: SkillSecretKindId };
    }
  | { ok: false; error: SkillSecretActionError };

const MAX_IIDS = SKILL_SECRET_ITEM_CAP;

function stringList(value: unknown): string[] | null {
  if (!Array.isArray(value) || value.length > MAX_IIDS) return null;
  return value.every((entry) => typeof entry === "string" && entry.length > 0)
    ? (value as string[])
    : null;
}

export function parseSkillSecretActionBody(raw: unknown): SkillSecretActionBody | null {
  if (!raw || typeof raw !== "object") return null;
  const body = raw as Record<string, unknown>;
  // 가지 요청의 탐사망 프리셋 번호. 없으면(예전 화면) 켜진 프리셋을 쓰고, 잘못된 값이면 요청을 거른다.
  if (body.presetIndex !== undefined && !isUnexploredPresetIndex(body.presetIndex)) return null;
  const preset = isUnexploredPresetIndex(body.presetIndex) ? { presetIndex: body.presetIndex } : {};
  const iid = typeof body.iid === "string" && body.iid.length > 0 ? body.iid : null;
  const slot = Number.isInteger(body.slot) ? (body.slot as number) : null;
  switch (body.action) {
    case "equip":
      return slot !== null && iid ? { action: "equip", slot, iid } : null;
    case "unequip":
      return slot !== null ? { action: "unequip", slot } : null;
    case "lock":
      return iid && typeof body.locked === "boolean"
        ? { action: "lock", iid, locked: body.locked }
        : null;
    case "seen":
    case "dismantle":
    case "merge": {
      const iids = stringList(body.iids);
      return iids ? { action: body.action, iids } : null;
    }
    case "craft":
      return isSkillSecretKindId(body.kindId) && isSkillSecretGrade(body.grade)
        ? { action: "craft", kindId: body.kindId, grade: body.grade }
        : null;
    case "branch_allocate":
    case "branch_refund":
      return typeof body.nodeId === "string" && body.nodeId.length > 0
        ? { action: body.action, nodeId: body.nodeId, ...preset }
        : null;
    case "set_target": {
      const poolId = UNEXPLORED_POOL_IDS.find((id) => id === body.poolId);
      const targetId = body.targetId === null || (typeof body.targetId === "string" && body.targetId.length > 0);
      return poolId && targetId
        ? { action: "set_target", poolId, targetId: body.targetId as string | null, ...preset }
        : null;
    }
    default:
      return null;
  }
}

type CharacterSave = Record<string, unknown> & {
  gold?: unknown;
  bankedGold?: unknown;
  materials?: unknown;
};

/** 골드 100만 + 그 무리 특화 재료 10개를 낸 캐릭터 저장. 모자라면 오류. */
function payActionCost(
  character: CharacterSave,
  poolId: UnexploredPoolId,
): { ok: true; character: CharacterSave; materialId: string } | { ok: false; error: "gold" | "material" } {
  const materialId = UNEXPLORED_POOL_BY_ID[poolId].materialId;
  const materials = {
    ...((character.materials && typeof character.materials === "object"
      ? character.materials
      : {}) as Record<string, number>),
  };
  const owned = Math.max(0, Math.floor(Number(materials[materialId]) || 0));
  const payment = spendGoldWalletFirstWithBank(
    Number(character.gold),
    Number(character.bankedGold),
    SKILL_SECRET_ACTION_GOLD,
  );
  if (!payment.ok) return { ok: false, error: "gold" };
  if (owned < SKILL_SECRET_ACTION_MATERIAL) return { ok: false, error: "material" };
  const left = owned - SKILL_SECRET_ACTION_MATERIAL;
  if (left > 0) materials[materialId] = left;
  else delete materials[materialId];
  return {
    ok: true,
    character: { ...character, gold: payment.gold, bankedGold: payment.bankedGold, materials },
    materialId,
  };
}

/** 캐릭터 저장에서 지금 켜진 탐사망 프리셋. 없거나 잘못된 값이면 첫 프리셋이다(parseUnexploredSave와 같다). */
function activeUnexploredPreset(character: CharacterSave): UnexploredPresetIndex {
  const unexplored = character.unexplored as { activePresetIndex?: unknown } | undefined;
  return isUnexploredPresetIndex(unexplored?.activePresetIndex) ? unexplored.activePresetIndex : 0;
}

/** 요청에 프리셋 번호가 있으면 그 번호, 없으면 캐릭터 저장을 잠그고 켜진 프리셋을 읽는다. */
async function requestedPreset(
  tx: DbExecutor,
  userId: string,
  presetIndex: UnexploredPresetIndex | undefined,
): Promise<UnexploredPresetIndex> {
  if (presetIndex !== undefined) return presetIndex;
  return activeUnexploredPreset(await lockSaveForUpdate<CharacterSave>(tx, userId, "character.v2", {}));
}

async function lockSecrets(tx: DbExecutor, userId: string): Promise<SkillSecretSave> {
  return parseSkillSecretSave(
    await lockSaveForUpdate<unknown>(tx, userId, SKILL_SECRETS_SAVE_KEY, {}),
  );
}

export async function runSkillSecretAction(
  tx: DbExecutor,
  userId: string,
  body: SkillSecretActionBody,
  deps: { rng: () => number; now: Date; newIid: () => string },
): Promise<SkillSecretActionResult> {
  if (body.action === "merge" || body.action === "craft") {
    const character = await lockSaveForUpdate<CharacterSave>(tx, userId, "character.v2", {});
    const save = await lockSecrets(tx, userId);
    const outcome =
      body.action === "merge"
        ? mergeSkillSecrets(save, body.iids, deps.rng, deps.newIid(), deps.now, activeUnexploredPreset(character))
        : craftSkillSecret(save, body.kindId, body.grade, deps.rng, deps.newIid(), deps.now);
    if (!outcome.ok) return outcome;
    const poolId =
      "poolId" in outcome ? outcome.poolId : skillSecretKind(outcome.item.kindId)!.poolId;
    const paid = payActionCost(character, poolId);
    if (!paid.ok) return paid;
    await upsertSave(tx, userId, "character.v2", paid.character);
    await upsertSave(tx, userId, SKILL_SECRETS_SAVE_KEY, outcome.save);
    const item = outcome.item;
    const success = "success" in outcome ? outcome.success : true;
    return {
      ok: true,
      save: outcome.save,
      result: { success, item },
      effects: {
        economy: {
          eventType: body.action === "merge" ? "sink.skill_secret.merge" : "sink.skill_secret.craft",
          goldDelta: -SKILL_SECRET_ACTION_GOLD,
          itemKind: "material",
          itemId: paid.materialId,
          quantity: SKILL_SECRET_ACTION_MATERIAL,
          detail:
            "fromGrade" in outcome
              ? { fromGrade: outcome.fromGrade, success }
              : { kindId: body.action === "craft" ? body.kindId : null, grade: item?.grade },
        },
        ...(item?.grade === "apex" ? { apexKindId: item.kindId } : {}),
      },
    };
  }

  if (body.action === "branch_refund") {
    const character = await lockSaveForUpdate<CharacterSave>(tx, userId, "character.v2", {});
    const save = await lockSecrets(tx, userId);
    const presetIndex = body.presetIndex ?? activeUnexploredPreset(character);
    const refunded = refundSecretBranch(save, presetIndex, body.nodeId);
    if ("error" in refunded) return { ok: false, error: refunded.error };
    const cost = UNEXPLORED_REFUND_GOLD_COST * secretBranchRefundCount(save, presetIndex, body.nodeId);
    const payment = spendGold(Number(character.gold) || 0, Number(character.bankedGold) || 0, cost);
    if (!payment.ok) return { ok: false, error: "gold" };
    await upsertSave(tx, userId, "character.v2", { ...character, gold: payment.gold, bankedGold: payment.bankedGold });
    await upsertSave(tx, userId, SKILL_SECRETS_SAVE_KEY, refunded);
    return { ok: true, save: refunded, effects: {} };
  }

  // 분해(회수)와 프리셋 번호 없는 가지 요청은 켜진 탐사망 프리셋을 쓰므로 캐릭터 저장을 먼저 잠근다.
  const presetIndex =
    body.action === "dismantle"
      ? await requestedPreset(tx, userId, undefined)
      : body.action === "branch_allocate" || body.action === "set_target"
        ? await requestedPreset(tx, userId, body.presetIndex)
        : 0;
  const save = await lockSecrets(tx, userId);
  let next: SkillSecretSave;
  let result: NonNullable<Extract<SkillSecretActionResult, { ok: true }>["result"]> | undefined;
  switch (body.action) {
    case "equip": {
      const equipped = equipSkillSecret(save, body.slot, body.iid);
      if (!equipped.ok) return equipped;
      next = equipped.save;
      result = { newlyBound: equipped.newlyBound };
      break;
    }
    case "unequip":
      next = unequipSkillSecret(save, body.slot);
      break;
    case "lock": {
      const locked = setSkillSecretLocked(save, body.iid, body.locked);
      if (!locked) return { ok: false, error: "not_found" };
      next = locked;
      break;
    }
    case "seen":
      next = markSkillSecretsSeen(save, body.iids);
      break;
    case "dismantle": {
      const dismantled = dismantleSkillSecrets(save, body.iids, presetIndex, deps.rng);
      if (!dismantled.ok) return dismantled;
      next = dismantled.save;
      result = { fragmentsGained: dismantled.fragmentsGained, salvageBonus: dismantled.salvageBonus };
      break;
    }
    case "branch_allocate":
    case "set_target": {
      const changed =
        body.action === "branch_allocate"
          ? allocateSecretBranch(save, presetIndex, body.nodeId)
          : setSecretTarget(save, presetIndex, body.poolId, body.targetId);
      if ("error" in changed) return { ok: false, error: changed.error };
      next = changed;
      break;
    }
  }
  if (next !== save) await upsertSave(tx, userId, SKILL_SECRETS_SAVE_KEY, next);
  return { ok: true, save: next, ...(result ? { result } : {}), effects: {} };
}
