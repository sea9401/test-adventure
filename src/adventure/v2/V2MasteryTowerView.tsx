"use client";

import { useCallback, useEffect, useState } from "react";
import {
  ArrowClockwise,
  CastleTurret,
  CheckCircle,
} from "@phosphor-icons/react";
import { Card } from "@/components/ui/Card";
import { StatusBanner } from "@/components/ui/StatusBanner";
import { SubViewHeader } from "@/components/ui/SubViewHeader";
import { SURFACE_INSET } from "@/components/ui/surfaces";
import { V2_SKILLS } from "@/adventure/data/v2/v2Skills";
import {
  MASTERY_TOWER_MAX_FLOOR,
  MASTERY_TOWER_MAX_TURNS,
  MASTERY_TOWER_REWARD_MAX_FLOOR,
} from "@/adventure/data/v2/masteryTower";
import { useGameState } from "@/adventure/v2/GameStateProvider";
import { applyRegen, type StaminaState } from "@/adventure/v2/stamina";
import {
  useSystemMessageState,
  useSystemToast,
} from "./RewardToastProvider";
import {
  MasteryCertificateEntryCard,
  MasteryCertificateUseModal,
} from "./MasteryCertificateUseModal";
import type { MasteryCertificateStatus } from "@/lib/server/masteryCertificateStatus";

type TowerState = {
  date: string;
  todayBestFloor: number;
  runFloor: number;
  claimed: boolean;
  lifetimeBestFloor: number;
  firstClearRewardsClaimed: number[];
  weekStartedAt: string;
  weekBestFloor: number;
  cooldownUntil?: number;
};

type TowerJob = {
  id: string;
  name: string;
  tier: number;
  group: string;
  mastery: number;
};

type TowerGuardian = {
  name: string;
  gimmickName: string | null;
  gimmickDescription: string | null;
  hp: number;
  atk: number;
  def: number;
  spd: number;
  accuracy: number;
  evasionPct: number;
  atkType: "physical" | "magic";
  critPct: number;
  bonusAttackChancePct: number;
  skills: string[];
};

type TowerStartOption = {
  floor: number;
  checkpointFloor: number | null;
  requiredPower: number;
  guardian: TowerGuardian;
};

/** 입장 버튼 위에 보이는 오늘 입장 비용 안내. */
export function masteryTowerEntryNotice(
  entryStaminaCost: number,
  waived: boolean,
): string {
  if (entryStaminaCost > 0) return `오늘 최초 입장 스태미나 ${entryStaminaCost}`;
  return waived
    ? "프리미엄 지원권 적용 중 · 입장 스태미나 면제"
    : "오늘 입장료 지불 완료 · 재도전 무료";
}

/** 전투 기록의 "80턴 경과"를 틱 상한으로 오해하지 않도록 입장 전에 보여 주는 규칙. */
export function masteryTowerTurnLimitNotice(): string {
  return `제한 ${MASTERY_TOWER_MAX_TURNS}턴 · 턴은 내 캐릭터가 행동한 횟수입니다`;
}

type TowerStartChoice = Pick<TowerStartOption, "floor" | "checkpointFloor">;

type TowerStatus = {
  ok?: boolean;
  error?: string;
  tower: TowerState;
  entryStaminaCost: number;
  /** 프리미엄 지원권으로 하루 첫 입장 비용을 받지 않는 상태. */
  entryStaminaWaived?: boolean;
  stamina: StaminaState;
  certificates: number;
  autoClaimedReward?: {
    total: number;
    previousDate: string;
    previousBestFloor: number;
  } | null;
  claimPreview: {
    base: number;
    firstClearBonus: number;
    total: number;
    newlyClaimedMilestones: number[];
  };
  power: number;
  retryAfterSeconds?: number;
  nextFloor: number | null;
  nextRequiredPower: number | null;
  nextGuardian: TowerGuardian | null;
  startOptions: TowerStartOption[];
  rewards: {
    maxFloor: number;
    samples: { floor: number; reward: number }[];
    milestones: { floor: number; bonus: number }[];
  };
  jobs: TowerJob[];
  currentJobId?: string | null;
};

