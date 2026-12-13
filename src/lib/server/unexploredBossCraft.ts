import { spendGold } from "@/adventure/data/v2/coreLoopConfig";
import { SUMMON_SCROLL_MATERIAL_ID } from "@/adventure/data/v2/coopBosses";
import {
  UNEXPLORED_BOSSES,
  UNEXPLORED_BOSS_CORE_MATERIAL,
  UNEXPLORED_SUMMON_STONE_GOLD_COST,
  UNEXPLORED_SUMMON_STONE_POOL_MATERIAL_COST,
  UNEXPLORED_SUMMON_STONE_SCROLL_COST,
  UNEXPLORED_SUMMON_STONE_TRACE_COST,
  type UnexploredBossId,
} from "@/adventure/data/v2/unexploredBosses";
import {
  UNEXPLORED_FINAL_BOSS,
  UNEXPLORED_FINAL_BOSS_ID,
  UNEXPLORED_FINAL_BOSS_STONE_COST,
  finalBossStoneGoldCost,
} from "@/adventure/data/v2/unexploredFinalBoss";
import { UNEXPLORED_POOL_BY_ID } from "@/adventure/data/v2/unexploredMonsterPools";
import {
  grantUnexploredAchievements,
  unexploredAchievementCandidates,
} from "@/adventure/data/v2/unexploredProgression";
import {
  parseUnexploredSave,
  type UnexploredCraftReceipt,
  type UnexploredSave,
} from "@/adventure/data/v2/unexploredState";
import { discountedPersonalCraftGoldCost } from "@/lib/server/equipmentLiberationCraftDiscount";

export {
  UNEXPLORED_SUMMON_STONE_GOLD_COST,
  UNEXPLORED_SUMMON_STONE_POOL_MATERIAL_COST,
  UNEXPLORED_SUMMON_STONE_SCROLL_COST,
  UNEXPLORED_SUMMON_STONE_TRACE_COST,
} from "@/adventure/data/v2/unexploredBosses";

export type UnexploredBossCraftCharacter = Record<string, unknown> & {
  gold?: unknown;
  bankedGold?: unknown;
  materials?: unknown;
  unexplored?: unknown;
};

export type UnexploredBossCraftError =
  | "boss_node_required"
  | "insufficient_trace"
  | "insufficient_material"
  | "insufficient_scrolls"
  | "insufficient_gold"
  | "request_conflict";

type CraftedCharacter = UnexploredBossCraftCharacter & {
  gold: number;
  bankedGold: number;
  materials: Record<string, number>;
  unexplored: UnexploredSave;
};

export type UnexploredBossCraftSuccess = {
  ok: true;
  idempotent: boolean;
  character: CraftedCharacter;
  receipt: UnexploredCraftReceipt;
};

function materialInventory(raw: unknown): Record<string, number> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  return Object.fromEntries(
    Object.entries(raw as Record<string, unknown>).flatMap(([id, value]) => {
      const count = Math.max(0, Math.floor(Number(value) || 0));
      return count > 0 ? [[id, count]] : [];
    }),
  );
}

function spendMaterial(
  materials: Record<string, number>,
  materialId: string,
  count: number,
): void {
  const left = (materials[materialId] ?? 0) - count;
  if (left > 0) materials[materialId] = left;
  else delete materials[materialId];
}

export function applyUnexploredBossCraft(
  character: UnexploredBossCraftCharacter,
  bossId: UnexploredBossId,
  requestId: string,
  craftedAt: number,
  liberationDiscountPct: number = 0,
):
  | UnexploredBossCraftSuccess
  | { ok: false; error: UnexploredBossCraftError } {
  const save = parseUnexploredSave(character.unexplored);
  const existing = save.craftReceipts.find(
    (receipt) => receipt.requestId === requestId,
  );
  if (existing) {
    if (existing.bossId !== bossId) {
      return { ok: false, error: "request_conflict" };
    }
    return {
      ok: true,
      idempotent: true,
      character: {
        ...character,
        gold: Math.max(0, Math.floor(Number(character.gold) || 0)),
        bankedGold: Math.max(
          0,
          Math.floor(Number(character.bankedGold) || 0),
        ),
        materials: materialInventory(character.materials),
        unexplored: save,
      },
      receipt: existing,
    };
  }
  if (!save.selectedNodeIds.includes("deep-boss")) {
    return { ok: false, error: "boss_node_required" };
  }

  const boss = UNEXPLORED_BOSSES[bossId];
  const [poolA, poolB] = boss.pools;
  if (
    (save.traces[poolA] ?? 0) < UNEXPLORED_SUMMON_STONE_TRACE_COST ||
    (save.traces[poolB] ?? 0) < UNEXPLORED_SUMMON_STONE_TRACE_COST
  ) {
    return { ok: false, error: "insufficient_trace" };
  }

  const materials = materialInventory(character.materials);
  const materialA = UNEXPLORED_POOL_BY_ID[poolA].materialId;
  const materialB = UNEXPLORED_POOL_BY_ID[poolB].materialId;
  if (
    (materials[materialA] ?? 0) <
      UNEXPLORED_SUMMON_STONE_POOL_MATERIAL_COST ||
    (materials[materialB] ?? 0) < UNEXPLORED_SUMMON_STONE_POOL_MATERIAL_COST
  ) {
    return { ok: false, error: "insufficient_material" };
  }
  if (
    (materials[SUMMON_SCROLL_MATERIAL_ID] ?? 0) <
    UNEXPLORED_SUMMON_STONE_SCROLL_COST
  ) {
    return { ok: false, error: "insufficient_scrolls" };
  }
  const baseGoldCost = UNEXPLORED_SUMMON_STONE_GOLD_COST;
  const goldCost = discountedPersonalCraftGoldCost(
    baseGoldCost,
    liberationDiscountPct,
  );
  const payment = spendGold(
    Number(character.gold) || 0,
    Number(character.bankedGold) || 0,
    goldCost,
  );
  if (!payment.ok) return { ok: false, error: "insufficient_gold" };

  spendMaterial(
    materials,
    materialA,
    UNEXPLORED_SUMMON_STONE_POOL_MATERIAL_COST,
  );
  spendMaterial(
    materials,
    materialB,
    UNEXPLORED_SUMMON_STONE_POOL_MATERIAL_COST,
  );
  spendMaterial(
    materials,
    SUMMON_SCROLL_MATERIAL_ID,
    UNEXPLORED_SUMMON_STONE_SCROLL_COST,
  );
  materials[boss.summonMaterialId] =
    (materials[boss.summonMaterialId] ?? 0) + 1;

  const nextTraces = { ...save.traces };
  for (const poolId of boss.pools) {
    const left = (nextTraces[poolId] ?? 0) - UNEXPLORED_SUMMON_STONE_TRACE_COST;
    if (left > 0) nextTraces[poolId] = left;
    else delete nextTraces[poolId];
  }
  const receipt: UnexploredCraftReceipt = {
    requestId,
    bossId,
    craftedAt: Math.max(0, Math.floor(craftedAt)),
    baseGoldCost,
    goldCost,
    liberationDiscountPct: Math.min(
      100,
      Math.max(0, liberationDiscountPct),
    ),
  };
  const achievement = grantUnexploredAchievements(
    { ...save, traces: nextTraces },
    unexploredAchievementCandidates({ summonStoneCrafted: true }),
  );
  const unexplored = parseUnexploredSave({
    ...achievement.save,
    craftReceipts: [...achievement.save.craftReceipts, receipt],
  });
  return {
    ok: true,
    idempotent: false,
    character: {
      ...character,
      gold: payment.gold,
      bankedGold: payment.bankedGold,
      materials,
      unexplored,
    },
    receipt,
  };
}

