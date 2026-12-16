"use client";

import { useState } from "react";
import { GameIcon } from "@/adventure/v2/GameIcon";
import { sortHuntRareMaps } from "@/adventure/v2/RareMapQuickEntry";
import { huntStageName } from "@/adventure/data/v2/dungeon";
import { maxForgeCombinationQuantity } from "@/adventure/data/v2/forgeCombination";
import {
  RARE_MAP_CAP,
  RARE_MAP_KINDS,
  RARE_MAP_TTL_MS,
  type RareMapInstance,
  type RareMapKindId,
} from "@/adventure/data/v2/rareMaps";
import {
  TORN_MAP_FRAGMENT_COMBINE_COST,
  craftedRareMapDepthOptions,
} from "@/adventure/data/v2/scavengedCrafting";
import { COMBINE_GOLD_COST } from "@/adventure/data/v2/v2EquipVariance";
import { Button } from "@/components/ui/Button";

/** 사냥 화면의 지도 조합에 쓰는 보유량. `/api/v2/me/rare-maps`가 지도 목록과 함께 준다. */
export type RareMapCombineStock = { fragments: number; spendableGold: number };

export type RareMapCombineResult = {
  rareMaps: RareMapInstance[];
  fragmentsLeft: number;
  goldCost: number;
};

/**
 * 사냥 화면에 지도 조합 단추를 띄울지 정한다. 들어갈 지도가 있으면 같은 자리에 희귀 탐사 단추가
 * 나오므로 조합은 지도를 다 쓴 뒤에만 보인다. 골드가 모자란 경우는 조합 칸에서 이유를 알린다.
 */
export function canCombineRareMaps({
  fragments,
  heldMaps,
}: {
  fragments: number;
  heldMaps: readonly RareMapInstance[];
}): boolean {
  return (
    fragments >= TORN_MAP_FRAGMENT_COMBINE_COST &&
    heldMaps.length < RARE_MAP_CAP &&
    sortHuntRareMaps(heldMaps).length === 0
  );
}

/** 조합으로 나온 지도를 종류별로 묶은 문구. 예: "낡은 탐사로 2장, 비밀 상점 지도 1장". */
export function combinedRareMapsText(maps: readonly RareMapInstance[]): string {
  const counts = new Map<RareMapKindId, number>();
  for (const map of maps) counts.set(map.kind, (counts.get(map.kind) ?? 0) + 1);
  return [...counts]
    .map(([kind, count]) => `${RARE_MAP_KINDS[kind].name} ${count}장`)
    .join(", ");
}

/** 희귀 탐사 단추와 같은 자리에 놓는 지도 조합 단추. 누르면 버튼 줄 위로 조합 칸이 펼쳐진다. */
export function RareMapCombineButton({
  fragments,
  open,
  disabled,
  onToggle,
}: {
  fragments: number;
  open: boolean;
  disabled: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      disabled={disabled}
      aria-label={`지도 조합, 찢어진 지도 조각 ${fragments.toLocaleString()}개`}
      aria-expanded={open}
      data-rare-map-combine-button
      className="ui-game-button flex size-[3.25rem] shrink-0 flex-col items-center justify-center gap-0.5 rounded-lg border border-amber-500 bg-white text-amber-700 hover:bg-amber-50 disabled:opacity-50 dark:border-amber-600 dark:bg-zinc-900 dark:text-amber-300 dark:hover:bg-zinc-800"
    >
      <GameIcon name="MapTrifold" size={18} className="shrink-0" />
      <span className="text-xs font-bold leading-none">조합</span>
    </button>
  );
}

const ERROR_TEXT: Record<string, string> = {
  insufficient_material: "찢어진 지도 조각이 부족합니다.",
  insufficient_gold: "골드가 부족합니다.",
  rare_map_full: `희귀 지도는 ${RARE_MAP_CAP}장까지만 가질 수 있습니다.`,
  invalid_map_depth: "지도 단계를 다시 선택해 주세요.",
  rate_limited: "요청이 많습니다. 잠시 뒤 다시 시도해 주세요.",
};
const RETRY_TEXT = "조합하지 못했습니다. 다시 시도해 주세요.";

const STEP_BUTTON =
  "min-w-11 text-lg font-semibold text-zinc-700 disabled:text-zinc-300 dark:text-zinc-200 dark:disabled:text-zinc-600";

/**
 * 조합 단추를 눌렀을 때 버튼 줄 위로 펼치는 조합 칸. 비용과 결과는 대장간의 지도 조합과 같다.
 * 지도는 다섯 장까지만 들 수 있어 수량은 만들 수 있는 최대에서 시작한다.
 */