export function V2MasteryTowerView({
  onBack,
  onEnterBattle,
  onRefreshGameState,
}: {
  onBack: () => void;
  onEnterBattle: (startFloor?: number) => void;
  onRefreshGameState?: () => void | Promise<void>;
}) {
  const [status, setStatus] = useState<TowerStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<"claim" | null>(null);
  const [msg, setMsg] = useSystemMessageState();
  const [certificateModalOpen, setCertificateModalOpen] = useState(false);
  const [confirmClaimOpen, setConfirmClaimOpen] = useState(false);
  const [selectedStartFloor, setSelectedStartFloor] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const { notifySystem } = useSystemToast();
  const {
    stamina,
    staminaMax,
    staminaRegenBonusPct,
    setStamina,
  } = useGameState();

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/v2/mastery-tower");
      const j = (await res.json().catch(() => null)) as TowerStatus | null;
      if (!j?.ok) {
        setMsg(`✗ ${j?.error ?? `http ${res.status}`}`);
        return;
      }
      setStatus(j);
      setStamina(j.stamina);
      if (j.autoClaimedReward) {
        setMsg(
          `✓ 전날 미수령 숙련 증서 ${j.autoClaimedReward.total.toLocaleString("ko-KR")}개가 자동 지급되었습니다.`,
        );
      }
      setSelectedStartFloor((prev) =>
        selectMasteryTowerStartFloor(j.startOptions, prev),
      );
    } catch (err) {
      setMsg(`✗ ${(err as Error).message}`);
    } finally {
      setLoading(false);
    }
  }, [setMsg, setStamina]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void refresh();
    }, 0);
    return () => clearTimeout(timer);
  }, [refresh]);

  const cooldownUntil =
    typeof status?.tower.cooldownUntil === "number"
      ? status.tower.cooldownUntil
      : null;
  const cooldownSeconds =
    cooldownUntil && cooldownUntil > now
      ? Math.ceil((cooldownUntil - now) / 1000)
      : cooldownUntil
        ? 0
        : Math.max(0, Math.ceil(status?.retryAfterSeconds ?? 0));
  const selectedStartOption =
    status?.startOptions.find((option) => option.floor === selectedStartFloor) ??
    status?.startOptions.at(-1) ??
    null;
  const isNewRun = (status?.tower.runFloor ?? 0) === 0;
  const isPractice =
    (status?.tower.runFloor ?? 0) >= MASTERY_TOWER_MAX_FLOOR &&
    status?.nextFloor === MASTERY_TOWER_MAX_FLOOR;
  const targetFloor =
    isNewRun && selectedStartOption ? selectedStartOption.floor : status?.nextFloor;
  const targetGuardian =
    isNewRun && selectedStartOption
      ? (selectedStartOption.guardian ?? null)
      : (status?.nextGuardian ?? null);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1_000);
    return () => window.clearInterval(timer);
  }, []);

  async function claim() {
    setBusy("claim");
    setConfirmClaimOpen(false);
    try {
      const res = await fetch("/api/v2/mastery-tower/claim", {
        method: "POST",
      });
      const j = (await res.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
        gained?: number;
        certificates?: number;
      } | null;
      if (!j?.ok) {
        notifySystem(`✗ ${j?.error ?? `http ${res.status}`}`);
        return;
      }
      notifySystem(`✓ 숙련 증서 +${(j.gained ?? 0).toLocaleString("ko-KR")}`);
      await refresh();
    } catch (err) {
      notifySystem(`✗ ${(err as Error).message}`);
    } finally {
      setBusy(null);
    }
  }

  const canClaim = Boolean(status && !status.tower.claimed && status.claimPreview.total > 0);
  const entryStaminaCost = status?.entryStaminaCost ?? 0;
  const liveStamina = applyRegen(
    stamina,
    now,
    staminaMax,
    staminaRegenBonusPct,
  ).current;
  const lowStamina = entryStaminaCost > 0 && liveStamina < entryStaminaCost;
  const canAttempt = Boolean(
    status &&
      targetFloor != null &&
      cooldownSeconds <= 0 &&
      !lowStamina,
  );
  return (
    <main className="mx-auto max-w-[720px] space-y-4 p-6 text-zinc-900 dark:text-zinc-100">
      <SubViewHeader title="숙련의 탑" onBack={onBack} />

      {msg && (
        <StatusBanner tone={msg.startsWith("✓") ? "success" : "error"}>
          {msg}
        </StatusBanner>
      )}

      <Card padding="md" className="space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold">오늘의 등반</h2>
          </div>
          <button
            type="button"
            onClick={() => void refresh()}
            className="rounded-md border border-zinc-200 p-2 text-zinc-500 hover:bg-zinc-50 dark:border-zinc-700 dark:hover:bg-zinc-900"
            aria-label="새로고침"
          >
            <ArrowClockwise size={16} />
          </button>
        </div>

        {loading || !status ? (
          <p className="py-5 text-center text-sm text-zinc-500 dark:text-zinc-400">
            불러오는 중…
          </p>
        ) : (
          <>
            {isNewRun && status.startOptions.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                  시작 위치
                </p>
                <MasteryTowerStartPicker
                  options={status.startOptions}
                  selectedFloor={selectedStartOption?.floor ?? 1}
                  onSelect={setSelectedStartFloor}
                />
              </div>
            )}

            <div className={`${SURFACE_INSET} p-4`}>
              <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
                <div>
                  <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                    {isPractice ? "연습 상대" : "다음 목표"}
                  </p>
                  {isPractice ? (
                    <p className="mt-1 text-2xl font-bold text-emerald-600 dark:text-emerald-400">
                      {status.rewards.maxFloor}층 연습
                    </p>
                  ) : targetFloor == null ? (
                    <p className="mt-1 text-2xl font-bold text-emerald-600 dark:text-emerald-400">
                      {status.rewards.maxFloor}층 완료
                    </p>
                  ) : (
                    <p className="mt-1 text-3xl font-bold tabular-nums">
                      {targetFloor}층
                    </p>
                  )}
                  {(status.tower.todayBestFloor >=
                    MASTERY_TOWER_REWARD_MAX_FLOOR) && (
                    <p className="mt-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                      일일 보상 상한 달성 · 숙련 증서 2,400개
                    </p>
                  )}
                  {targetFloor != null &&
                    targetFloor > MASTERY_TOWER_REWARD_MAX_FLOOR && (
                      <p className="mt-1 text-xs font-semibold text-amber-700 dark:text-amber-300">
                        도전 구간 · 추가 보상 없음
                      </p>
                    )}
                  <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                    {masteryTowerEntryNotice(
                      entryStaminaCost,
                      status.entryStaminaWaived === true,
                    )}
                  </p>
                  <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                    {masteryTowerTurnLimitNotice()}
                  </p>
                  {isPractice && (
                    <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                      연습 승패는 최고층 기록과 보상에 영향을 주지 않습니다.
                    </p>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-x-5 gap-y-2 text-sm sm:text-right">
                  <CompactMetric
                    label="오늘 최고"
                    value={`${status.tower.todayBestFloor}층`}
                  />
                  <CompactMetric
                    label="역대 최고"
                    value={`${status.tower.lifetimeBestFloor}층`}
                  />
                  <CompactMetric
                    label="수령 예정"
                    value={status.claimPreview.total.toLocaleString("ko-KR")}
                  />
                  <CompactMetric
                    label="보유 증서"
                    value={status.certificates.toLocaleString("ko-KR")}
                  />
                </div>
              </div>

              {cooldownSeconds > 0 && (
                <p className="mt-3 rounded-md bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800 dark:bg-zinc-950 dark:text-amber-200">
                  재입장 대기 중 · {cooldownSeconds}초 후 시작 위치 선택 가능
                </p>
              )}

              {targetGuardian && (
                <details className="group mt-3 border-t border-zinc-200 pt-3 dark:border-zinc-700">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-sm font-medium text-zinc-700 dark:text-zinc-200">
                    <span>
                      {targetGuardian.name}
                      {targetGuardian.gimmickName
                        ? ` · ${targetGuardian.gimmickName}`
                        : ""}
                    </span>
                    <span className="text-xs text-zinc-400 group-open:hidden">
                      펼치기
                    </span>
                    <span className="hidden text-xs text-zinc-400 group-open:inline">
                      접기
                    </span>
                  </summary>
                  <div className="mt-3 space-y-3">
                    <div className="grid grid-cols-2 gap-x-5 gap-y-2 text-sm sm:grid-cols-4">
                      <CompactMetric
                        label="HP"
                        value={targetGuardian.hp.toLocaleString("ko-KR")}
                      />
                      <CompactMetric
                        label={
                          targetGuardian.atkType === "magic"
                            ? "마법 공격"
                            : "물리 공격"
                        }
                        value={targetGuardian.atk.toLocaleString("ko-KR")}
                      />
                      <CompactMetric
                        label="방어"
                        value={targetGuardian.def.toLocaleString("ko-KR")}
                      />
                      <CompactMetric
                        label="속도"
                        value={targetGuardian.spd.toLocaleString("ko-KR")}
                      />
                    </div>
                    <p className="text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
                      적중도 {targetGuardian.accuracy} · 회피도{" "}
                      {targetGuardian.evasionPct} · 치명타{" "}
                      {targetGuardian.critPct}% · 추가타{" "}
                      {targetGuardian.bonusAttackChancePct}%{" "}
                      {targetGuardian.skills.length > 0
                        ? `· ${targetGuardian.skills
                            .map((id) => towerSkillName(id))
                            .join(" / ")}`
                        : ""}
                    </p>
                    {targetGuardian.gimmickDescription && (
                      <p className="rounded-md bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-800 dark:bg-zinc-950 dark:text-amber-200">
                        {targetGuardian.gimmickDescription}
                      </p>
                    )}
                  </div>
                </details>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() =>
                  onEnterBattle(isNewRun ? selectedStartOption?.floor : undefined)
                }
                disabled={busy != null || !canAttempt}
                className="inline-flex h-10 items-center justify-center gap-2 rounded-md bg-zinc-900 px-3 text-sm font-semibold text-white transition hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-white"
              >
                <CastleTurret size={16} weight="duotone" />
                {cooldownSeconds > 0
                  ? `${cooldownSeconds}초 대기`
                  : lowStamina
                    ? `스태미나 부족 (${entryStaminaCost} 필요)`
                    : entryStaminaCost > 0
                      ? `입장 (스태미나 ${entryStaminaCost})`
                      : isPractice
                        ? `${status.rewards.maxFloor}층 연습 재도전`
                        : "입장"}
              </button>
              <button
                type="button"
                onClick={() => setConfirmClaimOpen(true)}
                disabled={busy != null || !canClaim}
                className="inline-flex h-10 items-center justify-center gap-2 rounded-md bg-emerald-600 px-3 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <CheckCircle size={16} weight="duotone" />
                {status.tower.claimed
                  ? "오늘 수령 완료"
                  : busy === "claim"
                    ? "수령 중…"
                    : "보상 수령"}
              </button>
            </div>
          </>
        )}
      </Card>

      {status && confirmClaimOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="mastery-tower-claim-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onMouseDown={(event) => {
            if (event.currentTarget === event.target && busy == null) {
              setConfirmClaimOpen(false);
            }
          }}
        >
          <div className="w-full max-w-sm rounded-md border border-zinc-200 bg-white p-4 shadow-xl dark:border-zinc-700 dark:bg-zinc-900">
            <h2 id="mastery-tower-claim-title" className="text-base font-bold">
              보상 수령 확인
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-zinc-600 dark:text-zinc-300">
              현재 오늘 최고 기록은{" "}
              <b className="text-zinc-900 dark:text-zinc-100">
                {status.tower.todayBestFloor}층
              </b>
              이고, 지금 수령하면 숙련 증서{" "}
              <b className="text-emerald-700 dark:text-emerald-300">
                {status.claimPreview.total.toLocaleString("ko-KR")}개
              </b>
              를 받습니다.
            </p>
            <p className="mt-2 text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
              재도전은 계속 가능하지만 오늘 보상은 한 번만 수령합니다. 기록을 더
              갱신한 뒤 수령하시겠습니까?
            </p>
            <div className="mt-4 grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={busy != null || !canAttempt}
                onClick={() => {
                  setConfirmClaimOpen(false);
                  onEnterBattle(isNewRun ? selectedStartOption?.floor : undefined);
                }}
                className="h-10 rounded-md border border-zinc-300 px-3 text-sm font-semibold text-zinc-700 transition hover:bg-zinc-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
              >
                더 도전하기
              </button>
              <button
                type="button"
                disabled={busy != null || !canClaim}
                onClick={() => void claim()}
                className="h-10 rounded-md bg-emerald-600 px-3 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {busy === "claim" ? "수령 중…" : "지금 수령"}
              </button>
            </div>
            <button
              type="button"
              disabled={busy != null}
              onClick={() => setConfirmClaimOpen(false)}
              className="mt-2 h-9 w-full rounded-md px-3 text-sm font-medium text-zinc-500 transition hover:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-50 dark:text-zinc-400 dark:hover:bg-zinc-800"
            >
              닫기
            </button>
          </div>
        </div>
      )}

      {status && (
        <MasteryCertificateTowerEntry
          status={{
            certificates: status.certificates,
            jobs: status.jobs,
            currentJobId: status.currentJobId ?? null,
          }}
          modalOpen={certificateModalOpen}
          onOpen={() => setCertificateModalOpen(true)}
          onClose={() => setCertificateModalOpen(false)}
          onUsed={async () => {
            await refresh();
            await onRefreshGameState?.();
          }}
        />
      )}

      {status && (
        <Card padding="md">
          <details>
            <summary className="cursor-pointer list-none text-base font-semibold">
              보상표
            </summary>
            <div className="mt-3 space-y-3">
              <div className="grid grid-cols-3 gap-x-4 gap-y-2 text-xs">
                {status.rewards.samples.map((row) => (
                  <CompactMetric
                    key={row.floor}
                    label={`${row.floor}층`}
                    value={row.reward.toLocaleString("ko-KR")}
                  />
                ))}
              </div>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                첫 도달 보너스:{" "}
                {status.rewards.milestones
                  .map((m) => `${m.floor}층 +${m.bonus}`)
                  .join(" · ")}
              </p>
            </div>
          </details>
        </Card>
      )}
    </main>
  );
}

