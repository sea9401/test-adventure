"use client";

// 협동 보스 상세 — 소환된 보스 인스턴스 하나의 토벌 화면(sessionId 단위, #714).
// 구조(옛 레이드 화면의 v2 이식): 보스 일러스트·이름·HP 숫자/바·플레이버 → 공격 버튼 →
// 참전자 명단(내 줄 강조) → 최근 공격. 공격 직후에는 이 화면에 결과 요약만 남기고
// (재공격·보상 수령을 바로 이어서) 전투 로그는 요약의 버튼으로 별도 페이지에서 본다.

/* eslint-disable @next/next/no-img-element */

import { CoopFreeSupportOption } from "./CoopFreeSupportOption";
import { SURFACE_CARD } from "@/components/ui/surfaces";
import { useEffect, useState } from "react";
import { SubViewHeader } from "@/components/ui/SubViewHeader";
import { Card } from "@/components/ui/Card";
import { CosmeticAvatar } from "@/components/ui/CosmeticAvatar";
import { confirmGameAction, type ConfirmGameAction } from "@/components/ui/gameDialog";
import { applyRegen, type StaminaState } from "@/adventure/v2/stamina";
import {
  COOP_ATTACK_STAMINA_COST,
  COOP_BOSSES,
  coopBossPortrait,
  COOP_TIER_LABEL,
  coopTierLabel,
  COOP_VISIBILITY_LABEL,
  COOP_VISIBILITY_OPTIONS,
  coopAttackCooldownMs,
  coopEnrageStatus,
  isStandardCoopBossKindId,
} from "@/adventure/data/v2/coopBosses";
import { coopKillingBlowReward } from "@/adventure/data/v2/coopRewards";
import {
  fmtCoopRemain,
  useCoopSessionState,
} from "@/adventure/v2/coop/useCoopBossState";
import {
  CoopContributionCriteria,
  CoopRewardTable,
} from "@/adventure/v2/coop/CoopRewardTable";
import { CoopPersonalRewardLines } from "@/adventure/v2/coop/CoopPersonalRewardLines";
import { finalBossSegmentLabel } from "@/adventure/data/v2/unexploredFinalBoss";
import { useEscapeKey } from "@/lib/useEscapeKey";
import { GameIcon } from "@/adventure/v2/GameIcon";
import { CombatMatchupSummary } from "@/adventure/battle/CombatMatchupSummary";
import { CoopRecentAttackList } from "./CoopRecentAttackList";
import {
  CoopLastAttackSummary,
  type CoopLastAttackSummaryData,
} from "./CoopLastAttackSummary";
import { TrackingThreatMeter } from "./TrackingThreatMeter";
import { InvincibleFortressStatus } from "./InvincibleFortressStatus";
import { SkywardCrystalEyeStatus } from "./SkywardCrystalEyeStatus";
import { ImmortalBerserkerStatus } from "./ImmortalBerserkerStatus";

function fmtPreviewNumber(value: number): string {
  return Number.isInteger(value) ? value.toLocaleString() : value.toFixed(1);
}

export const COOP_BOSS_PUBLICATION_CONFIRMATION =
  "전체 공개하면 모든 모험가가 이 보스를 볼 수 있습니다. 공개 후에는 나만 또는 길드원만으로 되돌릴 수 없습니다. 전체 공개할까요?";

export async function confirmCoopBossPublication({
  confirm,
  onPublish,
}: {
  confirm: ConfirmGameAction;
  onPublish: () => void;
}): Promise<boolean> {
  if (!(await confirm(COOP_BOSS_PUBLICATION_CONFIRMATION))) return false;
  onPublish();
  return true;
}

