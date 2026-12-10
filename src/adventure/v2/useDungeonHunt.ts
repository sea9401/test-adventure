"use client";

import { useCallback, useState } from "react";
import { HuntResult } from "@/adventure/v2/HuntResultCard";
import { MAX_STAMINA, type StaminaState } from "@/adventure/v2/stamina";
import {
  V2_MATERIALS,
  type V2MaterialId,
} from "@/adventure/data/v2/dungeonDrops";
import type { ReplayPayload } from "@/adventure/data/v2/replayPayload";
import type { V2StatKey } from "@/adventure/data/v2/v2StatKeys";
import type { V2EquipmentId } from "@/adventure/data/v2/v2Equipment";
import type {
  RareMapInstance,
  RareMapKindId,
} from "@/adventure/data/v2/rareMaps";
import type { BatchReplayEntry } from "@/adventure/v2/BatchSummaryCard";
import type { AutoHuntStopConfig } from "@/adventure/v2/autoHuntStopPolicy";
import type { UnexploredEncounterShare } from "@/adventure/data/v2/unexploredEncounters";
import type { UnexploredPoolId } from "@/adventure/data/v2/unexploredMonsterPools";
import type { SkillSecretHuntDrop } from "./skillSecrets/SkillSecretHuntRewards";
import type { UnexploredRewardPercentages } from "@/adventure/data/v2/unexploredTree";

export type DungeonHuntMode = "normal" | "unexplored";

export type UnexploredHuntSummary = {
  difficulty: number;
  encounterShares: UnexploredEncounterShare[];
  rewardPct: UnexploredRewardPercentages;
  rareCopyChancePct: number;
  traceEnabled: boolean;
  traceExtraChancePct: number;
  monsterKind?: "base" | "special";
  poolId?: UnexploredPoolId | null;
  grants?: Array<{
    kind: string;
    id: string;
    amount: number;
    tag: string;
    source: string;
  }>;
  /** 이번 사냥(일괄이면 모든 판)에서 얻은 비결. */
  skillSecrets?: SkillSecretHuntDrop[];
};

// hunt API 응답 — UI 기록용 + replay 용 추가 필드.
export type HuntResultPayload = HuntResult & {
  referralRewardEarned?: boolean;
  replay?: ReplayPayload;
  startPlayerHp?: number;
  expForBar?: number;
  maxExpForBar?: number;
  // 사냥 후 EXP/maxExp — 일괄 사냥 합산 결과 아래 캐릭터 정보 카드의 EXP 바용
  // (expForBar 는 사냥 "전" 값이라 마지막 1회분이 빠진다 — 여기로 현재 진행도 표기).
  expAfter?: number;
  maxExpAfter?: number;
  // 사냥 후 서버 권위 레벨 — 자동 사냥 정지 조건을 stale 한 화면 레벨로 추정하지 않게 한다.
  levelAfter?: number;
  // 사냥 후 현재 직군 누적 숙련도 — 상시 캐릭터 카드의 "직업 숙련도" readout 용(none/패배 무직업=null).
  masteryAfter?: number | null;
  // 충전식 회복약 잔량 (사냥 후 자동 소모 반영) — 전투 화면 캐릭터 정보 표기용.
  hpCharges?: number;
  mpCharges?: number;
  // 레벨업으로 오른 maxHp/maxMp (레벨 고정분 + VIT/INT) — 결과 카드 표기용.
  hpGain?: number;
  mpGain?: number;
  // 사냥 후 MP — 전역 MP 바 갱신용.
  mpAfter?: number;
  maxMp?: number;
  // 코어루프 패배 페널티 — lossTax = 이번 판 압류액(0=승리/flag off), atRiskGold = 마지막 패배
  //   이후 누적 승리분(위험 골드 뱃지 갱신용).
  lossTax?: number;
  atRiskGold?: number;
  // 사냥 후 최종 보유 골드 — 공용 GameState gold 를 즉시 동기화하는 권위값.
  goldAfter?: number;
  unexploredSummary?: UnexploredHuntSummary;
};

