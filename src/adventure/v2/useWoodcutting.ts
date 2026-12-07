"use client";

import type { WoodcuttingSpotId } from "@/adventure/data/v2/woodcuttingSpots";
import type { AutoGatheringResultView, AutoGatheringSessionView } from "./AutoGatheringCard";
import { useGameActivityState } from "./GameStateProvider";
import { useSystemToast } from "./RewardToastProvider";
import type {
  WoodcuttingHandlers,
  WoodcuttingLogView,
  WoodcuttingOutcome,
  WoodcuttingStart,
  WoodcuttingTreeView,
} from "./WoodcuttingView";
import {
  parseAutoGatheringSessionView,
  type AutoGatheringActivity,
  type AutoGatheringPlanId,
} from "./autoGathering";
import { useAutoGatheringReservation } from "./useAutoGatheringReservation";
import {
  parseAutoActivity,
  parseMaterials,
  parseNextActionAt,
  wait,
  requestAutoGathering,
} from "./gatheringClient";
import { LIFE_LEVEL_MIGRATION_NOTICE } from "./lifeLevelProgression";
import { parseDiningXpBonus } from "./diningXpBonus";
import { parseMasterProductGain } from "./masterProductGain";
import {
  parseGatheringSiteUpkeep,
  type GatheringSiteUpkeepState,
} from "./gatheringSiteUpkeep";
import { useActivityVerification } from "./useActivityVerification";
import { useCallback, useEffect, useState } from "react";
import { lifeRequestError } from "./sharedNetworkLimit";
import { parseLifeCraftingState, type LifeCraftingState } from "./lifeCrafting";

function parseLog(value: unknown): WoodcuttingLogView {
  const item = (value ?? {}) as Record<string, unknown>;
  const cuts = Math.max(0, Math.floor(Number(item.cuts) || 0));
  const storedXp = Number(item.xp);
  return {
    cuts,
    xp:
      Object.prototype.hasOwnProperty.call(item, "xp") && Number.isFinite(storedXp)
        ? Math.max(0, Math.floor(storedXp))
        : cuts * 10,
    timberEarned: Math.max(0, Math.floor(Number(item.timberEarned) || 0)),
  };
}


function parseTree(value: unknown): WoodcuttingTreeView {
  const item = (value ?? {}) as Record<string, unknown>;
  return {
    id: String(item.id ?? ""),
    name: String(item.name ?? "나무"),
    materialId: String(item.materialId ?? "v2_timber"),
    xp: Math.max(0, Math.floor(Number(item.xp) || 10)),
  };
}


function parseAutoResult(value: unknown): AutoGatheringResultView {
  const item = (value ?? {}) as Record<string, unknown>;
  return {
    attempts: Math.max(0, Math.floor(Number(item.attempts) || 0)),
    successes: Math.max(0, Math.floor(Number(item.successes) || 0)),
    materialName: String(item.materialName ?? "원목"),
    materialsGained: Math.max(0, Math.floor(Number(item.materialsGained) || 0)),
    xpGained: Math.max(0, Math.floor(Number(item.xpGained) || 0)),
    masterProduct: parseMasterProductGain(item),
    diningXpBonus: parseDiningXpBonus(item),
  };
}


