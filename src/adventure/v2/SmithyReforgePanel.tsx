"use client";

import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { ChoiceButton } from "@/components/ui/ChoiceButton";
import { StatusBanner } from "@/components/ui/StatusBanner";
import { GameIcon } from "@/adventure/v2/GameIcon";
import { SURFACE_CARD, SURFACE_INSET } from "@/components/ui/surfaces";
import type {
  V2EquipInstance,
  V2Equipment,
} from "@/adventure/data/v2/v2Equipment";
import type { ReforgeStoneId } from "@/adventure/data/v2/v2EquipVariance";
import {
  QualityPctText,
  CraftQualityStars,
  powerNameClass,
} from "@/adventure/v2/V2ItemCard";
import { statusToneOf } from "./smithyForgeShared";
import type { Dispatch, SetStateAction } from "react";

export function SmithyReforgePanel({
  selectedSlotLabel,
  level,
  selected,
  item,
  setSelectedIid,
  setMsg,
  curRollPower,
  curQuality,
  reforgeable,
  setReforgeStone,
  reforgeStone,
  reforgeStones,
  reforgeCostLabel,
  doReforge,
  reforgeActionDisabled,
  reforgeActionLabel,
  msg,
}: {
  selectedSlotLabel: string;
  level: number;
  selected: V2EquipInstance;
  item: V2Equipment;
  setSelectedIid: Dispatch<SetStateAction<string | null>>;
  setMsg: Dispatch<SetStateAction<{ kind: "success" | "fail" | "error"; text: string; } | null>>;
  curRollPower: number;
  curQuality: number | null;
  reforgeable: boolean;
  setReforgeStone: Dispatch<SetStateAction<ReforgeStoneId>>;
  reforgeStone: ReforgeStoneId;
  reforgeStones: { basic: number; high: number; };
  reforgeCostLabel: string;
  doReforge: () => Promise<void>;
  reforgeActionDisabled: boolean;
  reforgeActionLabel: string;
  msg: { kind: "success" | "fail" | "error"; text: string; } | null;
}) {
  return (
    <Card padding="sm" className="ui-forge-panel">
      <div className="space-y-2">
        <div className={`${SURFACE_INSET} px-3 py-2`}>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[11px] font-semibold text-indigo-700 dark:text-indigo-300">
                재련 작업대 · {selectedSlotLabel}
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
                <span
                  className={`truncate ${powerNameClass(item, selected.roll, selected.enhance, selected.craftQuality)}`}
                >
                  {item.name}
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setSelectedIid(null);
                setMsg(null);
              }}
              className="shrink-0 text-xs text-zinc-500 hover:underline dark:text-zinc-400"
            >
              선택 해제
            </button>
          </div>
          <div className="mt-2 grid grid-cols-3 gap-1.5 text-center text-[11px] tabular-nums">
            <div className={`${SURFACE_CARD} rounded-md px-2 py-1`}>
              <div className="text-zinc-500 dark:text-zinc-400">현재 위력</div>
              <div className="font-semibold">{curRollPower}</div>
            </div>
            <div className={`${SURFACE_CARD} rounded-md px-2 py-1`}>
              <div className="text-zinc-500 dark:text-zinc-400">품질</div>
              <div className="font-semibold">
                {curQuality != null ? (
                  <QualityPctText pct={curQuality} />
                ) : (
                  <span className="text-zinc-500 dark:text-zinc-400">—%</span>
                )}
              </div>
            </div>
            <div className={`${SURFACE_CARD} rounded-md px-2 py-1`}>
              <div className="text-zinc-500 dark:text-zinc-400">강화 단계</div>
              <div className="font-semibold">+{level}</div>
            </div>
          </div>
        </div>
        {!reforgeable ? (
          <p className="text-sm text-zinc-500 dark:text-zinc-400">
            이 장비는 재련할 수 없습니다 (굴림 편차가 없는 장비).
          </p>
        ) : (
          <>
            <div className="text-sm tabular-nums">
              위력 {curRollPower} · 품질{" "}
              {curQuality != null ? (
                <span className="inline-flex items-center gap-1">
                  <QualityPctText pct={curQuality} className="font-semibold" />
                </span>
              ) : (
                <span className="font-semibold text-zinc-500 dark:text-zinc-400">
                  —%
                </span>
              )}
            </div>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              골드와 재련석으로 옵션 굴림을 다시 돌립니다. 결과는 무조건
              적용되며 되돌릴 수 없습니다(도박). 강화 단계는 유지됩니다.
            </p>
            {/* 재련석 선택 — 일반(현 굴림) / 상급(고품질 확률↑) */}
            <div className="flex gap-2">
              {(["basic", "high"] as const).map((s) => (
                <ChoiceButton
                  key={s}
                  onClick={() => setReforgeStone(s)}
                  selected={reforgeStone === s}
                  tone={s === "high" ? "primary" : "neutral"}
                  className="ui-forge-choice flex-1"
                >
                  <div className="inline-flex items-center gap-1 font-medium">
                    <GameIcon
                      name={s === "high" ? "Sparkle" : "Wrench"}
                      size={14}
                    />
                    {s === "high" ? "상급 재련석" : "재련석"}
                  </div>
                  <div className="mt-0.5 tabular-nums text-zinc-500 dark:text-zinc-400">
                    {s === "high" ? "고품질 확률↑" : "기본"} · 보유{" "}
                    {reforgeStones[s]}
                  </div>
                </ChoiceButton>
              ))}
            </div>
            <div className="flex items-baseline justify-between text-xs text-zinc-500 dark:text-zinc-400">
              <span className="tabular-nums">
                비용: {reforgeCostLabel}
              </span>
              <span className="inline-flex items-center gap-1 font-semibold text-amber-500">
                <GameIcon name="Warning" size={14} weight="fill" />
                더 나빠질 수 있음
              </span>
            </div>
            <Button
              onClick={() => void doReforge()}
              disabled={reforgeActionDisabled}
              variant="primary"
              size="md"
              fullWidth
            >
              {reforgeActionLabel}
            </Button>
          </>
        )}
        {msg && (
          <StatusBanner tone={statusToneOf(msg.kind)}>
            {msg.text}
          </StatusBanner>
        )}
      </div>
    </Card>
  );
}