type HuntResponse = {
  ok?: boolean;
  stamina?: StaminaState;
  error?: string;
  result?: HuntResultPayload;
};

// 일괄(batch) 사냥 응답 — 서버가 N회를 한 번에 돌리고 합산해서 돌려준다.
// BatchSummary(표시용) 필드 + 클라 부수효과용(최종 HP/깊이/EXP).
export type BatchHuntPayload = {
  attempted: number;
  completed: number;
  wins: number;
  losses: number;
  referralRewardEarned?: boolean;
  totalExp: number;
  totalProficiency: number;
  // 일괄 사냥 후 사용 가능한 숙달 포인트 잔액.
  proficiencyPointsAfter: number | null;
  totalMastery?: number;
  // 일괄 사냥 후 현재 직군 누적 숙련도 — 상시 카드 readout 용(가장 최근 사냥 기준, none=null).
  proficiencyAfter?: number | null;
  totalGold: number;
  // 일괄 도중 패배로 사라진 위험 골드 합계. 획득 골드와 별도로 표시한다.
  totalLossTax: number;
  totalGoldGross: number; // 세전 합산 — 결과 카드 세금 줄 표기용.
  totalGoldTaxed: number;
  taxOwnerLabel?: string; // 세금 수취자 — 세금 있을 때만 서버가 채움.
  levelsGained: number;
  statGains: Partial<Record<V2StatKey, number>>;
  // 일괄 동안 레벨업으로 오른 maxHp/maxMp 합산 — 결과 카드 표기용.
  hpGained: number;
  mpGained: number;
  drops: Partial<Record<V2MaterialId, number>>;
  droppedEquipments: V2EquipmentId[];
  droppedUniques: V2EquipmentId[];
  rareMapDrops?: RareMapKindId[];
  // 이번 일괄에서 발견한 지도 개체 — 결과 화면 바로가기용 iid/depth 포함.
  rareMapDropInstances?: RareMapInstance[];
  rareMapRunsLeft?: number | null;
  // 일괄 마지막 전투 후 보유 레어맵 수(희귀 장소 포함).
  rareMapCount?: number | null;
  stoppedReason:
    | "stamina"
    | "death"
    | "defeat"
    | "recovery"
    | "error"
    | "potion"
    | "rare_map"
    | "rare_map_full"
    | "level_100"
    | null;
  finalHpAfter: number | null;
  finalMaxHp: number | null;
  finalMpAfter: number | null;
  finalGoldAfter: number | null;
  finalMaxDepth: number | null;
  expAfter: number | null;
  maxExpAfter: number | null;
  // 일괄 사냥 후 서버 권위 최종 레벨.
  finalLevelAfter: number | null;
  // 합산 결과 아래 캐릭터 정보 카드용 — 마지막 사냥 후 회복약 충전량 + MP 보유 여부.
  hpCharges: number | null;
  mpCharges: number | null;
  playerMaxMp: number | null;
  replays?: BatchReplayEntry[];
  unexploredSummary?: UnexploredHuntSummary;
};

type BatchHuntResponse = {
  ok?: boolean;
  stamina?: StaminaState;
  error?: string;
  batch?: BatchHuntPayload;
};

function formatDrops(
  drops: Partial<Record<V2MaterialId, number>> | undefined,
): string {
  if (!drops) return "";
  const parts: string[] = [];
  for (const [id, amount] of Object.entries(drops)) {
    if (!amount || amount <= 0) continue;
    const mat = V2_MATERIALS[id as V2MaterialId];
    parts.push(`${mat?.name ?? id} x${amount}`);
  }
  return parts.length ? ` · 드랍 ${parts.join(", ")}` : "";
}