export function useWoodcutting(): WoodcuttingHandlers {
  const { setAutoGathering } = useGameActivityState();
  const { notifySystem } = useSystemToast();
  const { verification, verifyHuman, readJson } = useActivityVerification("woodcutting");
  const {
    reservation: autoReservation,
    allowed: autoReservationAllowed,
    chain: autoChain,
    dropped: autoReservationDropped,
    loadStatus: loadReservationStatus,
    reserve: reserveNext,
    unreserve: unreserveNext,
    applySettled,
    clearNotice: clearReservationNotice,
  } = useAutoGatheringReservation("woodcutting", readJson);
  const [failureReductionPct, setFailureReductionPct] = useState(0);
  const [materials, setMaterials] = useState<Record<string, number>>({});
  const [log, setLog] = useState<WoodcuttingLogView>({ cuts: 0, xp: 0, timberEarned: 0 });
  const [durationReductionPct, setDurationReductionPct] = useState(0);
  const [autoSession, setAutoSession] = useState<AutoGatheringSessionView | null>(null);
  const [autoResult, setAutoResult] = useState<AutoGatheringResultView | null>(null);
  const [autoLoading, setAutoLoading] = useState(false);
  const [activeAutoActivity, setActiveAutoActivity] =
    useState<AutoGatheringActivity | null>(null);
  const [siteUpkeep, setSiteUpkeep] = useState<GatheringSiteUpkeepState>({});
  const [lifeAids, setLifeAids] = useState<LifeCraftingState | null>(null);
  const [lifeRenown, setLifeRenown] = useState(0);

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const response = await fetch("/api/v2/woodcutting/status");
        if (!response.ok) return;
        const json = await response.json();
        if (!alive || !json?.ok) return;
        setMaterials(parseMaterials(json.materials));
        setLog(parseLog(json.log));
        setFailureReductionPct(
          Math.min(90, Math.max(0, Number(json.failureReductionPct) || 0)),
        );
        setDurationReductionPct(
          Math.min(50, Math.max(0, Number(json.durationReductionPct) || 0)),
        );
        setAutoSession(
          parseAutoGatheringSessionView(json.autoSession, {
            serverNow: json.serverNow,
            fallbackSourceName: "나무",
          }),
        );
        setActiveAutoActivity(parseAutoActivity(json.activeAutoActivity));
        loadReservationStatus(json);
        setSiteUpkeep(parseGatheringSiteUpkeep(json.siteUpkeep));
        setLifeAids(json.lifeAids ? parseLifeCraftingState(json.lifeAids) : null);
        setLifeRenown(Math.max(0, Math.floor(Number(json.lifeRenown) || 0)));
      } catch {
        // 표시용 상태라 실패해도 화면 진입은 유지한다.
      }
    })();
    return () => {
      alive = false;
    };
  }, [loadReservationStatus]);

  const start = useCallback(async (spotId: WoodcuttingSpotId): Promise<WoodcuttingStart> => {
    const response = await fetch("/api/v2/woodcutting/start", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ spotId }),
    });
    const json = await readJson(response);
    if (!response.ok) {
      const active = parseAutoActivity(json?.activeAutoActivity);
      if (active) setActiveAutoActivity(active);
      throw lifeRequestError(json, "woodcutting_start_failed");
    }
    const durationMs = Math.max(1, Math.floor(Number(json?.durationMs) || 0));
    const chops = Math.max(1, Math.floor(Number(json?.chops) || 0));
    if (!json?.ok || typeof json.sessionId !== "string" || !durationMs || !chops) {
      throw new Error("woodcutting_start_failed");
    }
    setMaterials(parseMaterials(json.materials));
    setLog(parseLog(json.log));
    setFailureReductionPct(
      Math.min(90, Math.max(0, Number(json.failureReductionPct) || 0)),
    );
    setDurationReductionPct(
      Math.min(50, Math.max(0, Number(json.durationReductionPct) || 0)),
    );
    return {
      sessionId: json.sessionId,
      spotId,
      tree: parseTree(json.tree),
      durationMs,
      chops,
      failureRate: Math.min(1, Math.max(0, Number(json.failureRate) || 0)),
    };
  }, [readJson]);

  const finish = useCallback(async (sessionId: string): Promise<WoodcuttingOutcome> => {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const response = await fetch("/api/v2/woodcutting/chop", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ sessionId }),
      });
      const json = await readJson(response);
      if (!response.ok) {
        const active = parseAutoActivity(json?.activeAutoActivity);
        if (active) setActiveAutoActivity(active);
        throw lifeRequestError(json, "woodcutting_finish_failed");
      }
      if (!json?.ok) throw new Error("woodcutting_finish_failed");
      if (!json.success && json.reason === "not_ready" && attempt === 0) {
        await wait(Math.max(25, Math.floor(Number(json.retryAfterMs) || 0) + 25));
        continue;
      }
      if (!json.success) {
        return {
          success: false,
          reason: typeof json.reason === "string" ? json.reason : "unknown",
          nextActionAt: parseNextActionAt(json.nextActionAt),
        };
      }
      if (json.levelCurveMigrated) {
        notifySystem(LIFE_LEVEL_MIGRATION_NOTICE, "info");
      }
      const nextMaterials = parseMaterials(json.materials);
      const nextLog = parseLog(json.log);
      const seedDrop =
        json.seedDrop &&
        typeof json.seedDrop === "object" &&
        typeof json.seedDrop.cropId === "string" &&
        typeof json.seedDrop.seedName === "string"
          ? {
              cropId: json.seedDrop.cropId,
              seedName: json.seedDrop.seedName,
              quantity: Math.max(
                1,
                Math.floor(Number(json.seedDrop.quantity) || 1),
              ),
            }
          : null;
      setMaterials(nextMaterials);
      setLog(nextLog);
      return {
        success: true,
        tree: parseTree(json.tree),
        materialName: String(json.materialName ?? "원목"),
        materialGained: Math.max(0, Math.floor(Number(json.materialGained) || 0)),
        bonusMaterialGained: Math.max(
          0,
          Math.floor(Number(json.bonusMaterialGained) || 0),
        ),
        nextActionAt: parseNextActionAt(json.nextActionAt),
        recovered: json.recovered === true,
        xpGained: Math.max(0, Math.floor(Number(json.xpGained) || 0)),
        jobName: typeof json.jobName === "string" ? json.jobName : null,
        masteryGained: Math.max(0, Math.floor(Number(json.masteryGained) || 0)),
        masteryAfter:
          json.masteryAfter == null
            ? null
            : Math.max(0, Math.floor(Number(json.masteryAfter) || 0)),
        seedDrop,
        masterProduct: parseMasterProductGain(json),
        diningXpBonus: parseDiningXpBonus(json),
        log: nextLog,
      };
    }
    throw new Error("woodcutting_finish_failed");
  }, [notifySystem, readJson]);

  const startAuto = useCallback(async (
    spotId: WoodcuttingSpotId,
    planId: AutoGatheringPlanId,
    // 정산 직후 다시 시작할 때는 방금 받은 정산 결과를 화면에 남긴다.
    keepResult = false,
  ): Promise<void> => {
    setAutoLoading(true);
    try {
      const { response, json } = await requestAutoGathering("woodcutting", { action: "start", spotId, planId }, readJson);
      if (!response.ok || !json?.ok) {
        const active = parseAutoActivity(json?.activeAutoActivity);
        if (active) setActiveAutoActivity(active);
        throw lifeRequestError(json, "woodcutting_auto_start_failed");
      }
      const session = parseAutoGatheringSessionView(json.autoSession, {
        serverNow: json.serverNow,
        fallbackSourceName: "나무",
      });
      setAutoSession(session);
      setActiveAutoActivity("woodcutting");
      if (!keepResult) {
        setAutoResult(null);
        clearReservationNotice();
      }
      setAutoGathering(
        session
          ? {
              activity: "woodcutting",
              sourceId: session.sourceId,
              sourceName: session.sourceName,
              readyAt: session.readyAt,
            }
          : null,
      );
    } finally {
      setAutoLoading(false);
    }
  }, [clearReservationNotice, readJson, setAutoGathering]);

  // 정산(claim)과 중간 정산(cancel). 예약해 둔 다음 작업이 이어서 시작됐으면 그 작업을 돌려준다.
  const settleAuto = useCallback(
    async (action: "claim" | "cancel") => {
      setAutoLoading(true);
      try {
        const { response, json } = await requestAutoGathering("woodcutting", { action }, readJson);
        if (!response.ok || !json?.ok) throw lifeRequestError(json, `woodcutting_auto_${action}_failed`);
        if (json.levelCurveMigrated) {
          notifySystem(LIFE_LEVEL_MIGRATION_NOTICE, "info");
        }
        setMaterials(parseMaterials(json.materials));
        setLog(parseLog(json.log));
        const chained = applySettled(json);
        setAutoSession(chained?.activity === "woodcutting" ? chained.session : null);
        setActiveAutoActivity(
          chained?.activity ?? parseAutoActivity(json.activeAutoActivity),
        );
        setAutoResult(parseAutoResult(json));
        return chained;
      } finally {
        setAutoLoading(false);
      }
    },
    [applySettled, notifySystem, readJson],
  );

  const claimAuto = useCallback(async (): Promise<void> => {
    await settleAuto("claim");
  }, [settleAuto]);

  const cancelAuto = useCallback(async (): Promise<void> => {
    await settleAuto("cancel");
  }, [settleAuto]);

  const reserveAuto = useCallback(
    async (spotId: WoodcuttingSpotId, planId: AutoGatheringPlanId): Promise<void> => {
      setAutoLoading(true);
      try {
        await reserveNext(spotId, planId);
      } finally {
        setAutoLoading(false);
      }
    },
    [reserveNext],
  );

  const unreserveAuto = useCallback(async (): Promise<void> => {
    setAutoLoading(true);
    try {
      await unreserveNext();
    } finally {
      setAutoLoading(false);
    }
  }, [unreserveNext]);

  // 보상을 받고 같은 작업을 다시 건다. 예약 작업이 이어졌으면 다음 작업으로 다시 예약한다.
  const restartAuto = useCallback(
    async (spotId: WoodcuttingSpotId, planId: AutoGatheringPlanId): Promise<void> => {
      const chained = await settleAuto("claim");
      if (chained) await reserveAuto(spotId, planId);
      else await startAuto(spotId, planId, true);
    },
    [reserveAuto, settleAuto, startAuto],
  );

  return {
    start,
    finish,
    materials,
    failureReductionPct,
    log,
    durationReductionPct,
    autoSession,
    autoResult,
    autoLoading,
    activeAutoActivity,
    siteUpkeep,
    lifeAids,
    lifeRenown,
    startAuto,
    claimAuto,
    cancelAuto,
    autoReservation,
    autoReservationAllowed,
    autoChain,
    autoReservationDropped,
    reserveAuto,
    unreserveAuto,
    restartAuto,
    verification,
    verifyHuman,
  };
}
