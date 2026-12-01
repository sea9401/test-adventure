"use client";

import { EnhanceCatalystToggle } from "./EnhanceCatalystToggle";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { ChoiceButton } from "@/components/ui/ChoiceButton";
import { StatusBanner } from "@/components/ui/StatusBanner";
import { GameIcon } from "@/adventure/v2/GameIcon";
import { SURFACE_ACCENT, SURFACE_CARD } from "@/components/ui/surfaces";
import type {
  V2EquipInstance,
  V2Equipment,
} from "@/adventure/data/v2/v2Equipment";
import {
  SUPERIOR_ENHANCE_STONE_FROM,
  enhanceChoiceName,
  enhanceOutcomeRow,
  isSuperiorEnhanceChoice,
  type EnhanceChoice,
} from "@/adventure/data/v2/v2Enhance";
import { CraftQualityStars, powerNameClass } from "@/adventure/v2/V2ItemCard";
import { EnhancePowerPreview } from "@/adventure/v2/EnhancePowerPreview";
import {
  type EnhanceStoneCounts,
  statusToneOf,
  enhanceChoiceOptions,
} from "./smithyForgeShared";
import type { Dispatch, SetStateAction } from "react";

export function SmithyEnhancePanel({
  selectedSlotLabel,
  level,
  selected,
  item,
  setSelectedIid,
  setMsg,
  setFeedIid,
  curPower,
  nextPower,
  successPct,
  basePower,
  stoneRequired,
  setStone,
  stone,
  stones,
  catalysts,
  useCatalyst,
  setUseCatalyst,
  outcomeRow,
  feedAllowed,
  feedCandidates,
  feedIid,
  enhanceCostLabel,
  uniqueMult,
  doEnhance,
  enhanceActionDisabled,
  enhanceActionLabel,
  msg,
}: {
  selectedSlotLabel: string;
  level: number;
  selected: V2EquipInstance;
  item: V2Equipment;
  setSelectedIid: Dispatch<SetStateAction<string | null>>;
  setMsg: Dispatch<SetStateAction<{ kind: "success" | "fail" | "error"; text: string; } | null>>;
  setFeedIid: Dispatch<SetStateAction<string | null>>;
  curPower: number;
  nextPower: number;
  successPct: number;
  basePower: number;
  stoneRequired: boolean;
  setStone: Dispatch<SetStateAction<EnhanceChoice>>;
  stone: EnhanceChoice;
  stones: EnhanceStoneCounts;
  catalysts: number;
  useCatalyst: boolean;
  setUseCatalyst: Dispatch<SetStateAction<boolean>>;
  outcomeRow: readonly [number, number, number, number];
  feedAllowed: boolean;
  feedCandidates: V2EquipInstance[];
  feedIid: string | null;
  enhanceCostLabel: string;
  uniqueMult: 1 | 2;
  doEnhance: () => Promise<void>;
  enhanceActionDisabled: boolean;
  enhanceActionLabel: string;
  msg: { kind: "success" | "fail" | "error"; text: string; } | null;
}) {
  return (
    <Card padding="sm" className="ui-forge-panel">
      <div className="space-y-2">
        <div className={`${SURFACE_ACCENT} px-3 py-2`}>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                강화 작업대 · {selectedSlotLabel}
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
                setFeedIid(null);
              }}
              className="shrink-0 text-xs text-zinc-500 hover:underline dark:text-zinc-400"
            >
              선택 해제
            </button>
          </div>
          <div className="mt-2 grid grid-cols-3 gap-1.5 text-center text-[11px] tabular-nums">
            <div className={`${SURFACE_CARD} rounded-md px-2 py-1`}>
              <div className="text-zinc-500 dark:text-zinc-400">현재 위력</div>
              <div className="font-semibold">{curPower}</div>
            </div>
            <div className={`${SURFACE_CARD} rounded-md px-2 py-1`}>
              <div className="text-zinc-500 dark:text-zinc-400">다음 위력</div>
              <div className="font-semibold text-emerald-600 dark:text-emerald-400">
                {nextPower}
              </div>
            </div>
            <div className={`${SURFACE_CARD} rounded-md px-2 py-1`}>
              <div className="text-zinc-500 dark:text-zinc-400">성공률</div>
              <div className="font-semibold">{successPct}%</div>
            </div>
          </div>
        </div>
        <>
            <div className="text-sm tabular-nums">
              위력 {curPower} →{" "}
              <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                {nextPower}
              </span>{" "}
              <span className="text-xs text-zinc-500">
                (성공 시 +{level + 1})
              </span>
            </div>
            <EnhancePowerPreview
              key={selected.iid}
              basePower={basePower}
              craftQuality={selected.craftQuality}
              currentLevel={level}
            />
            {/* 강화 방식 — 골드(+7까지) / 강화석. 돌 효과: 붉은=성공↑(도박)·푸른=파괴 완화 */}
            <div
              className={
                level >= SUPERIOR_ENHANCE_STONE_FROM
                  ? "grid grid-cols-2 gap-2"
                  : "flex gap-2"
              }
            >
              {enhanceChoiceOptions(level).map((s) => {
                const disabled = s === "none" && stoneRequired;
                const row = enhanceOutcomeRow(level, s);
                const redTone = s === "red" || s === "superior_red";
                return (
                  <ChoiceButton
                    key={s}
                    disabled={disabled}
                    onClick={() => {
                      setStone(s);
                      if (s === "none" || isSuperiorEnhanceChoice(s)) setFeedIid(null);
                    }}
                    selected={stone === s}
                    tone={s === "none" ? "warning" : redTone ? "danger" : "info"}
                    className="ui-forge-choice flex-1"
                  >
                    <div className="inline-flex items-center gap-1 font-medium">
                      {s === "none" ? (
                        <GameIcon name="Coins" size={15} />
                      ) : (
                        <GameIcon
                          name="Circle"
                          size={12}
                          weight="fill"
                          className={redTone ? "text-rose-500" : "text-sky-500"}
                        />
                      )}
                      {s === "none"
                        ? disabled
                          ? "골드 (+7까지)"
                          : "골드"
                        : enhanceChoiceName(s)}
                    </div>
                    <div className="mt-0.5 tabular-nums text-zinc-500 dark:text-zinc-400">
                      성공 {row[0]}%
                      {row[3] > 0 ? ` · 파괴 ${row[3]}%` : ""}
                    </div>
                    {isSuperiorEnhanceChoice(s) ? (
                      <div className="mt-0.5 text-xs tabular-nums text-zinc-500 dark:text-zinc-400">
                        보유 {stones[s].toLocaleString()}
                      </div>
                    ) : null}
                  </ChoiceButton>
                );
              })}
            </div>
            <EnhanceCatalystToggle
              level={level}
              stone={stone}
              held={catalysts}
              checked={useCatalyst}
              onChange={setUseCatalyst}
            />
            {/* 결과 확률 — 누적 막대: 파트별 색 꽉 찬 칸 + 칸 내 중앙 라벨.
                좁은 칸은 %만(7%↑) 또는 생략(7% 미만 — 색으로만 표시). */}
            <div className="ui-forge-outcome flex h-6 overflow-hidden rounded-md text-[10px] font-semibold tabular-nums text-white">
              {[
                { label: "성공", pct: outcomeRow[0], cls: "bg-emerald-500" },
                {
                  label: "유지",
                  pct: outcomeRow[1],
                  cls: "bg-zinc-400 dark:bg-zinc-600",
                },
                { label: "하락", pct: outcomeRow[2], cls: "bg-amber-500" },
                { label: "파괴", pct: outcomeRow[3], cls: "bg-rose-600" },
              ].map(({ label, pct, cls }) =>
                pct > 0 ? (
                  <div
                    key={label}
                    style={{ width: `${pct}%` }}
                    title={`${label} ${pct}%`}
                    className={`flex items-center justify-center overflow-hidden whitespace-nowrap ${cls}`}
                  >
                    {pct >= 14
                      ? `${label} ${pct}%`
                      : pct >= 7
                        ? `${pct}%`
                        : ""}
                  </div>
                ) : null,
              )}
            </div>
            {/* 먹이 — 동일 장비 소모로 강화석 면제 */}
            {feedAllowed && feedCandidates.length > 0 && (
              <label className="flex items-center gap-2 text-xs text-zinc-600 dark:text-zinc-300">
                <input
                  type="checkbox"
                  checked={!!feedIid}
                  onChange={(e) =>
                    setFeedIid(
                      e.target.checked ? feedCandidates[0].iid : null,
                    )
                  }
                />
                같은 장비 1개를 재료로 (보유 {feedCandidates.length}개,
                강화석 면제)
              </label>
            )}
            <div className="flex items-baseline justify-between text-xs text-zinc-500 dark:text-zinc-400">
              <span className="tabular-nums">
                비용: {enhanceCostLabel}
                {uniqueMult > 1 && " (유니크 ×2)"}
              </span>
              {outcomeRow[3] > 0 && stone !== "blue" && stone !== "superior_blue" && (
                <span className="ui-quest-card is-claimable inline-flex items-center gap-1 font-semibold text-rose-500">
                  <GameIcon name="Warning" size={14} weight="fill" />
                  파괴 위험
                </span>
              )}
              {outcomeRow[3] > 0 && (stone === "blue" || stone === "superior_blue") && (
                <span className="ui-quest-card is-claimable inline-flex items-center gap-1 font-semibold text-rose-500">
                  <GameIcon name="Warning" size={14} weight="fill" />
                  푸른 돌: 파괴 완화
                </span>
              )}
            </div>
            <Button
              onClick={() => void doEnhance()}
              disabled={enhanceActionDisabled}
              variant="warning"
              size="md"
              fullWidth
            >
              {enhanceActionLabel}
            </Button>
        </>
        {msg && (
          <StatusBanner tone={statusToneOf(msg.kind)}>
            {msg.text}
          </StatusBanner>
        )}
      </div>
    </Card>
  );
}
