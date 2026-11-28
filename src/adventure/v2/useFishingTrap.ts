"use client";

// 통발의 화면 쪽 상태. 낚시터 화면이 쓴다.

import { useCallback, useEffect, useState } from "react";
import { isFishId } from "@/adventure/data/v2/fish";
import { isFishingSpotId, type FishingSpotId } from "@/adventure/data/v2/fishingSpots";
import { useSingleFlightGuard } from "@/lib/useSingleFlight";
import { useAdventureDashboard } from "./AdventureDashboardProvider";
import type { FishingTrapResultView, FishingTrapView } from "./FishingTrapCard";
import { isFishingCatchItemId } from "./fishingStock";
import { lifeRequestError } from "./sharedNetworkLimit";

type Json = Record<string, unknown>;

function asJson(value: unknown): Json {
  return value && typeof value === "object" ? (value as Json) : {};
}

function count(value: unknown): number {
  const n = Math.floor(Number(value));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/** 상태 응답의 통발을 읽는다. 서버 시각 기준 값을 기기 시각 기준으로 옮긴다. */
export function parseFishingTrapView(json: unknown, clientNow: number = Date.now()): FishingTrapView {
  const body = asJson(json);
  const trap = asJson(body.trap);
  const { spotId, spotName, placedAt, fullAt } = trap;
  if (typeof spotId !== "string" || !isFishingSpotId(spotId)) return null;
  if (typeof placedAt !== "number" || typeof fullAt !== "number") return null;
  const serverNow = typeof body.serverNow === "number" ? body.serverNow : clientNow;
  const offset = clientNow - serverNow;
  return {
    spotId,
    spotName: typeof spotName === "string" ? spotName : "",
    placedAt: Math.floor(placedAt + offset),
    fullAt: Math.floor(fullAt + offset),
  };
}

/** 걷기 응답의 결과를 읽는다. 모르는 어종과 어획물 줄은 버린다. */
export function parseFishingTrapResult(raw: unknown): FishingTrapResultView | null {
  const result = asJson(raw);
  if (typeof result.spotId !== "string" || !isFishingSpotId(result.spotId)) return null;
  const species = Array.isArray(result.species) ? result.species : [];
  const catchItems = Array.isArray(result.catchItems) ? result.catchItems : [];
  return {
    spotId: result.spotId,
    spotName: typeof result.spotName === "string" ? result.spotName : "",
    fishCount: count(result.fishCount),
    species: species.flatMap((entry) => {
      const row = asJson(entry);
      if (typeof row.fishId !== "string" || !isFishId(row.fishId)) return [];
      return [
        {
          fishId: row.fishId,
          name: typeof row.name === "string" ? row.name : "",
          count: count(row.count),
          bestSize: Number(row.bestSize) || 0,
          isNewSpecies: row.isNewSpecies === true,
        },
      ];
    }),
    coinsGained: count(result.coinsGained),
    coinsLostToCap: count(result.coinsLostToCap),
    xpGained: count(result.xpGained),
    levelBefore: count(result.levelBefore),
    levelAfter: count(result.levelAfter),
    levelRewardCoins: count(result.levelRewardCoins),
    catchItems: catchItems.flatMap((entry) => {
      const row = asJson(entry);
      if (typeof row.id !== "string" || !isFishingCatchItemId(row.id)) return [];
      return [
        {
          id: row.id,
          name: typeof row.name === "string" ? row.name : "",
          quantity: count(row.quantity),
        },
      ];
    }),
  };
}

async function requestTrap(body: Json): Promise<Json> {
  const response = await fetch("/api/v2/fishing/trap", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = asJson(await response.json().catch(() => null));
  if (!response.ok || json.ok !== true) {
    throw lifeRequestError(json, typeof json.error === "string" ? json.error : "trap_failed");
  }
  return json;
}

export function useFishingTrap() {
  const { refresh: refreshDashboard } = useAdventureDashboard();
  const acquire = useSingleFlightGuard();
  const [trap, setTrap] = useState<FishingTrapView>(null);
  const [result, setResult] = useState<FishingTrapResultView | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/v2/fishing/trap")
      .then((response) => response.json())
      .then((json: unknown) => {
        if (!cancelled) setTrap(parseFishingTrapView(json));
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const run = useCallback(
    async (body: Json): Promise<void> => {
      const release = acquire();
      if (!release) return;
      setLoading(true);
      try {
        const json = await requestTrap(body);
        setTrap(parseFishingTrapView(json));
        if (body.action === "collect") setResult(parseFishingTrapResult(json.result));
        // 홈의 오늘의 모험 체크와 하단 메뉴 상태가 통발을 따라가게 한다.
        void refreshDashboard();
      } finally {
        setLoading(false);
        release();
      }
    },
    [acquire, refreshDashboard],
  );

  const place = useCallback(
    (spotId: FishingSpotId) => run({ action: "place", spotId }),
    [run],
  );
  const collect = useCallback(
    (replace: boolean) => run({ action: "collect", replace }),
    [run],
  );

  return { trap, result, loading, place, collect };
}
