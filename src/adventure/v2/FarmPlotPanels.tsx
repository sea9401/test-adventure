"use client";

import { Clock, FlowerTulip, Leaf } from "@phosphor-icons/react";
import { confirmGameAction } from "@/components/ui/gameDialog";
import { SURFACE_CARD, SURFACE_INSET } from "@/components/ui/surfaces";
import {
  canPlantFarmCrop,
  farmCropMasteryGain,
  type FarmCrop,
  type FarmCropId,
  type FarmItemInventory,
  type FarmPlot,
  type FarmSeedInventory,
} from "./farm";
import {
  farmUprootAllConfirmMessage,
  type FarmBusyBatchAction,
} from "./farmBatchActions";
import { FarmItemImage } from "./farmPanelShared";

export function CropSelector({
  crops,
  seeds,
  inventory,
  learnedSkillIds,
  selectedCropId,
  onSelect,
}: {
  crops: FarmCrop[];
  seeds: FarmSeedInventory;
  inventory: FarmItemInventory;
  learnedSkillIds: readonly string[];
  selectedCropId: FarmCropId;
  onSelect: (id: FarmCropId) => void;
}) {
  return (
    <div className="rounded-md border border-zinc-200 bg-white p-3 shadow-sm dark:border-zinc-700 dark:bg-zinc-900">
      <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-zinc-900 dark:text-zinc-100">
        <Leaf size={17} weight="duotone" className="text-emerald-500" />
        씨앗 선택
      </div>
      <div className="grid gap-2 sm:grid-cols-3">
        {crops.map((crop) => {
          const active = crop.id === selectedCropId;
          const locked = !canPlantFarmCrop(crop.id, learnedSkillIds);
          return (
            <button
              key={crop.id}
              type="button"
              onClick={() => {
                if (!locked) onSelect(crop.id);
              }}
              disabled={locked}
              className={`flex min-h-[6.25rem] items-center gap-3 rounded-md border px-3 py-2 text-left transition ${
                active
                  ? "border-emerald-500 bg-emerald-50 text-emerald-950 shadow-sm dark:border-emerald-500 dark:bg-zinc-800 dark:text-emerald-100"
                  : locked
                    ? "cursor-not-allowed border-zinc-200 bg-zinc-50 text-zinc-400 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-500"
                    : "border-zinc-200 bg-white text-zinc-700 hover:border-emerald-300 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:border-emerald-700 dark:hover:bg-zinc-900"
              }`}
            >
              <FarmItemImage itemId={crop.itemId} alt={crop.itemName} />
              <span className="min-w-0">
                <span className="block text-sm font-bold">{crop.seedName}</span>
                <span className="mt-1 block text-xs text-zinc-500 dark:text-zinc-400">
                  {formatDuration(crop.growMs)} · {crop.yieldMin}-{crop.yieldMax}개 · 농사 XP {farmCropMasteryGain(crop.id).toLocaleString("ko-KR")}
                </span>
                {locked ? (
                  <span className="mt-0.5 block text-xs font-semibold text-rose-600 dark:text-rose-300">
                    {crop.requiredSkillName ?? "농부 패시브"} 필요
                  </span>
                ) : null}
                <span
                  className={`mt-1 inline-flex max-w-full flex-wrap rounded bg-zinc-100 px-1.5 py-0.5 text-xs font-semibold dark:bg-zinc-900 ${
                    locked
                      ? "text-zinc-500 dark:text-zinc-400"
                      : "text-emerald-700 dark:text-emerald-300"
                  }`}
                >
                  씨앗 {(seeds[crop.id] ?? 0).toLocaleString("ko-KR")}개 · 작물{" "}
                  {(inventory[crop.itemId] ?? 0).toLocaleString("ko-KR")}개
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function FarmBatchActionPanel({
  cropName,
  harvestCount,
  plantCount,
  fertilizerCount,
  uprootCropNames,
  busyAction,
  onHarvestAll,
  onHarvestAndReplant,
  onPlantAll,
  onFertilizeAll,
  onUprootAll,
}: {
  cropName: string;
  harvestCount: number;
  plantCount: number;
  fertilizerCount: number;
  /** 자라는 중인 칸의 작물 이름(칸마다 하나). 모두 파내기 대상과 확인 문구에 쓴다. */
  uprootCropNames: readonly string[];
  busyAction: FarmBusyBatchAction | null;
  onHarvestAll: () => void;
  /** 수확하고 같은 작물을 다시 심는다. 편의가 열렸을 때만 넘긴다. */
  onHarvestAndReplant?: () => void;
  onPlantAll: () => void;
  onFertilizeAll: () => void;
  onUprootAll: () => void;
}) {
  const busy = busyAction !== null;
  const buttonClass =
    "h-10 rounded-md border border-emerald-300 bg-white px-3 text-sm font-bold text-emerald-700 transition hover:bg-emerald-50 disabled:cursor-not-allowed disabled:border-zinc-200 disabled:bg-zinc-100 disabled:text-zinc-400 dark:border-emerald-800 dark:bg-zinc-900 dark:text-emerald-300 dark:hover:bg-emerald-950 dark:disabled:border-zinc-700 dark:disabled:bg-zinc-900 dark:disabled:text-zinc-500";
  // 칸별 "작물 파내기"와 같은 빨간 테두리. 되돌릴 수 없는 작업이라 다른 일괄 작업과 줄을 나눈다.
  const uprootButtonClass =
    "h-10 w-full rounded-md border border-rose-300 bg-white px-3 text-sm font-bold text-rose-700 transition hover:bg-rose-50 disabled:cursor-not-allowed disabled:border-zinc-200 disabled:bg-zinc-100 disabled:text-zinc-400 sm:w-auto dark:border-rose-800 dark:bg-zinc-900 dark:text-rose-300 dark:hover:bg-rose-950 dark:disabled:border-zinc-700 dark:disabled:bg-zinc-900 dark:disabled:text-zinc-500";
  const uprootCount = uprootCropNames.length;

  const uprootAll = async () => {
    const confirmed = await confirmGameAction({
      title: "작물 모두 파내기",
      message: farmUprootAllConfirmMessage(uprootCropNames),
      confirmLabel: "파내기",
      tone: "danger",
    });
    if (confirmed) onUprootAll();
  };

  return (
    <div
      role="group"
      aria-label="농장 일괄 작업"
      aria-busy={busy}
      className={`${SURFACE_INSET} space-y-2 p-3`}
    >
      <div
        className={`grid gap-2 ${onHarvestAndReplant ? "sm:grid-cols-2" : "sm:grid-cols-3"}`}
      >
        <button
          type="button"
          disabled={busy || harvestCount < 1}
          onClick={onHarvestAll}
          className={buttonClass}
        >
          {busyAction === "harvest"
            ? "모두 수확 중..."
            : `모두 수확 · ${harvestCount}칸`}
        </button>
        {onHarvestAndReplant ? (
          <button
            type="button"
            disabled={busy || harvestCount < 1}
            onClick={onHarvestAndReplant}
            className={buttonClass}
          >
            {busyAction === "replant"
              ? "수확하고 다시 심는 중..."
              : `수확하고 다시 심기 · ${harvestCount}칸`}
          </button>
        ) : null}
        <button
          type="button"
          disabled={busy || plantCount < 1}
          onClick={onPlantAll}
          className={buttonClass}
        >
          {busyAction === "plant"
            ? `${cropName} 모두 심는 중...`
            : `${cropName} 모두 심기 · ${plantCount}칸`}
        </button>
        <button
          type="button"
          disabled={busy || fertilizerCount < 1}
          onClick={onFertilizeAll}
          className={buttonClass}
        >
          {busyAction === "fertilize"
            ? "모두 비료 뿌리는 중..."
            : `모두 비료 뿌리기 · ${fertilizerCount}칸`}
        </button>
      </div>
      <div className="flex justify-end border-t border-zinc-200 pt-2 dark:border-zinc-700">
        <button
          type="button"
          disabled={busy || uprootCount < 1}
          onClick={() => void uprootAll()}
          className={uprootButtonClass}
        >
          {busyAction === "uproot"
            ? "모두 파내는 중..."
            : `모두 파내기 · ${uprootCount}칸`}
        </button>
      </div>
    </div>
  );
}

export function FarmPlotCard({
  plot,
  now,
  crop,
  selectedCrop,
  selectedCropLocked,
  selectedSeedCount,
  busy,
  fertilizerBalance,
  onPlant,
  onHarvest,
  onFertilize,
  onUproot,
}: {
  plot: FarmPlot;
  now: number;
  crop: FarmCrop | null | undefined;
  selectedCrop: FarmCrop | undefined;
  selectedCropLocked: boolean;
  selectedSeedCount: number;
  busy: boolean;
  fertilizerBalance: number;
  onPlant: () => void;
  onHarvest: () => void;
  onFertilize: () => void;
  onUproot: () => void;
}) {
  const ready = !!crop && !!plot.readyAt && plot.readyAt <= now;
  const progress =
    crop && plot.plantedAt && plot.readyAt
      ? Math.max(
          0,
          Math.min(100, ((now - plot.plantedAt) / (plot.readyAt - plot.plantedAt)) * 100),
        )
      : 0;

  return (
    <div className={`${SURFACE_CARD} flex min-h-[18rem] flex-col p-3`}>
      <div className="flex items-center justify-between gap-2">
        <div className="text-sm font-bold text-stone-900 dark:text-stone-100">
          {plotLabel(plot.id)}
        </div>
        <FlowerTulip
          size={18}
          weight="duotone"
          className={crop ? "text-emerald-500" : "text-zinc-400"}
        />
      </div>

      {crop ? (
        <>
          <div className="mt-4 flex items-start gap-3">
            <FarmItemImage itemId={crop.itemId} alt={crop.itemName} />
            <div className="min-w-0">
              <div className="text-lg font-black text-stone-900 dark:text-stone-100">
                {crop.name}
              </div>
              <div className="mt-1 flex items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400">
                <Clock size={13} weight="bold" />
                {ready
                  ? "수확 가능"
                  : `${formatRemaining((plot.readyAt ?? now) - now)} 남음`}
              </div>
            </div>
          </div>
          <div className="mt-4 h-2 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
            <div
              className="h-full rounded-full bg-emerald-500 transition-all"
              style={{ width: `${ready ? 100 : progress}%` }}
            />
          </div>
          <p className="mt-3 line-clamp-2 h-10 overflow-hidden text-xs leading-relaxed text-stone-600 dark:text-stone-300">
            {crop.note}
          </p>
        </>
      ) : (
        <>
          <div className="mt-4 flex items-center gap-3 rounded-md border border-dashed border-zinc-300 bg-zinc-50 px-3 py-4 dark:border-zinc-700 dark:bg-zinc-900">
            {selectedCrop ? (
              <FarmItemImage
                itemId={selectedCrop.itemId}
                alt={selectedCrop.itemName}
                className="h-11 w-11 opacity-60"
              />
            ) : null}
            <div className="min-w-0">
              <div className="text-sm font-bold text-stone-700 dark:text-stone-200">
                빈 밭
              </div>
              <div className="mt-1 text-xs text-stone-500 dark:text-stone-400">
                선택한 씨앗을 1개 소비해 심습니다.
              </div>
            </div>
          </div>
        </>
      )}

      <div
        role="group"
        aria-label={`${plotLabel(plot.id)} 작업`}
        className="mt-auto grid min-h-[4.75rem] grid-rows-[2.25rem_2rem] gap-2"
      >
        {crop ? (
          <button
            type="button"
            onClick={onHarvest}
            disabled={!ready || busy}
            className="h-9 rounded-md bg-emerald-600 px-3 text-sm font-bold text-white transition hover:bg-emerald-500 disabled:cursor-not-allowed disabled:bg-stone-200 disabled:text-stone-500 dark:disabled:bg-zinc-800"
          >
            {busy ? "처리 중..." : ready ? "수확하기" : "재배 중"}
          </button>
        ) : (
          <button
            type="button"
            onClick={onPlant}
            disabled={
              !selectedCrop || selectedCropLocked || selectedSeedCount <= 0 || busy
            }
            className="h-9 rounded-md bg-emerald-600 px-3 text-sm font-bold text-white transition hover:bg-emerald-500 disabled:cursor-not-allowed disabled:bg-stone-200 disabled:text-stone-500 dark:disabled:bg-zinc-800"
          >
            {busy
              ? "심는 중..."
              : selectedCropLocked
                ? `${selectedCrop?.requiredSkillName ?? "농부 패시브"} 필요`
                : selectedSeedCount <= 0
                  ? "씨앗 부족"
                  : `${selectedCrop?.name ?? "작물"} 심기`}
          </button>
        )}

        {crop && !ready ? (
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={onFertilize}
              disabled={busy || plot.fertilized || fertilizerBalance < 1}
              className="h-8 rounded-md border border-emerald-300 bg-white px-2 text-[0.6875rem] font-bold text-emerald-700 disabled:cursor-not-allowed disabled:border-zinc-200 disabled:text-zinc-400 dark:bg-zinc-900"
            >
              {plot.fertilized
                ? "거름 사용 완료"
                : `유기질 거름 사용 · ${fertilizerBalance}`}
            </button>
            <button
              type="button"
              title="씨앗·수확물·비료는 반환되지 않습니다"
              onClick={() => {
                if (
                  window.confirm(
                    `${crop.name}을(를) 파내시겠습니까?\n씨앗·수확물·비료는 반환되지 않습니다.`,
                  )
                ) {
                  onUproot();
                }
              }}
              disabled={busy}
              className="h-8 rounded-md border border-rose-300 bg-white px-2 text-[0.6875rem] font-bold text-rose-700 disabled:cursor-not-allowed disabled:text-zinc-400 dark:bg-zinc-900 dark:text-rose-300"
            >
              작물 파내기
            </button>
          </div>
        ) : (
          <span aria-hidden="true" className="h-8" />
        )}
      </div>
    </div>
  );
}

function plotLabel(id: string): string {
  const n = id.replace("plot-", "");
  return `밭 ${n}`;
}

function formatDuration(ms: number): string {
  const minutes = Math.round(ms / 60000);
  if (minutes < 60) return `${minutes}분`;
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  return remainder > 0 ? `${hours}시간 ${remainder}분` : `${hours}시간`;
}

function formatRemaining(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  if (hours > 0) return `${hours}시간 ${minutes}분`;
  if (minutes > 0) return `${minutes}분 ${seconds}초`;
  return `${seconds}초`;
}