export function MasteryCertificateTowerEntry({
  status,
  modalOpen,
  onOpen,
  onClose,
  onUsed,
}: {
  status: MasteryCertificateStatus;
  modalOpen: boolean;
  onOpen: () => void;
  onClose: () => void;
  onUsed: () => void | Promise<void>;
}) {
  return (
    <>
      <MasteryCertificateEntryCard
        certificates={status.certificates}
        onUse={onOpen}
      />
      <MasteryCertificateUseModal
        open={modalOpen}
        initialStatus={status}
        onClose={onClose}
        onUsed={onUsed}
      />
    </>
  );
}

export function MasteryTowerStartPicker({
  options,
  selectedFloor,
  onSelect,
}: {
  options: TowerStartChoice[];
  selectedFloor: number;
  onSelect: (floor: number) => void;
}) {
  return (
    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2" role="group" aria-label="등반 시작 위치">
      {options.map((option) => {
        const selected = selectedFloor === option.floor;
        return (
          <button
            key={option.floor}
            type="button"
            aria-pressed={selected}
            onClick={() => onSelect(option.floor)}
            className={`${SURFACE_INSET} px-3 py-2 text-left transition ${
              selected
                ? "border-emerald-500 ring-1 ring-emerald-500"
                : "hover:border-emerald-300 dark:hover:border-emerald-700"
            }`}
          >
            <span className="block text-sm font-semibold">
              {option.checkpointFloor === null
                ? "1층부터"
                : `${option.floor}층부터 시작`}
            </span>
            <span className="mt-0.5 block text-xs text-zinc-500 dark:text-zinc-400">
              {option.checkpointFloor === null
                ? "처음부터 전체 구간 등반"
                : `${option.checkpointFloor}층까지 오늘 기록으로 인정`}
            </span>
          </button>
        );
      })}
    </div>
  );
}

export function selectMasteryTowerStartFloor(
  options: TowerStartChoice[],
  previousFloor: number | null,
): number {
  if (
    previousFloor !== null &&
    options.some((option) => option.floor === previousFloor)
  ) {
    return previousFloor;
  }
  return options.at(-1)?.floor ?? 1;
}

function towerSkillName(id: string): string {
  const skill = V2_SKILLS[id as keyof typeof V2_SKILLS];
  return skill?.name ?? id;
}

function CompactMetric({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-[11px] text-zinc-500 dark:text-zinc-400">{label}</div>
      <div className="mt-0.5 font-semibold tabular-nums">{value}</div>
    </div>
  );
}