/** 재시도 요청이면 이미 만든 결과를 그대로 돌려준다. 같은 요청 id를 다른 보스에 썼으면 충돌이다. */
function replayedCraft(
  character: UnexploredBossCraftCharacter,
  save: UnexploredSave,
  bossId: string,
  requestId: string,
): UnexploredBossCraftSuccess | { ok: false; error: "request_conflict" } | null {
  const existing = save.craftReceipts.find((receipt) => receipt.requestId === requestId);
  if (!existing) return null;
  if (existing.bossId !== bossId) return { ok: false, error: "request_conflict" };
  return {
    ok: true,
    idempotent: true,
    character: {
      ...character,
      gold: Math.max(0, Math.floor(Number(character.gold) || 0)),
      bankedGold: Math.max(0, Math.floor(Number(character.bankedGold) || 0)),
      materials: materialInventory(character.materials),
      unexplored: save,
    },
    receipt: existing,
  };
}

/**
 * 미답의 왕 소환석 제작. 우두머리 핵과 골드만 쓰고 탐사망 노드·흔적 조건은 없다.
 * 소환 조건(여섯 우두머리 처치)은 소환할 때 확인한다. 소환석은 거래할 수 있어서 조건 전에도 만들 수 있다.
 */
export function applyUnexploredFinalBossCraft(
  character: UnexploredBossCraftCharacter,
  requestId: string,
  craftedAt: number,
  liberationDiscountPct: number = 0,
):
  | UnexploredBossCraftSuccess
  | { ok: false; error: UnexploredBossCraftError } {
  const save = parseUnexploredSave(character.unexplored);
  const replayed = replayedCraft(character, save, UNEXPLORED_FINAL_BOSS_ID, requestId);
  if (replayed) return replayed;

  const materials = materialInventory(character.materials);
  const coreId = UNEXPLORED_BOSS_CORE_MATERIAL.id;
  if ((materials[coreId] ?? 0) < UNEXPLORED_FINAL_BOSS_STONE_COST.bossCore) {
    return { ok: false, error: "insufficient_material" };
  }
  const baseGoldCost = UNEXPLORED_FINAL_BOSS_STONE_COST.gold;
  const goldCost = finalBossStoneGoldCost(liberationDiscountPct);
  const payment = spendGold(Number(character.gold) || 0, Number(character.bankedGold) || 0, goldCost);
  if (!payment.ok) return { ok: false, error: "insufficient_gold" };

  spendMaterial(materials, coreId, UNEXPLORED_FINAL_BOSS_STONE_COST.bossCore);
  const stoneId = UNEXPLORED_FINAL_BOSS.summonMaterialId;
  materials[stoneId] = (materials[stoneId] ?? 0) + 1;

  const receipt: UnexploredCraftReceipt = {
    requestId,
    bossId: UNEXPLORED_FINAL_BOSS_ID,
    craftedAt: Math.max(0, Math.floor(craftedAt)),
    baseGoldCost,
    goldCost,
    liberationDiscountPct: Math.min(100, Math.max(0, liberationDiscountPct)),
  };
  const achievement = grantUnexploredAchievements(
    save,
    unexploredAchievementCandidates({ summonStoneCrafted: true }),
  );
  const unexplored = parseUnexploredSave({
    ...achievement.save,
    craftReceipts: [...achievement.save.craftReceipts, receipt],
  });
  return {
    ok: true,
    idempotent: false,
    character: { ...character, gold: payment.gold, bankedGold: payment.bankedGold, materials, unexplored },
    receipt,
  };
}
