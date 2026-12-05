"use client";

import { useState } from "react";
import {
  DANGEROUS_DEPTHS,
  DANGEROUS_FISH,
  DANGEROUS_ZONES,
} from "@/adventure/data/v2/dangerousFishing";
import { Button } from "@/components/ui/Button";
import { DangerousFishingRealtimePanel } from "@/adventure/v2/DangerousFishingRealtimePanel";
import {
  DANGEROUS_REALTIME_BALANCE_REVISION,
  DANGEROUS_REALTIME_TICK_MS,
  advanceDangerousRealtimeTick,
  createDangerousRealtimeState,
  dangerousRealtimeTargetCalibration,
  dangerousRealtimeTargetTicks,
  dangerousRealtimeView,
  type DangerousRealtimeConfig,
} from "@/adventure/v2/dangerousFishingRealtime";
import { dangerousRealtimeModifiers } from "@/adventure/v2/dangerousFishingRealtimeModifiers";
import type { DangerousRealtimeClientEncounter } from "@/adventure/v2/useDangerousFishingRealtime";

const FISH = DANGEROUS_FISH.thunder_ray;
const ZONE = DANGEROUS_ZONES[FISH.zoneId];
const DEPTH = DANGEROUS_DEPTHS[FISH.depthId];

// 포획 확보 직전까지 미리 진행한 뇌광 가오리 조우. 장비가 좋아 확보 뒤 대기가 길다.
function encounterNearSecured(now: number): DangerousRealtimeClientEncounter {
  const base: DangerousRealtimeConfig = {
    seed: 7,
    risk: Math.min(5, ZONE.baseRisk + DEPTH.riskBonus),
    targetKind: "fish",
    rarity: FISH.rarity,
    behaviorPattern: [...FISH.behaviorPattern],
    ...dangerousRealtimeTargetCalibration({
      stamina: FISH.stamina,
      distance: FISH.distance,
      baseTension: FISH.baseTension,
      maxTensionBonus: 12,
    }),
    maxTicks: 0,
    modifiers: dangerousRealtimeModifiers({
      fishingLevel: 100,
      baitId: "abyss_bait",
      reelPowerBonus: 5,
      staminaDamageBonus: 7,
      tensionControlBonus: 2,
      rodEnhancementLevel: 3,
      reelEnhancementLevel: 3,
    }),
  };
  const config = { ...base, maxTicks: dangerousRealtimeTargetTicks(base) * 2 };
  let checkpoint = createDangerousRealtimeState(config);
  const { safeTensionMin, safeTensionMax } = dangerousRealtimeView(checkpoint, config);
  const middle = Math.floor((safeTensionMin + safeTensionMax) / 2);
  while (
    checkpoint.status === "active" &&
    Math.max(checkpoint.stamina, checkpoint.distance) > 1_500
  ) {
    checkpoint = advanceDangerousRealtimeTick(
      checkpoint,
      config,
      checkpoint.tension < middle ? "reel" : "release",
    );
  }
  checkpoint = { ...checkpoint, mode: "release" };
  const startedAt = now - checkpoint.tick * DANGEROUS_REALTIME_TICK_MS;
  return {
    simulationVersion: 2,
    balanceRevision: DANGEROUS_REALTIME_BALANCE_REVISION,
    id: `dev-encounter-${now}`,
    targetKind: "fish",
    targetId: FISH.id,
    config,
    checkpoint,
    view: dangerousRealtimeView(checkpoint, config),
    approvedTick: checkpoint.tick,
    revision: 0,
    startedAt,
    expiresAt: startedAt + config.maxTicks * DANGEROUS_REALTIME_TICK_MS,
  };
}

// 개발 전용 — 위험 해역 실시간 조우 화면을 로그인 없이 확인한다. 서버에 저장되지 않으므로
// 연결 상태는 오프라인으로 나오고, 결과는 기기에서 계산한 것만 보인다.
export default function DangerousFishingEncounterPreview() {
  const [encounter, setEncounter] =
    useState<DangerousRealtimeClientEncounter | null>(null);

  return (
    <main className="mx-auto max-w-[720px] space-y-4 p-2 sm:p-4">
      <Button onClick={() => setEncounter(encounterNearSecured(Date.now()))}>
        {encounter ? "조우 다시 시작" : "조우 시작"}
      </Button>
      {encounter ? (
        <DangerousFishingRealtimePanel
          key={encounter.id}
          encounter={encounter}
          serverNow={encounter.startedAt + encounter.checkpoint.tick * DANGEROUS_REALTIME_TICK_MS}
          scene={{
            encounterImageSrc: ZONE.encounterImageSrc,
            depth: FISH.depthId,
            risk: encounter.config.risk,
            description: `${ZONE.name} · ${DEPTH.name}`,
          }}
          targetMetadata={{ imageSrc: FISH.imageSrc, name: FISH.name }}
          endpointTarget={{
            kind: "voyage",
            endpoint: "/api/v2/dangerous-fishing/encounter",
          }}
          readJson={(response) => response.json().catch(() => null)}
          verification={null}
          onFinish={() => {}}
        />
      ) : null}
    </main>
  );
}
