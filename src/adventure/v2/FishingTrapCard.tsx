"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { SURFACE_INSET } from "@/components/ui/surfaces";
import type { FishId } from "@/adventure/data/v2/fish";
import {
  FISHING_SPOTS,
  FISHING_SPOT_IDS,
  type FishingSpotId,
} from "@/adventure/data/v2/fishingSpots";
import {
  FISHING_TRAP_CAPACITY,
  FISHING_TRAP_DURATION_MS,
  fishingTrapCaughtCount,
} from "./fishingTrap";
import type { FishingCatchItemId } from "./fishingStock";
import { sharedNetworkLimitMessage } from "./sharedNetworkLimit";

/** 놓인 통발. 시각은 기기 시계 기준으로 옮긴 값이다. */
export type FishingTrapView = {
  spotId: FishingSpotId;
  spotName: string;
  placedAt: number;
  fullAt: number;
} | null;

export type FishingTrapResultView = {
  spotId: FishingSpotId;
  spotName: string;
  fishCount: number;
  species: Array<{
    fishId: FishId;
    name: string;
    count: number;
    bestSize: number;
    isNewSpecies: boolean;
  }>;
  coinsGained: number;
  coinsLostToCap: number;
  xpGained: number;
  levelBefore: number;
  levelAfter: number;
  levelRewardCoins: number;
  catchItems: Array<{ id: FishingCatchItemId; name: string; quantity: number }>;
};

const DURATION_HOURS = FISHING_TRAP_DURATION_MS / (60 * 60 * 1_000);

