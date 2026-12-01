"use client";

import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { StatusBanner } from "@/components/ui/StatusBanner";
import { GameIcon } from "@/adventure/v2/GameIcon";
import { SURFACE_INSET } from "@/components/ui/surfaces";
import {
  COMBINE_GOLD_COST,
  REFORGE_COMBINE_COST,
  V2_REFORGE_ENABLED,
} from "@/adventure/data/v2/v2EquipVariance";
import {
  STAMINA_SHARD_COMBINE_COST,
} from "@/adventure/data/v2/staminaPotionCrafting";
import {
  maxForgeCombinationQuantity,
} from "@/adventure/data/v2/forgeCombination";
import {
  ENHANCE_EMBER_BLUE_COST,
  ENHANCE_EMBER_RED_COST,
  TORN_MAP_FRAGMENT_COMBINE_COST,
  type ScavengedCraftRecipeId,
} from "@/adventure/data/v2/scavengedCrafting";
import { huntStageName } from "@/adventure/data/v2/dungeon";
import { RARE_MAP_CAP } from "@/adventure/data/v2/rareMaps";
import {
  SUPERIOR_ENHANCE_STONE_COMBINE_COST,
  SUPERIOR_ENHANCE_STONE_FROM,
  SUPERIOR_ENHANCE_STONES,
} from "@/adventure/data/v2/v2Enhance";
import type { Dispatch, SetStateAction } from "react";
import {
  type CombineRecipeKey,
  type EnhanceStoneCounts,
  statusToneOf,
} from "./smithyForgeShared";