export function V2CoopBossDetailView({
  sessionId,
  stamina,
  staminaMax,
  staminaRegenBonusPct,
  setStamina,
  onBack,
  onOpenAttackLog,
}: {
  sessionId: string;
  stamina: StaminaState;
  staminaMax: number;
  staminaRegenBonusPct: number;
  setStamina: (s: StaminaState) => void;
  onBack: () => void;
  onOpenAttackLog: (attackId: number) => void;
}) {
  const {
    detail,
    missing,
    busy,
    notice,
    lastReward,
    attack,
    claim,
    setVisibility,
    setFreeSupport,
  } = useCoopSessionState({
    sessionId,
    setStamina,
  });
  const [now, setNow] = useState(() => Date.now());
  const [lastAttack, setLastAttack] =
    useState<CoopLastAttackSummaryData | null>(null);
  // 기여도 기준 안내 모달 — 헤더 우측 버튼으로 연다.
  const [criteriaOpen, setCriteriaOpen] = useState(false);
  useEscapeKey(() => setCriteriaOpen(false));
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const handleAttack = async (support = false) => {
    const result = await attack(support);
    if (result) setLastAttack(result);
  };

  if (missing) {
    return (
      <main className="mx-auto max-w-[720px] space-y-4 p-6 text-zinc-900 dark:text-zinc-100">
        <SubViewHeader title="협동 보스" onBack={onBack} />
        <Card padding="md">
          <p className="text-sm text-zinc-500 dark:text-zinc-400">
            존재하지 않는 토벌입니다.
          </p>
        </Card>
      </main>
    );
  }

  if (!detail) {
    return (
      <main className="mx-auto max-w-[720px] space-y-4 p-6 text-zinc-900 dark:text-zinc-100">
        <SubViewHeader title="협동 보스" onBack={onBack} />
        <p className="text-center text-xs text-zinc-500 dark:text-zinc-400">
          불러오는 중…
        </p>
      </main>
    );
  }

  const { session, my } = detail;
  const def = COOP_BOSSES[session.kind];
  const isPersonalBoss = def.rewardMode === "unexplored_personal";
  const killingBlowReward = isStandardCoopBossKindId(session.kind)
    ? coopKillingBlowReward(session.kind)
    : null;
  // 활성 판정 — 서버 sweep 전이라도 시간상 만료면 비활성 취급(공격 버튼 숨김).
  const ended =
    session.defeated || session.expired || session.expiresAt <= now;
  const active = !ended;
  const hpPct = Math.max(0, Math.min(100, (session.hp / session.maxHp) * 100));
  const bossMpMax = Math.max(0, session.bossMaxMp);
  const bossMp = Math.max(0, Math.min(bossMpMax, session.bossMp));
  const mpPct = bossMpMax > 0 ? (bossMp / bossMpMax) * 100 : 0;
  // 발악 단계 라이브 상태 — 현재 공유 HP 기준 발동/임박 단계(활성 보스만 표시).
  const enrage = active
    ? coopEnrageStatus(def, session.hp / session.maxHp)
    : null;
  const cooldownLeft =
    my.lastAttackAt != null
      ? my.lastAttackAt + coopAttackCooldownMs() - now
      : 0;
  const onCooldown = active && cooldownLeft > 0;
  const liveStamina = applyRegen(
    stamina,
    now,
    staminaMax,
    staminaRegenBonusPct,
  );
  const lowStamina = liveStamina.current < COOP_ATTACK_STAMINA_COST;
  const claimable = session.defeated && !my.claimed && my.damage > 0;
  // 전체 공개 전의 활성 보스만 소환자가 범위를 바꿀 수 있다. public 은 영구 잠금이다.
  const showScopeControl =
    !def.visibilityLocked &&
    session.isOwner &&
    active &&
    session.visibility !== "public";
  const showScopeBadge = !showScopeControl;

  return (
    <main
      className={`${SURFACE_CARD} mx-auto max-w-[720px] space-y-4 px-4 py-5 text-zinc-900 sm:p-6 dark:text-zinc-100`}
    >
      <SubViewHeader
        title={def.name}
        onBack={onBack}
        right={
          <span className="text-xs text-zinc-500 dark:text-zinc-400">
            {session.defeated
              ? "토벌 완료"
              : session.expired || session.expiresAt <= now
                ? "만료"
                : fmtCoopRemain(session.expiresAt - now)}
          </span>
        }
      />

      {/* 보스 헤더 — 일러스트·이름·HP·플레이버 */}
      <Card padding="md" className="ui-coop-card is-active space-y-3 text-center">
        <img
          src={coopBossPortrait(def, session.hp, session.maxHp)}
          alt={def.name}
          className={`ui-boss-portrait mx-auto h-24 w-24 rounded-lg border border-zinc-200 object-cover sm:h-28 sm:w-28 dark:border-zinc-700 ${
            active ? "" : "opacity-50 grayscale"
          }`}
        />
        <div>
          {def.segments && !session.defeated && (
            <p className="text-xs font-semibold text-zinc-700 dark:text-zinc-200">
              {finalBossSegmentLabel(session.hp, session.maxHp)}
            </p>
          )}
          {session.riskTier ? (
            <p className="mt-0.5 text-xs font-semibold text-rose-700 dark:text-rose-300">
              위험도 {session.riskTier}
            </p>
          ) : null}
          {session.summonedByName && (
            <p className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
              {session.summonedByName} 님이 소환
            </p>
          )}
          {showScopeBadge && (
            <span className="mt-1 inline-block rounded border border-zinc-200 bg-zinc-50 px-2 py-0.5 text-[10px] text-zinc-500 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-400">
              {isPersonalBoss
                ? "나만 전투"
                : `공개 범위 · ${COOP_VISIBILITY_LABEL[session.visibility]}`}
            </span>
          )}
          <p className="mt-0.5 font-mono text-sm text-zinc-600 dark:text-zinc-300">
            {session.hp.toLocaleString()} / {session.maxHp.toLocaleString()}
          </p>
        </div>
        <div className="space-y-1.5">
          <div className="war-meter-track h-3 w-full overflow-hidden rounded bg-zinc-200 dark:bg-zinc-800">
            <div
              className={`war-meter-fill h-full rounded transition-[width] ${
                session.defeated ? "bg-zinc-400" : "bg-rose-500"
              }`}
              style={{ width: `${hpPct}%` }}
            />
          </div>
          {bossMpMax > 0 && (
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px] text-zinc-500 dark:text-zinc-400">
                <span>보스 MP</span>
                <span className="font-mono">
                  {bossMp.toLocaleString()} / {bossMpMax.toLocaleString()}
                  {bossMp === 0 && " · 탈진"}
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded bg-zinc-200 dark:bg-zinc-800">
                <div
                  className={`h-full rounded transition-[width] ${
                    bossMp === 0 ? "bg-zinc-400" : "bg-sky-500"
                  }`}
                  style={{ width: `${mpPct}%` }}
                />
              </div>
            </div>
          )}
          <TrackingThreatMeter
            value={session.trackingThreat}
            max={session.trackingThreatMax}
          />
          {session.kind === "invincible_fortress" && (
            <InvincibleFortressStatus status={session} />
          )}
          {session.kind === "skyward_crystal_eye" && (
            <SkywardCrystalEyeStatus status={session} />
          )}
          {session.kind === "immortal_berserker" && (
            <ImmortalBerserkerStatus status={session} />
          )}
        </div>

        {/* 발악 단계 트래커 — 현재 HP 기준 발동/임박/예정 단계를 라이브로. 토벌이
            진행될수록 보스가 더 사나워지는 것을 미리 보여준다(예고). */}
        {enrage && enrage.totalStages > 0 && (
          <div className="space-y-1">
            <div className="flex flex-wrap items-center justify-center gap-1">
              <span className="text-[10px] font-semibold text-rose-600 dark:text-rose-400">
                발악 {enrage.activeCount}/{enrage.totalStages}
              </span>
              {enrage.stages.map(({ stage, active: on }) => {
                const isNext = enrage.nextStage === stage;
                return (
                  <span
                    key={stage.hpFraction}
                    className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium ${
                      on
                        ? "border border-rose-400/60 bg-rose-500/15 text-rose-700 dark:text-rose-300"
                        : isNext
                          ? "border border-amber-400 font-semibold text-amber-700 dark:text-amber-300"
                          : "border border-zinc-200 text-zinc-400 dark:border-zinc-700"
                    }`}
                  >
                    {on ? (
                      <GameIcon name="Campfire" size={12} weight="fill" />
                    ) : isNext ? (
                      <GameIcon name="Warning" size={12} weight="fill" />
                    ) : null}
                    HP{" "}
                    {Math.round(stage.hpFraction * 100)}%
                  </span>
                );
              })}
            </div>
            {enrage.nextStage && (
              <p className="text-[11px] text-amber-700 dark:text-amber-400">
                다음 발악 (HP {Math.round(enrage.nextStage.hpFraction * 100)}%) —{" "}
                {enrage.nextStage.note}
              </p>
            )}
          </div>
        )}

        <p className="text-xs text-zinc-500 dark:text-zinc-400">{def.desc}</p>
        {def.traits.length > 0 && (
          <div className="flex flex-wrap justify-center gap-1">
            {def.traits.map((t) => (
              <span
                key={t}
                className="rounded border border-zinc-200 bg-zinc-50 px-1.5 py-0.5 text-[10px] text-zinc-600 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300"
              >
                {t}
              </span>
            ))}
          </div>
        )}

        {active && (
          <div className="space-y-1.5">
            <button
              type="button"
              disabled={busy || onCooldown || lowStamina}
              onClick={() => void handleAttack()}
              className="ui-game-button ui-lift-card mx-auto min-h-11 w-full max-w-xs rounded-md border border-rose-600 bg-rose-600 px-3 py-2.5 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
            >
              {busy
                ? "전투 중…"
                : onCooldown
                  ? `재공격 ${Math.ceil(cooldownLeft / 1000)}초 후`
                  : lowStamina
                    ? `스태미너 부족 (${COOP_ATTACK_STAMINA_COST} 필요)`
                    : `공격 (스태미너 ${COOP_ATTACK_STAMINA_COST})`}
            </button>
            {killingBlowReward && (
              <p className="text-[11px] text-emerald-700 dark:text-emerald-300">
                일반 공격 처치 확정타 보너스 · 협동 주화 ×{killingBlowReward.coin} +{" "}
                {killingBlowReward.bossMaterialName} ×
                {killingBlowReward.bossMaterialCount}
              </p>
            )}
            {session.allowFreeSupport && !isPersonalBoss && (
              <div className="space-y-1 pt-2">
                <button
                  type="button"
                  disabled={busy || onCooldown}
                  onClick={() => void handleAttack(true)}
                  className="mx-auto min-h-11 w-full max-w-xs rounded-md border border-emerald-600 px-3 py-2.5 text-sm font-semibold text-emerald-700 hover:bg-emerald-50 disabled:opacity-50 dark:text-emerald-300 dark:hover:bg-emerald-950"
                >
                  무료 지원
                </button>
                <p className="text-[11px] text-zinc-600 dark:text-zinc-300">
                  스태미나 소모·기여도·처치 확정타 보상 없음. 기존 보상 자격은 유지됩니다.
                  일반 공격과 재공격 대기시간을 공유합니다.
                </p>
              </div>
            )}
          </div>
        )}
        {session.defeated && (
          <p className="text-sm font-medium text-emerald-700 dark:text-emerald-400">
            모험가들의 손에 쓰러졌다!
          </p>
        )}
        {!session.defeated && ended && (
          <p className="text-sm text-zinc-500 dark:text-zinc-400">
            시간 안에 쓰러뜨리지 못했다. 보스는 떠났다.
          </p>
        )}
        {claimable && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void claim()}
            className="ui-game-button ui-quest-card is-claimable mx-auto min-h-11 w-full max-w-xs rounded-md border border-emerald-600 bg-emerald-600 px-3 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            {isPersonalBoss
              ? "개인 토벌 보상 수령"
              : my.tier
                ? `기여 보상 수령 (${COOP_TIER_LABEL[my.tier]})`
                : "기준 미달 확인"}
          </button>
        )}
        {lastAttack && (
          <CoopLastAttackSummary
            result={lastAttack}
            onOpenAttackLog={onOpenAttackLog}
          />
        )}
        {my.damage > 0 && (
          <p className="text-xs text-zinc-600 dark:text-zinc-300">
            내 누적 {my.damage.toLocaleString()} ({my.attackCount}회)
            {my.tier && (
              <span className="ml-1 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 dark:bg-amber-900 dark:text-amber-200">
                {COOP_TIER_LABEL[my.tier]}
              </span>
            )}
            {session.defeated && my.claimed && " · 보상 수령 완료"}
          </p>
        )}
      </Card>

      {detail.combatPreview && (
        <Card padding="md" className="space-y-3">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-sm font-semibold">전투 예상</span>
            <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
              현재 HP 기준
            </span>
          </div>
          <CombatMatchupSummary
            heading={false}
            enemyLabel="보스"
            player={{
              accuracyRating: detail.combatPreview.player.accRating,
              evasionRating: detail.combatPreview.player.evaRating,
            }}
            enemy={{
              accuracyRating: detail.combatPreview.boss.accuracy,
              evasionRating: detail.combatPreview.boss.evasion,
            }}
          />
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-md border border-zinc-200 px-2 py-1.5 dark:border-zinc-700">
              <div className="text-[10px] text-zinc-500 dark:text-zinc-400">
                보스 공격
              </div>
              <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                {fmtPreviewNumber(detail.combatPreview.boss.atk)}
              </div>
              <div className="text-[10px] text-zinc-500 dark:text-zinc-400">
                속도 {fmtPreviewNumber(detail.combatPreview.boss.effectiveSpd)}
              </div>
            </div>
            <div className="rounded-md border border-zinc-200 px-2 py-1.5 dark:border-zinc-700">
              <div className="text-[10px] text-zinc-500 dark:text-zinc-400">
                보스 방어
              </div>
              <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                {fmtPreviewNumber(detail.combatPreview.boss.def)}
              </div>
              <div className="text-[10px] text-zinc-500 dark:text-zinc-400">
                마법방어{" "}
                {fmtPreviewNumber(detail.combatPreview.boss.magicDef)}
              </div>
            </div>
          </div>
        </Card>
      )}

      {session.isOwner && active && !isPersonalBoss && (
        <Card padding="md">
          <CoopFreeSupportOption
            checked={session.allowFreeSupport}
            disabled={busy}
            onChange={(allowed) => void setFreeSupport(allowed)}
          />
        </Card>
      )}

      {/* 소환자 전용 — 소환 후 공개 범위 변경. 나만/길드원만으로 시작해 기여 보상을 쌓은 뒤 공개로. */}
      {showScopeControl && (
        <Card padding="md" className="space-y-2">
          <div className="flex items-baseline justify-between">
            <span className="text-sm font-semibold">공개 범위</span>
            <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
              소환자 전용
            </span>
          </div>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            전체 공개 전에는 나만 또는 길드원과 준비할 수 있어요. 전체 공개 후에는
            범위를 다시 줄일 수 없습니다.
          </p>
          <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3">
            {COOP_VISIBILITY_OPTIONS.map(([val, label]) => {
              const cur = session.visibility === val;
              return (
                <button
                  key={val}
                  type="button"
                  disabled={busy || cur}
                  onClick={() => {
                    if (val === "public") {
                      void confirmCoopBossPublication({
                        confirm: confirmGameAction,
                        onPublish: () => void setVisibility(val),
                      });
                      return;
                    }
                    void setVisibility(val);
                  }}
                  aria-pressed={cur}
                  className={`flex-1 rounded-md border px-2 py-1.5 text-xs font-medium transition disabled:cursor-default ${
                    cur
                      ? "border-rose-500 bg-rose-500/15 text-rose-700 dark:text-rose-300"
                      : "border-zinc-300 text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </Card>
      )}

      {notice && (
        <div className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:border-amber-700 dark:bg-zinc-950 dark:text-amber-300">
          {notice}
        </div>
      )}

      {/* 일반 보스는 기여 보상, 개인 보스는 확정 재료와 독립 고유 드롭을 안내한다. */}
      {!session.defeated && (
        <Card padding="md" className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="text-sm font-semibold">
              {isPersonalBoss ? "개인 토벌 보상" : "기여 보상"}
            </div>
            {!isPersonalBoss && (
              <button
                type="button"
                onClick={() => setCriteriaOpen(true)}
                className="shrink-0 rounded-md border border-zinc-300 px-2 py-0.5 text-[11px] font-medium text-zinc-600 transition hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-900"
              >
                기여 기준
              </button>
            )}
          </div>
          <CoopRewardTable
            kind={def}
            myDamage={isPersonalBoss ? undefined : my.damage}
            hideCaptions
          />
        </Card>
      )}

      {/* 기여도 기준 모달 — 요구 딜 산식과 티어별 기준 안내. */}
      {criteriaOpen && (
        <>
          <div
            className="fixed inset-0 z-40 bg-black/50"
            onClick={() => setCriteriaOpen(false)}
            aria-hidden
          />
          <div
            role="dialog"
            aria-label="기여도 기준"
            className="fixed left-1/2 top-1/2 z-50 w-[min(92vw,420px)] -translate-x-1/2 -translate-y-1/2 rounded-lg border border-zinc-200 bg-white p-4 shadow-2xl dark:border-zinc-700 dark:bg-zinc-900"
          >
            <div className="mb-2 flex items-center justify-between gap-3">
              <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                기여도 기준: {def.name}
              </h2>
              <button
                type="button"
                onClick={() => setCriteriaOpen(false)}
                className="rounded p-1 text-zinc-400 transition hover:bg-zinc-100 hover:text-zinc-600 dark:hover:bg-zinc-800"
                aria-label="닫기"
              >
                ✕
              </button>
            </div>
            <CoopContributionCriteria kind={def} />
          </div>
        </>
      )}

      {lastReward && (
        <div className="ui-reward-flash rounded-md border border-emerald-300 bg-emerald-50 px-4 py-3 dark:border-emerald-800/60 dark:bg-zinc-950">
          <p className="text-sm font-semibold text-emerald-800 dark:text-emerald-300">
            {lastReward.rewardMode === "unexplored_personal"
              ? "개인 토벌 보상 획득!"
              : `${coopTierLabel(lastReward.tier)} 보상 획득!`}
          </p>
          <ul className="mt-1 space-y-0.5 text-xs text-emerald-700 dark:text-emerald-400">
            {lastReward.rewardMode === "unexplored_personal" ? (
              <CoopPersonalRewardLines reward={lastReward} />
            ) : (
              <>
                {lastReward.coopCoin != null && lastReward.coopCoin > 0 && (
                  <li>협동 주화 ×{lastReward.coopCoin}</li>
                )}
                {lastReward.bossMaterialCount != null &&
                  lastReward.bossMaterialCount > 0 && (
                    <li>
                      {lastReward.bossMaterialName ?? "보스 재료"} ×
                      {lastReward.bossMaterialCount}
                    </li>
                  )}
                {lastReward.equipmentBoxName && (
                  <li>{lastReward.equipmentBoxName} (소모품 탭에서 사용)</li>
                )}
                {lastReward.uniqueId && (
                  <li>
                    보스 유니크{" "}
                    <span className="font-semibold">{lastReward.uniqueName}</span>{" "}
                    (인벤토리에서 확인)
                  </li>
                )}
                {lastReward.spFruitCount > 0 && (
                  <li>
                    {lastReward.spFruitName ?? "SP 열매"} ×
                    {lastReward.spFruitCount} (소모품 탭에서 사용 시 SP 최대치 ↑)
                  </li>
                )}
              </>
            )}
          </ul>
        </div>
      )}

      {/* 참전자 명단 — 데미지 내림차순, 내 줄 강조 */}
      {detail.top.length > 0 && (
        <Card padding="md" className="space-y-1.5">
          <div className="flex items-baseline justify-between">
            <span className="text-sm font-semibold">참전자</span>
            <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
              {detail.participantCount}명
            </span>
          </div>
          <div className="space-y-0.5">
            {detail.top.map((t, i) => (
              <div
                key={`${t.name}-${i}`}
                className={`flex items-center justify-between gap-2 rounded px-2 py-1 text-sm ${
                  t.isMe
                    ? "bg-amber-50 font-medium dark:bg-zinc-950 dark:text-amber-200 dark:ring-1 dark:ring-amber-800"
                    : i % 2 === 1
                      ? "bg-zinc-50 dark:bg-zinc-800"
                      : ""
                }`}
              >
                <span className="flex min-w-0 items-center gap-2 truncate">
                  <span className="inline-block w-6 shrink-0 text-right text-xs text-zinc-400">
                    {i + 1}
                  </span>
                  <CosmeticAvatar
                    avatar={t.avatar}
                    name={t.name}
                    profileBorder={t.profileBorder}
                    width={28}
                    height={28}
                    sizes="28px"
                    className="h-7 w-7 rounded-md"
                  />
                  <span className="min-w-0 truncate">
                    {t.name}
                    {t.isMe && (
                      <span className="ml-1 text-[10px] text-amber-600 dark:text-amber-400">
                        나
                      </span>
                    )}
                  </span>
                </span>
                <span className="shrink-0 font-mono text-xs text-zinc-600 dark:text-zinc-300">
                  {t.damage.toLocaleString()}
                </span>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* 최근 공격 활동 */}
      {detail.recentAttacks.length > 0 && (
        <CoopRecentAttackList
          attacks={detail.recentAttacks}
          onOpenAttackLog={onOpenAttackLog}
        />
      )}
    </main>
  );
}
