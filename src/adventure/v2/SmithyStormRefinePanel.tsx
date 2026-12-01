"use client";

import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { StatusBanner } from "@/components/ui/StatusBanner";
import {
  SURFACE_ACCENT,
  SURFACE_CARD,
  SURFACE_INSET,
} from "@/components/ui/surfaces";
import type {
  V2EquipInstance,
  V2Equipment,
} from "@/adventure/data/v2/v2Equipment";
import {
  STORM_REFINEMENT_GOLD_COST,
  STORM_REFINEMENT_HEART_COST,
  STORM_REFINEMENT_ROUTE_MATERIAL_COST,
} from "@/adventure/data/v2/stormEquipmentRefinement";
import { CraftQualityStars } from "@/adventure/v2/V2ItemCard";
import { statusToneOf } from "./smithyForgeShared";
import type { Dispatch, SetStateAction } from "react";

export function SmithyStormRefinePanel({
  selectedSlotLabel,
  level,
  selected,
  item,
  setSelectedIid,
  setMsg,
  setStormRefineConfirmOpen,
  refineCurrentPower,
  refinedPower,
  stormMats,
  refineActionDisabled,
  refineable,
  stormMaterialShort,
  spendable,
  busy,
  msg,
}: {
  selectedSlotLabel: string;
  level: number;
  selected: V2EquipInstance;
  item: V2Equipment;
  setSelectedIid: Dispatch<SetStateAction<string | null>>;
  setMsg: Dispatch<SetStateAction<{ kind: "success" | "fail" | "error"; text: string; } | null>>;
  setStormRefineConfirmOpen: Dispatch<SetStateAction<boolean>>;
  refineCurrentPower: number;
  refinedPower: number;
  stormMats: { wreckage: number; gale: number; thunder: number; heart: number; };
  refineActionDisabled: boolean;
  refineable: boolean;
  stormMaterialShort: boolean;
  spendable: number;
  busy: boolean;
  msg: { kind: "success" | "fail" | "error"; text: string; } | null;
}) {
  return (
    <Card padding="sm" className="ui-forge-panel">
      <div className="space-y-3">
        <div className={`${SURFACE_ACCENT} px-3 py-2`}>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[11px] font-semibold text-violet-700 dark:text-violet-300">
                폭풍 개량 작업대 · {selectedSlotLabel}
              </div>
              <div className="mt-0.5 flex min-w-0 flex-wrap items-center gap-1.5 text-sm font-semibold">
                {level > 0 && (
                  <span className="text-amber-600 dark:text-amber-300">
                    +{level}
                  </span>
                )}
                <CraftQualityStars
                  craftQuality={selected.craftQuality}
                  className="shrink-0"
                />
                <span className="truncate">{item.name}</span>
                {selected.stormRefined && (
                  <span className="rounded bg-violet-600 px-1.5 py-px text-[10px] font-semibold text-white">
                    개량 완료
                  </span>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setSelectedIid(null);
                setMsg(null);
                setStormRefineConfirmOpen(false);
              }}
              className="shrink-0 text-xs text-zinc-500 hover:underline dark:text-zinc-400"
            >
              선택 해제
            </button>
          </div>
          <div className="mt-2 grid grid-cols-3 gap-1.5 text-center text-[11px] tabular-nums">
            <div className={`${SURFACE_CARD} rounded-md px-2 py-1`}>
              <div className="text-zinc-500 dark:text-zinc-400">현재 위력</div>
              <div className="font-semibold">{refineCurrentPower}</div>
            </div>
            <div className={`${SURFACE_CARD} rounded-md px-2 py-1`}>
              <div className="text-zinc-500 dark:text-zinc-400">개량 위력</div>
              <div className="font-semibold text-violet-600 dark:text-violet-400">
                {refinedPower}
              </div>
            </div>
            <div className={`${SURFACE_CARD} rounded-md px-2 py-1`}>
              <div className="text-zinc-500 dark:text-zinc-400">결과</div>
              <div className="font-semibold">확정</div>
            </div>
          </div>
        </div>

        <p className="text-xs leading-relaxed text-zinc-600 dark:text-zinc-300">
          이 장비의 고유 효과와 옵션 굴림, 강화 단계, 제작 품질은 그대로
          유지하고 위력만 같은 부위의 6T 기준으로 올립니다. 세트 태그는 붙지
          않아 4세트와 함께 쓰는 특화 단품으로 남습니다.
        </p>

        <div className={`${SURFACE_INSET} grid grid-cols-2 gap-2 px-3 py-2 text-xs tabular-nums sm:grid-cols-4`}>
          {[
            ["부유 합금핵", stormMats.wreckage, STORM_REFINEMENT_ROUTE_MATERIAL_COST],
            ["칼바람 정수", stormMats.gale, STORM_REFINEMENT_ROUTE_MATERIAL_COST],
            ["뇌운 결정", stormMats.thunder, STORM_REFINEMENT_ROUTE_MATERIAL_COST],
            ["폭풍 심장 조각", stormMats.heart, STORM_REFINEMENT_HEART_COST],
          ].map(([label, have, need]) => {
            const enough = Number(have) >= Number(need);
            return (
              <div
                key={String(label)}
                className={
                  enough
                    ? "text-emerald-600 dark:text-emerald-400"
                    : "text-rose-600 dark:text-rose-400"
                }
              >
                <div className="font-medium">{label}</div>
                <div>
                  {have}/{need}
                </div>
              </div>
            );
          })}
        </div>

        <div className="text-xs text-zinc-500 dark:text-zinc-400">
          개량비: {STORM_REFINEMENT_GOLD_COST.toLocaleString()} G · 실패 및
          파괴 없음
        </div>
        <Button
          onClick={() => setStormRefineConfirmOpen(true)}
          disabled={refineActionDisabled}
          variant="primary"
          size="md"
          fullWidth
        >
          {selected.stormRefined
            ? "폭풍 개량 완료"
            : !refineable
              ? "이미 6T 기준 위력"
            : stormMaterialShort
              ? "개량 재료 부족"
              : spendable < STORM_REFINEMENT_GOLD_COST
                ? "골드 부족"
                : busy
                  ? "개량 중…"
                  : "폭풍 개량"}
        </Button>
        {msg && (
          <StatusBanner tone={statusToneOf(msg.kind)}>
            {msg.text}
          </StatusBanner>
        )}
      </div>
    </Card>
  );
}
