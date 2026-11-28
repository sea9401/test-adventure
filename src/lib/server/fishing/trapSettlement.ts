// 통발 걷기 한 번의 합산 — 순수 함수. 세이브를 읽고 쓰는 일은 라우트가 한다.
//
// 설계: docs/superpowers/specs/2026-11-29-fishing-trap-design.md §2
// 손낚시와 같이 쓰는 한도(낚시 코인, 어획물)는 걷는 날 기준으로 차감하고 넘는 몫은 버린다.
// 진행도에는 경험치만 더한다. 어획 수와 어종별 마릿수는 누적 목표에 쓰이므로 올리지 않는다.

import { FISH, type FishId } from "@/adventure/data/v2/fish";
import {
  parseFishCodex,
  recordCatch,
  type FishCodex,
} from "@/adventure/v2/fishingCodex";
import {
  addFishingBonusXp,
  fishingLevelRewardCoins,
  fishingXpForCatch,
  parseFishingProgressionWithLevelMigration,
  type FishingProgressionState,
} from "@/adventure/v2/fishingProgression";
import {
  awardFishingCatchItem,
  parseFishingStock,
  type FishingCatchItemId,
  type FishingStock,
} from "@/adventure/v2/fishingStock";
import {
  FISHING_TRAP_CATCH_ITEM_CHANCE_PCT,
  FISHING_TRAP_COIN_PER_FISH,
  FISHING_TRAP_XP_EFFICIENCY,
  type FishingTrapCatch,
} from "@/adventure/v2/fishingTrap";
import {
  applyCappedCatchCoins,
  fishingWalletWithCoins,
  type FishingWallet,
} from "./coins";

export type FishingTrapSpeciesResult = {
  fishId: FishId;
  count: number;
  bestSize: number;
  isNewSpecies: boolean;
};

export type FishingTrapCatchItemResult = {
  id: FishingCatchItemId;
  name: string;
  quantity: number;
};

export type FishingTrapSettlement = {
  stock: FishingStock;
  progress: FishingProgressionState;
  codex: FishCodex;
  wallet: FishingWallet;
  fishCount: number;
  species: FishingTrapSpeciesResult[];
  coinsGained: number;
  /** 하루 한도에 닿아 받지 못한 낚시 코인. */
  coinsLostToCap: number;
  xpGained: number;
  levelBefore: number;
  levelAfter: number;
  levelRewardCoins: number;
  catchItems: FishingTrapCatchItemResult[];
};

export function settleFishingTrap(args: {
  haul: readonly FishingTrapCatch[];
  stockRaw: unknown;
  progressRaw: unknown;
  codexRaw: unknown;
  walletRaw: unknown;
  /** 걷는 날(KST). 한도는 이 날에서 차감한다. */
  dayKey: string;
  now: number;
  rng: () => number;
}): FishingTrapSettlement {
  const { haul, dayKey, now, rng } = args;

  let stock = parseFishingStock(args.stockRaw);
  let codex = parseFishCodex(args.codexRaw);
  const speciesById = new Map<FishId, FishingTrapSpeciesResult>();
  const itemsById = new Map<FishingCatchItemId, FishingTrapCatchItemResult>();
  let baseXp = 0;

  for (const caught of haul) {
    const fish = FISH[caught.fishId];
    baseXp += fishingXpForCatch(caught.fishId);

    const seen = speciesById.get(caught.fishId);
    if (seen) {
      seen.count += 1;
      seen.bestSize = Math.max(seen.bestSize, caught.size);
    } else {
      speciesById.set(caught.fishId, {
        fishId: caught.fishId,
        count: 1,
        bestSize: caught.size,
        isNewSpecies: codex.fish[caught.fishId]?.caughtEver !== true,
      });
    }
    codex = recordCatch(codex, caught.fishId, caught.size, now);

    const roll = awardFishingCatchItem(
      stock,
      fish.tier,
      dayKey,
      rng,
      FISHING_TRAP_CATCH_ITEM_CHANCE_PCT,
    );
    if (roll.awarded) {
      stock = roll.stock;
      const item = itemsById.get(roll.item.id);
      if (item) item.quantity += 1;
      else itemsById.set(roll.item.id, { id: roll.item.id, name: roll.item.name, quantity: 1 });
    }
  }

  const progressBefore = parseFishingProgressionWithLevelMigration(args.progressRaw).state;
  const xp = addFishingBonusXp(
    progressBefore,
    Math.floor(baseXp * FISHING_TRAP_XP_EFFICIENCY),
  );
  let levelRewardCoins = 0;
  for (let level = xp.levelBefore + 1; level <= xp.levelAfter; level += 1) {
    levelRewardCoins += fishingLevelRewardCoins(level);
  }

  const wantedCoins = haul.length * FISHING_TRAP_COIN_PER_FISH;
  const coins = applyCappedCatchCoins(args.walletRaw, wantedCoins, dayKey);
  // 레벨 보상은 챔질 코인이 아니라 하루 한도에 세지 않는다.
  const wallet =
    levelRewardCoins > 0
      ? fishingWalletWithCoins(coins.next, coins.next.coins + levelRewardCoins)
      : coins.next;

  return {
    stock,
    progress: xp.state,
    codex,
    wallet,
    fishCount: haul.length,
    species: [...speciesById.values()],
    coinsGained: coins.awarded,
    coinsLostToCap: wantedCoins - coins.awarded,
    xpGained: xp.xpGained,
    levelBefore: xp.levelBefore,
    levelAfter: xp.levelAfter,
    levelRewardCoins,
    catchItems: [...itemsById.values()],
  };
}