export function SmithyCombinePanel({
  reforgeStones,
  doCombine,
  staminaShards,
  doCombineStaminaPotion,
  scavengedMats,
  doCombineScavenged,
  stones,
  rareMapDepth,
  rareMapCount,
  busy,
  setChosenRareMapDepth,
  rareMapDepthOptions,
  recommendedRareMapDepth,
  spendable,
  combineQuantities,
  setCombineQuantity,
  setCombineMessageKey,
  msg,
  combineMessageKey,
}: {
  reforgeStones: { basic: number; high: number; };
  doCombine: (quantity: number) => Promise<void>;
  staminaShards: number;
  doCombineStaminaPotion: (quantity: number) => Promise<void>;
  scavengedMats: { enhanceEmbers: number; tornMapFragments: number; };
  doCombineScavenged: (recipe: ScavengedCraftRecipeId, materialLabel: string, need: number, outputLabel: string, quantity: number, mapDepth?: number) => Promise<void>;
  stones: EnhanceStoneCounts;
  rareMapDepth: number;
  rareMapCount: number;
  busy: boolean;
  setChosenRareMapDepth: Dispatch<SetStateAction<number | null>>;
  rareMapDepthOptions: number[];
  recommendedRareMapDepth: number;
  spendable: number;
  combineQuantities: Record<CombineRecipeKey, number>;
  setCombineQuantity: (key: CombineRecipeKey, nextValue: number, maxQuantity: number) => void;
  setCombineMessageKey: Dispatch<SetStateAction<CombineRecipeKey | null>>;
  msg: { kind: "success" | "fail" | "error"; text: string; } | null;
  combineMessageKey: CombineRecipeKey | null;
}) {
  return (
    <section className="space-y-2">
      {[
        ...(V2_REFORGE_ENABLED
          ? [
              {
                key: "reforge-stone" as CombineRecipeKey,
                icon: <GameIcon name="Sparkle" size={24} />,
                output: "상급 재련석",
                cost: COMBINE_GOLD_COST,
                mats: [
                  {
                    label: "재련석",
                    iconName: "Wrench" as const,
                    have: reforgeStones.basic,
                    need: REFORGE_COMBINE_COST,
                  },
                ],
                onCombine: doCombine,
              },
            ]
          : []),
        {
          key: "stamina-potion" as CombineRecipeKey,
          icon: <GameIcon name="Flask" size={24} />,
          output: "스태미나 회복약",
          cost: COMBINE_GOLD_COST,
          mats: [
            {
              label: "활력의 파편",
              iconName: "Flask" as const,
              have: staminaShards,
              need: STAMINA_SHARD_COMBINE_COST,
            },
          ],
          onCombine: doCombineStaminaPotion,
        },
        {
          key: "blue-enhance-stone" as CombineRecipeKey,
          icon: <GameIcon name="Diamond" size={24} className="text-blue-500" />,
          output: "푸른 강화석",
          cost: COMBINE_GOLD_COST,
          mats: [
            {
              label: "강화의 불씨",
              iconName: "Sparkle" as const,
              have: scavengedMats.enhanceEmbers,
              need: ENHANCE_EMBER_BLUE_COST,
            },
          ],
          onCombine: (quantity: number) =>
            doCombineScavenged(
              "blue_enhance_stone",
              "강화의 불씨",
              ENHANCE_EMBER_BLUE_COST,
              "푸른 강화석 1개",
              quantity,
            ),
        },
        {
          key: "red-enhance-stone" as CombineRecipeKey,
          icon: <GameIcon name="Diamond" size={24} className="text-red-500" />,
          output: "붉은 강화석",
          cost: COMBINE_GOLD_COST,
          mats: [
            {
              label: "강화의 불씨",
              iconName: "Sparkle" as const,
              have: scavengedMats.enhanceEmbers,
              need: ENHANCE_EMBER_RED_COST,
            },
          ],
          onCombine: (quantity: number) =>
            doCombineScavenged(
              "red_enhance_stone",
              "강화의 불씨",
              ENHANCE_EMBER_RED_COST,
              "붉은 강화석 1개",
              quantity,
            ),
        },
        {
          key: "superior-blue-enhance-stone" as CombineRecipeKey,
          icon: <GameIcon name="Diamond" size={24} className="text-blue-500" />,
          output: SUPERIOR_ENHANCE_STONES.superior_blue.name,
          cost: COMBINE_GOLD_COST,
          mats: [
            {
              label: "푸른 강화석",
              iconName: "Diamond" as const,
              have: stones.blue,
              need: SUPERIOR_ENHANCE_STONE_COMBINE_COST,
            },
          ],
          onCombine: (quantity: number) =>
            doCombineScavenged(
              "superior_blue_enhance_stone",
              "푸른 강화석",
              SUPERIOR_ENHANCE_STONE_COMBINE_COST,
              `${SUPERIOR_ENHANCE_STONES.superior_blue.name} 1개`,
              quantity,
            ),
          extra: (
            <p className="mt-2 border-t border-zinc-200 pt-2 text-xs text-zinc-500 dark:border-zinc-700 dark:text-zinc-400">
              +{SUPERIOR_ENHANCE_STONE_FROM + 1} 도전부터 씁니다. +{SUPERIOR_ENHANCE_STONE_FROM + 1} 도전은 파괴되지 않고, 그 뒤로는 푸른 강화석보다 파괴 확률을 더 낮춥니다.
            </p>
          ),
        },
        {
          key: "superior-red-enhance-stone" as CombineRecipeKey,
          icon: <GameIcon name="Diamond" size={24} className="text-red-500" />,
          output: SUPERIOR_ENHANCE_STONES.superior_red.name,
          cost: COMBINE_GOLD_COST,
          mats: [
            {
              label: "붉은 강화석",
              iconName: "Diamond" as const,
              have: stones.red,
              need: SUPERIOR_ENHANCE_STONE_COMBINE_COST,
            },
          ],
          onCombine: (quantity: number) =>
            doCombineScavenged(
              "superior_red_enhance_stone",
              "붉은 강화석",
              SUPERIOR_ENHANCE_STONE_COMBINE_COST,
              `${SUPERIOR_ENHANCE_STONES.superior_red.name} 1개`,
              quantity,
            ),
          extra: (
            <p className="mt-2 border-t border-zinc-200 pt-2 text-xs text-zinc-500 dark:border-zinc-700 dark:text-zinc-400">
              +{SUPERIOR_ENHANCE_STONE_FROM + 1} 도전부터 씁니다. 성공 확률을 붉은 강화석보다 크게 올리고 파괴 확률은 늘리지 않습니다.
            </p>
          ),
        },
        {
          key: "rare-map" as CombineRecipeKey,
          icon: <GameIcon name="MapTrifold" size={24} />,
          output: "랜덤 희귀 지도",
          cost: COMBINE_GOLD_COST,
          mats: [
            {
              label: "찢어진 지도 조각",
              iconName: "MapTrifold" as const,
              have: scavengedMats.tornMapFragments,
              need: TORN_MAP_FRAGMENT_COMBINE_COST,
            },
          ],
          onCombine: (quantity: number) =>
            doCombineScavenged(
              "rare_map",
              "찢어진 지도 조각",
              TORN_MAP_FRAGMENT_COMBINE_COST,
              "랜덤 희귀 지도 1장",
              quantity,
              rareMapDepth,
            ),
          capacity: Math.max(0, RARE_MAP_CAP - rareMapCount),
          extra: (
            <label className="mt-2 block border-t border-zinc-200 pt-2 text-xs dark:border-zinc-700">
              <span className="mb-1 block font-medium text-zinc-700 dark:text-zinc-200">
                지도 단계
              </span>
              <select
                value={rareMapDepth}
                disabled={busy}
                onChange={(event) =>
                  setChosenRareMapDepth(Number(event.target.value))
                }
                className="min-h-9 w-full rounded-md border border-zinc-300 bg-white px-2 text-sm text-zinc-900 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
              >
                {[...rareMapDepthOptions].reverse().map((depth) => (
                  <option key={depth} value={depth}>
                    {huntStageName(depth)}
                    {depth === recommendedRareMapDepth
                      ? " · 자동 선택"
                      : ""}
                  </option>
                ))}
              </select>
              <span className="mt-1 block text-zinc-500 dark:text-zinc-400">
                정복한 단계만 선택할 수 있으며, 지도는 선택한 단계로 복원됩니다.
              </span>
            </label>
          ),
        },
      ].map((r) => {
        const firstMaterial = r.mats[0];
        const maxQuantity = maxForgeCombinationQuantity({
          materialHave: firstMaterial.have,
          materialCost: firstMaterial.need,
          spendableGold: spendable,
          goldCost: r.cost,
          ...("capacity" in r ? { capacity: r.capacity } : {}),
        });
        const quantity =
          maxQuantity > 0
            ? Math.min(combineQuantities[r.key], maxQuantity)
            : 1;
        const totalGoldCost = r.cost * quantity;
        return (
          <Card key={r.key} padding="sm" className="ui-lift-card">
            <div className="flex flex-wrap items-start gap-3">
              <div className="shrink-0 text-2xl" aria-hidden>
                {r.icon}
              </div>
              <div className="min-w-0 shrink-0">
                <div className="text-base font-semibold leading-snug">{r.output}</div>
                <div
                  className={`mt-0.5 text-sm ${
                    spendable >= totalGoldCost
                      ? "text-zinc-500 dark:text-zinc-400"
                      : "text-red-600 dark:text-red-400"
                  }`}
                >
                  조합비 {totalGoldCost.toLocaleString()} G
                </div>
              </div>
              <div className="w-full space-y-1 border-t border-zinc-200 pt-2 text-sm leading-relaxed tabular-nums dark:border-zinc-700 sm:ml-auto sm:w-auto sm:border-0 sm:pt-0">
                {r.mats.map((m) => {
                  const totalNeed = m.need * quantity;
                  const ok = m.have >= totalNeed;
                  return (
                    <div
                      key={m.label}
                      className={
                        ok
                          ? "text-emerald-600 dark:text-emerald-400"
                          : "text-zinc-400 dark:text-zinc-500"
                      }
                    >
                      <span className="inline-flex items-center gap-1">
                        {ok ? "✓" : "✗"}
                        <GameIcon name={m.iconName} size={13} />
                        {m.label} {m.have}/{totalNeed}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
            {"extra" in r ? r.extra : null}
            <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-zinc-200 pt-3 dark:border-zinc-700">
              <span className="text-xs font-medium text-zinc-600 dark:text-zinc-300">
                수량
              </span>
              <div className={`${SURFACE_INSET} inline-flex min-h-10 items-stretch overflow-hidden p-0`}>
                <button
                  type="button"
                  aria-label={`${r.output} 조합 수량 줄이기`}
                  disabled={busy || quantity <= 1 || maxQuantity < 1}
                  onClick={() =>
                    setCombineQuantity(r.key, quantity - 1, maxQuantity)
                  }
                  className="min-w-10 px-3 text-lg font-semibold text-zinc-700 disabled:text-zinc-300 dark:text-zinc-200 dark:disabled:text-zinc-600"
                >
                  −
                </button>
                <input
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={Math.max(1, maxQuantity)}
                  value={quantity}
                  disabled={busy || maxQuantity < 1}
                  aria-label={`${r.output} 조합 수량`}
                  onFocus={(event) => event.currentTarget.select()}
                  onChange={(event) =>
                    setCombineQuantity(
                      r.key,
                      Number(event.currentTarget.value),
                      maxQuantity,
                    )
                  }
                  className="w-16 border-x border-zinc-200 bg-transparent px-1 text-center text-sm font-semibold tabular-nums outline-none disabled:text-zinc-400 dark:border-zinc-700"
                />
                <button
                  type="button"
                  aria-label={`${r.output} 조합 수량 늘리기`}
                  disabled={
                    busy || maxQuantity < 1 || quantity >= maxQuantity
                  }
                  onClick={() =>
                    setCombineQuantity(r.key, quantity + 1, maxQuantity)
                  }
                  className="min-w-10 px-3 text-lg font-semibold text-zinc-700 disabled:text-zinc-300 dark:text-zinc-200 dark:disabled:text-zinc-600"
                >
                  +
                </button>
              </div>
              <button
                type="button"
                disabled={
                  busy || maxQuantity < 1 || quantity === maxQuantity
                }
                onClick={() =>
                  setCombineQuantity(r.key, maxQuantity, maxQuantity)
                }
                className="min-h-10 rounded-lg border border-zinc-300 bg-white px-3 text-xs font-semibold text-zinc-700 disabled:text-zinc-300 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:disabled:text-zinc-600"
              >
                최대 {maxQuantity.toLocaleString()}
              </button>
              <Button
                onClick={() => {
                  setCombineMessageKey(r.key);
                  void r.onCombine(quantity);
                }}
                disabled={busy || maxQuantity < 1}
                variant="primary"
                size="md"
                className="ml-auto shrink-0"
              >
                {busy ? "…" : `${quantity.toLocaleString()}개 조합 →`}
              </Button>
            </div>
            {msg && combineMessageKey === r.key && (
              <StatusBanner tone={statusToneOf(msg.kind)} className="mt-3" role="status">
                {msg.text}
              </StatusBanner>
            )}
          </Card>
        );
      })}
    </section>
  );
}