export function RareMapCombinePanel({
  fragments,
  spendableGold,
  capacity,
  frontierDepth,
  defaultDepth,
  onCombined,
}: RareMapCombineStock & {
  /** 희귀 지도를 더 가질 수 있는 장수. */
  capacity: number;
  frontierDepth: number;
  defaultDepth: number;
  onCombined: (result: RareMapCombineResult) => void;
}) {
  const [chosenDepth, setChosenDepth] = useState(defaultDepth);
  const [chosenQuantity, setChosenQuantity] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const limits = {
    materialHave: fragments,
    materialCost: TORN_MAP_FRAGMENT_COMBINE_COST,
    goldCost: COMBINE_GOLD_COST,
    capacity,
  };
  const maxQuantity = maxForgeCombinationQuantity({ ...limits, spendableGold });
  const quantity = Math.max(1, Math.min(chosenQuantity ?? maxQuantity, maxQuantity));
  const goldShort = spendableGold < COMBINE_GOLD_COST;

  const combine = async () => {
    if (busy || maxQuantity < 1) return;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/v2/me/scavenged-crafting", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ recipe: "rare_map", quantity, depth: chosenDepth }),
      });
      const data = (await response.json()) as {
        ok?: boolean;
        error?: string;
        rareMaps?: RareMapInstance[];
        materialLeft?: number;
        goldCost?: number;
      };
      if (!data.ok || !data.rareMaps) {
        setError(ERROR_TEXT[data.error ?? ""] ?? RETRY_TEXT);
        return;
      }
      onCombined({
        rareMaps: data.rareMaps,
        fragmentsLeft: data.materialLeft ?? 0,
        goldCost: data.goldCost ?? 0,
      });
    } catch {
      setError(RETRY_TEXT);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-label="지도 조합" data-rare-map-combine className="mb-3 space-y-2">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-sm font-bold">지도 조합</h3>
        <span className="text-xs tabular-nums text-zinc-500 dark:text-zinc-400">
          찢어진 지도 조각 {fragments.toLocaleString()}개
        </span>
      </div>
      <div className="flex items-stretch gap-2">
        <select
          aria-label="지도 단계"
          value={chosenDepth}
          disabled={busy}
          onChange={(event) => setChosenDepth(Number(event.target.value))}
          className="min-h-11 min-w-0 flex-1 rounded-lg border border-zinc-300 bg-white px-2 text-sm text-zinc-900 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
        >
          {craftedRareMapDepthOptions(frontierDepth)
            .reverse()
            .map((depth) => (
              <option key={depth} value={depth}>
                {huntStageName(depth)}
              </option>
            ))}
        </select>
        <div className="flex shrink-0 items-stretch rounded-lg border border-zinc-300 dark:border-zinc-700">
          <button
            type="button"
            aria-label="조합 수량 줄이기"
            disabled={busy || quantity <= 1}
            onClick={() => setChosenQuantity(quantity - 1)}
            className={STEP_BUTTON}
          >
            −
          </button>
          <span className="flex min-w-9 items-center justify-center text-sm font-semibold tabular-nums">
            {quantity}장
          </span>
          <button
            type="button"
            aria-label="조합 수량 늘리기"
            disabled={busy || quantity >= maxQuantity}
            onClick={() => setChosenQuantity(quantity + 1)}
            className={STEP_BUTTON}
          >
            +
          </button>
        </div>
      </div>
      <Button
        variant="soft"
        size="md"
        fullWidth
        disabled={busy || maxQuantity < 1}
        onClick={() => void combine()}
        className="tabular-nums"
      >
        {quantity}장 조합 · 조각 {quantity * TORN_MAP_FRAGMENT_COMBINE_COST}개,{" "}
        {(quantity * COMBINE_GOLD_COST).toLocaleString()} G
      </Button>
      {error ? (
        <p role="alert" className="text-xs text-rose-600 dark:text-rose-400">
          {error}
        </p>
      ) : (
        <p className="text-xs text-zinc-500 dark:text-zinc-400">
          {goldShort
            ? `골드가 부족합니다. 한 장에 ${COMBINE_GOLD_COST.toLocaleString()} G가 듭니다.`
            : `지도 종류는 무작위이고, 조합한 뒤 ${RARE_MAP_TTL_MS / 60_000}분 안에 써야 합니다.`}
        </p>
      )}
    </section>
  );
}
