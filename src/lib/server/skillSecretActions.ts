// 비결 화면의 요청 처리(끼기·빼기·잠금·읽음·분해·합성·제작). 라우트는 인증과 트랜잭션만 맡는다.
//   잠금 순서는 사냥과 같게 character.v2 → skill-secrets.v1 이다(교착 방지).
//   소모 기록과 극의 소식은 커밋 뒤 라우트가 effects를 보고 남긴다.
import { spendGoldWalletFirstWithBank } from "@/adventure/data/v2/coreLoopConfig";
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
  type UnexploredPoolId,
} from "@/adventure/data/v2/unexploredMonsterPools";
import { lockSaveForUpdate, upsertSave, type DbExecutor } from "@/lib/server/savesKv";

export type SkillSecretActionBody =
  | { action: "equip"; slot: number; iid: string }
  | { action: "unequip"; slot: number }
  | { action: "lock"; iid: string; locked: boolean }
  | { action: "seen"; iids: string[] }
  | { action: "dismantle"; iids: string[] }
  | { action: "merge"; iids: string[] }
  | { action: "craft"; kindId: SkillSecretKindId; grade: SkillSecretGrade };

export type SkillSecretActionError =
  | SkillSecretWorkshopError
  | SkillSecretLoadoutError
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
        ? mergeSkillSecrets(save, body.iids, deps.rng, deps.newIid(), deps.now)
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
      const dismantled = dismantleSkillSecrets(save, body.iids, deps.rng);
      if (!dismantled.ok) return dismantled;
      next = dismantled.save;
      result = { fragmentsGained: dismantled.fragmentsGained, salvageBonus: dismantled.salvageBonus };
      break;
    }
  }
  if (next !== save) await upsertSave(tx, userId, SKILL_SECRETS_SAVE_KEY, next);
  return { ok: true, save: next, ...(result ? { result } : {}), effects: {} };
}