export function buildDungeonHuntIntent(params: {
  floor: number;
  outpostId?: string;
  count?: number;
  autoStopConfig?: AutoHuntStopConfig;
  rareMapIid?: string | null;
  huntMode?: DungeonHuntMode;
}): Record<string, unknown> {
  const huntMode = params.huntMode ?? "normal";
  return {
    floor: params.floor,
    ...(params.count == null ? {} : { count: params.count }),
    outpostId: params.outpostId,
    ...(huntMode === "unexplored" ? { mode: "unexplored" } : {}),
    ...(params.autoStopConfig
      ? { autoStopConfig: params.autoStopConfig }
      : {}),
    ...(huntMode === "normal" && params.rareMapIid
      ? { rareMap: params.rareMapIid }
      : {}),
  };
}

// 던전 사냥 상태 + 호출 hook — DungeonHunt(dev) / V2DungeonFloorView 공유.
// stamina 는 controlled — caller 가 state/setter 보유 (전역 StaminaBar 와 sync).
// replay step-through 폐기 후 replayDone/replayPending 도 제거 — hunt 끝나면 즉시 결과 표시.
export function useDungeonHunt({
  outpostId,
  setStamina,
  rareMapIid,
  huntMode = "normal",
}: {
  outpostId?: string;
  setStamina: (s: StaminaState) => void;
  // 레어맵 입장 모드 — 보유 지도 iid. 단판/일괄 hunt body 에 동봉(서버 검증·판수 차감).
  rareMapIid?: string | null;
  huntMode?: DungeonHuntMode;
}) {
  const [busy, setBusy] = useState(false);
  const [lastResult, setLastResult] = useState<HuntResultPayload | null>(null);
  const [log, setLog] = useState<string[]>([]);

  const pushLog = useCallback((line: string) => {
    setLog((prev) =>
      [`${new Date().toLocaleTimeString()} ${line}`, ...prev].slice(0, 10),
    );
  }, []);

  // hunt 결과를 리턴 — caller(batch 모드 등) 가 직접 누적 가능. 실패 시 null.
  const hunt = useCallback(
    async (
      floor: number,
      autoStopConfig?: AutoHuntStopConfig,
    ): Promise<HuntResultPayload | null> => {
      setBusy(true);
      setLastResult(null);
      try {
        return await doHunt(floor);
      } catch (err) {
        pushLog(`✗ network: ${(err as Error).message}`);
        return null;
      } finally {
        setBusy(false);
      }

      async function doHunt(f: number): Promise<HuntResultPayload | null> {
        const res = await fetch("/api/v2/dungeon/hunt", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(buildDungeonHuntIntent({
            floor: f,
            outpostId,
            autoStopConfig,
            rareMapIid,
            huntMode,
          })),
        });
        let json: HuntResponse | null = null;
        try {
          json = (await res.json()) as HuntResponse;
        } catch {
          pushLog(`✗ http ${res.status} (응답 JSON 아님)`);
          return null;
        }
        if (!json) {
          pushLog(`✗ http ${res.status} (빈 응답)`);
          return null;
        }
        if (json.stamina) setStamina(json.stamina);
        if (json.ok === true) {
          const cur = json.stamina?.current ?? "?";
          const r = json.result;
          if (r) {
            if (r.referralRewardEarned) {
              window.dispatchEvent(new Event("v2inbox:refresh"));
            }
            setLastResult(r);
            const verdict = r.won ? "승리" : "패배";
            const levelUp =
              r.levelsGained > 0 ? ` · 레벨 +${r.levelsGained}` : "";
            const prof =
              (r.proficiencyGained ?? 0) > 0
                ? ` · 숙달 포인트 +${r.proficiencyGained}`
                : "";
            const mastery =
              (r.masteryGained ?? 0) > 0
                ? ` · 직업 숙련도 +${r.masteryGained}`
                : "";
            const goldChange = r.won
              ? `GOLD +${r.goldGained}${r.goldTaxed ? ` (세금 ${r.goldTaxed} 차감${r.taxOwnerLabel ? ` → ${r.taxOwnerLabel}` : ""}, 총 ${r.goldGross})` : ""}`
              : (r.lossTax ?? 0) > 0
                ? `GOLD −${r.lossTax} (패배 페널티)`
                : "GOLD 손실 없음";
            const hpStr = `HP ${r.hpBefore}→${r.hpAfter}/${r.maxHp}`;
            pushLog(
              `✓ ${r.floor}층 ${r.enemyName} ${verdict} (${r.turns}행동) · ${hpStr} · EXP +${r.expGained}${prof}${mastery} · ${goldChange}${levelUp}${formatDrops(r.drops)} · 스태미너 ${cur}/${MAX_STAMINA}`,
            );
            return r;
          }
          pushLog(`✓ ${f}층 사냥 1회 · 스태미너 ${cur}/${MAX_STAMINA}`);
          return null;
        }
        const err = json.error ?? "unknown";
        const errLabel =
          err === "policy_blocked"
            ? "policy_blocked (점령 길드가 자길드 멤버에게만 개방 중)"
            : err === "hp_zero"
              ? "체력이 부족합니다. 치료소에서 회복하거나 잠시 기다린 뒤 다시 시도하세요 (스태미너 미소모)"
              : err;
        const after = json.stamina
          ? ` (스태미너 ${json.stamina.current}/${MAX_STAMINA})`
          : "";
        pushLog(`✗ http ${res.status} ${errLabel}${after}`);
        return null;
      }
    },
    [outpostId, pushLog, setStamina, rareMapIid, huntMode],
  );

  // 일괄 사냥 — 서버에서 count 회를 한 트랜잭션으로 처리(한 왕복). 합산 결과 반환, 실패 시 null.
  const huntBatch = useCallback(
    async (
      floor: number,
      count: number,
      autoStopConfig?: AutoHuntStopConfig,
    ): Promise<BatchHuntPayload | null> => {
      setBusy(true);
      setLastResult(null);
      try {
        const res = await fetch("/api/v2/dungeon/hunt", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(buildDungeonHuntIntent({
            floor,
            count,
            outpostId,
            autoStopConfig,
            rareMapIid,
            huntMode,
          })),
        });
        let json: BatchHuntResponse | null = null;
        try {
          json = (await res.json()) as BatchHuntResponse;
        } catch {
          pushLog(`✗ http ${res.status} (응답 JSON 아님)`);
          return null;
        }
        if (!json) {
          pushLog(`✗ http ${res.status} (빈 응답)`);
          return null;
        }
        if (json.stamina) setStamina(json.stamina);
        if (json.ok === true && json.batch) {
          const b = json.batch;
          if (b.referralRewardEarned) {
            window.dispatchEvent(new Event("v2inbox:refresh"));
          }
          const cur = json.stamina?.current ?? "?";
          const mastery =
            (b.totalMastery ?? 0) > 0
              ? ` · 직업 숙련도 +${b.totalMastery}`
              : "";
          const goldLoss =
            b.totalLossTax > 0
              ? ` · 패배 페널티 −${b.totalLossTax}`
              : b.losses > 0
                ? " · 패배 골드 손실 없음"
                : "";
          pushLog(
            `✓ 일괄 ${b.completed}/${b.attempted}회 · 승 ${b.wins}/패 ${b.losses} · EXP +${b.totalExp}${mastery} · GOLD +${b.totalGold}${goldLoss}${b.totalGoldTaxed ? ` (세금 ${b.totalGoldTaxed} 차감${b.taxOwnerLabel ? ` → ${b.taxOwnerLabel}` : ""})` : ""}${b.levelsGained ? ` · 레벨 +${b.levelsGained}` : ""}${formatDrops(b.drops)} · 스태미너 ${cur}/${MAX_STAMINA}`,
          );
          return b;
        }
        const err = json.error ?? "unknown";
        const after = json.stamina
          ? ` (스태미너 ${json.stamina.current}/${MAX_STAMINA})`
          : "";
        pushLog(`✗ http ${res.status} ${err}${after}`);
        return null;
      } catch (err) {
        pushLog(`✗ network: ${(err as Error).message}`);
        return null;
      } finally {
        setBusy(false);
      }
    },
    [outpostId, pushLog, setStamina, rareMapIid, huntMode],
  );

  return {
    busy,
    lastResult,
    log,
    hunt,
    huntBatch,
  };
}