function remainingLabel(readyAt: number, now: number): string {
  const total = Math.max(0, Math.ceil((readyAt - now) / 1_000));
  const hours = Math.floor(total / 3_600);
  const minutes = Math.floor(total / 60) % 60;
  const seconds = total % 60;
  const tail = `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  return hours > 0 ? `${hours}:${tail}` : `${minutes}:${String(seconds).padStart(2, "0")}`;
}

// 낚시터 화면의 통발 카드. 상태는 놓지 않음 · 담기는 중 · 가득 참 셋이고, 걷은 결과를 같은 카드에 보인다.
export function FishingTrapCard({
  trap,
  result,
  loading,
  defaultSpotId,
  onPlace,
  onCollect,
}: {
  trap: FishingTrapView;
  result: FishingTrapResultView | null;
  loading: boolean;
  defaultSpotId: FishingSpotId;
  onPlace: (spotId: FishingSpotId) => Promise<void>;
  onCollect: (replace: boolean) => Promise<void>;
}) {
  const [now, setNow] = useState(() => Date.now());
  const [spotId, setSpotId] = useState<FishingSpotId>(defaultSpotId);
  const [error, setError] = useState<string | null>(null);
  const caught = trap ? fishingTrapCaughtCount(trap.placedAt, now) : 0;
  const full = caught >= FISHING_TRAP_CAPACITY;
  const filling = Boolean(trap) && !full;

  useEffect(() => {
    if (!filling) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1_000);
    return () => window.clearInterval(timer);
  }, [filling]);

  const run = (action: () => Promise<void>, fallback: string) => {
    setError(null);
    void action().catch((caughtError: unknown) => {
      setError(sharedNetworkLimitMessage(caughtError) ?? fallback);
    });
  };
  const collect = (replace: boolean) =>
    run(() => onCollect(replace), "통발을 걷지 못했습니다. 잠시 뒤 다시 시도해 주세요.");

  const newSpecies = result?.species.filter((row) => row.isNewSpecies) ?? [];

  return (
    <Card padding="md" className="space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-extrabold">통발</h2>
          <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
            놓아 두면 {DURATION_HOURS}시간 동안 {FISHING_TRAP_CAPACITY}마리가 담깁니다. 통발이 놓여 있는
            동안에는 손낚시를 할 수 없습니다.
          </p>
        </div>
        <span className="shrink-0 rounded-full border border-zinc-300 bg-zinc-50 px-2 py-1 text-xs font-bold text-zinc-600 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-300">
          {DURATION_HOURS}시간
        </span>
      </div>

      {!trap ? (
        <>
          <div className="grid grid-cols-3 gap-2" aria-label="통발을 놓을 낚시터">
            {FISHING_SPOT_IDS.map((id) => {
              const selected = id === spotId;
              return (
                <button
                  key={id}
                  type="button"
                  aria-pressed={selected}
                  disabled={loading}
                  onClick={() => setSpotId(id)}
                  className={`${SURFACE_INSET} min-h-11 rounded-md border px-2 py-2 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${
                    selected
                      ? "border-emerald-500 ring-1 ring-emerald-500"
                      : "border-zinc-200 hover:border-zinc-400 dark:border-zinc-700 dark:hover:border-zinc-500"
                  }`}
                >
                  {FISHING_SPOTS[id].shortName}
                </button>
              );
            })}
          </div>
          <Button
            disabled={loading}
            onClick={() =>
              run(() => onPlace(spotId), "통발을 놓지 못했습니다. 잠시 뒤 다시 시도해 주세요.")
            }
            variant="primary"
            size="md"
            fullWidth
          >
            {FISHING_SPOTS[spotId].name}에 통발 놓기
          </Button>
        </>
      ) : (
        <>
          <div className={`${SURFACE_INSET} space-y-2 p-3 text-xs`}>
            <div className="flex min-w-0 items-center justify-between gap-3">
              <span title={trap.spotName} className="min-w-0 truncate font-semibold">
                {trap.spotName}
              </span>
              <span className="shrink-0 whitespace-nowrap font-bold tabular-nums">
                {full ? "통발이 가득 찼습니다" : `남은 시간 ${remainingLabel(trap.fullAt, now)}`}
              </span>
            </div>
            <div
              aria-hidden="true"
              className="h-1.5 overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800"
            >
              <div
                className="h-full rounded-full bg-primary"
                style={{ width: `${Math.round((caught / FISHING_TRAP_CAPACITY) * 100)}%` }}
              />
            </div>
            <div className="text-zinc-500 dark:text-zinc-400">
              {full
                ? `물고기 ${FISHING_TRAP_CAPACITY}마리가 담겨 있습니다. 걷기 전에는 더 담기지 않습니다.`
                : `지금까지 담긴 물고기 ${caught}마리 · 다 차면 ${FISHING_TRAP_CAPACITY}마리`}
            </div>
          </div>
          <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
            <Button
              disabled={loading || caught <= 0}
              onClick={() => collect(true)}
              variant={full ? "primary" : "secondary"}
              size="md"
              fullWidth
            >
              {full ? "걷고 다시 놓기" : "지금 걷고 다시 놓기"}
            </Button>
            <Button
              disabled={loading || caught <= 0}
              onClick={() => collect(false)}
              variant="ghost"
              size="md"
            >
              걷기만
            </Button>
          </div>
        </>
      )}

      {error ? (
        <p role="alert" className="text-center text-xs font-semibold text-rose-600 dark:text-rose-400">
          {error}
        </p>
      ) : null}

      {result ? (
        <div className={`${SURFACE_INSET} space-y-2 p-3 text-xs`}>
          <div className="font-bold">
            {result.spotName} 통발에서 물고기 {result.fishCount.toLocaleString()}마리
          </div>
          <div className="flex flex-wrap gap-1.5">
            <span className="rounded-full bg-amber-100 px-2 py-0.5 font-bold tabular-nums text-amber-900 dark:bg-amber-950 dark:text-amber-200">
              낚시 코인 +{result.coinsGained.toLocaleString()}
            </span>
            <span className="rounded-full bg-sky-100 px-2 py-0.5 font-bold tabular-nums text-sky-900 dark:bg-sky-950 dark:text-sky-200">
              낚시 경험치 +{result.xpGained.toLocaleString()}
            </span>
          </div>
          {result.catchItems.length > 0 ? (
            <div className="font-semibold">
              {result.catchItems
                .map((item) => `${item.name} +${item.quantity.toLocaleString()}`)
                .join(" · ")}
            </div>
          ) : null}
          {result.levelAfter > result.levelBefore ? (
            <div className="font-semibold">
              낚시 레벨 {result.levelBefore} → {result.levelAfter} · 레벨 보상 코인 +
              {result.levelRewardCoins.toLocaleString()}
            </div>
          ) : null}
          {newSpecies.length > 0 ? (
            <div className="font-semibold">
              어보에 새로 등록: {newSpecies.map((row) => row.name).join(", ")}
            </div>
          ) : null}
          {result.coinsLostToCap > 0 ? (
            <div className="text-amber-700 dark:text-amber-300">
              오늘 낚시 코인 한도에 닿아 {result.coinsLostToCap.toLocaleString()}코인은 받지
              못했습니다.
            </div>
          ) : null}
          <details>
            <summary className="cursor-pointer py-1 text-zinc-500 dark:text-zinc-400">
              어종별 마릿수
            </summary>
            <ul className="mt-1 grid grid-cols-2 gap-x-3 gap-y-0.5 text-zinc-600 dark:text-zinc-300">
              {result.species.map((row) => (
                <li key={row.fishId} className="truncate">
                  {row.name} {row.count.toLocaleString()}마리
                </li>
              ))}
            </ul>
          </details>
        </div>
      ) : null}

      <dl className="space-y-1 text-xs text-zinc-500 dark:text-zinc-400">
        <div>
          <dt className="inline font-semibold text-zinc-700 dark:text-zinc-200">통발에 담기는 것</dt>
          <dd className="inline">
            {" "}
            흔함·보통 등급 어종, 낚시 코인, 낚시 경험치, 일반·신선한 어획물
          </dd>
        </div>
        <div>
          <dt className="inline font-semibold text-zinc-700 dark:text-zinc-200">손낚시로만 얻는 것</dt>
          <dd className="inline">
            {" "}
            희귀 등급 이상 어종과 어획물, 물때 특별 손님, 주간 최대어 기록
          </dd>
        </div>
      </dl>
    </Card>
  );
}
