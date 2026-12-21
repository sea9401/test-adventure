"use client";

// 협동 보스 기여 보상 테이블 — 소환 정보(목록)·토벌 중(상세) 공용.
// 보상 개편(2026-06-26): 보상은 SP 열매뿐. 도달한 각 보상 티어(GOLD/EPIC/LEGEND)를 독립
//   굴림 → 통과 시 1개(LEGEND 달성 시 최대 3개). 티어별 수령 확률을 표로. myDamage 전달 시
//   내 현재 티어 강조 + 다음 티어까지 남은 데미지 안내(때리는 중 동기부여).

import {
  COOP_SP_FRUIT_CHANCE,
  COOP_TIER_LABEL,
  COOP_TIER_ORDER,
  COOP_UNIQUE_CHANCE,
  coopBossDurationLabel,
  coopSpFruitMaxAt,
  coopTierThresholdFor,
  coopTierForRatio,
  isStandardCoopBossKindId,
  type CoopBossKind,
  type CoopRewardTier,
} from "@/adventure/data/v2/coopBosses";
import { SP_FRUIT, fruitTierForBoss } from "@/adventure/data/v2/spFruit";
import { V2_EQUIPMENT } from "@/adventure/data/v2/v2Equipment";
import {
  COOP_BOSS_MATERIAL,
  COOP_EQUIPMENT_BOX,
  coopExtraRewardRuleFor,
  coopKillingBlowReward,
} from "@/adventure/data/v2/coopRewards";
import {
  UNEXPLORED_BOSSES,
  UNEXPLORED_BOSS_CORE_MATERIAL,
  parseUnexploredBossId,
} from "@/adventure/data/v2/unexploredBosses";
import { UNEXPLORED_BOSS_COOP_COIN } from "@/adventure/data/v2/unexploredBossRewards";
import { finalBossRewardLines } from "@/adventure/data/v2/unexploredFinalBoss";
import { SURFACE_INSET } from "@/components/ui/surfaces";

// 보상 캡션 — 무엇을 주나(SP 열매 이름·효과 + 보스 전용 유니크 트로피). 인라인/모달 공용.
export function CoopRewardCaptions({ kind }: { kind: CoopBossKind }) {
  if (!isStandardCoopBossKindId(kind.id)) return null;
  const fruitTier = fruitTierForBoss(kind.id);
  const fruit = fruitTier != null ? SP_FRUIT[fruitTier] : null;
  const uniqueNames = kind.uniqueIds
    .map((id) => V2_EQUIPMENT[id]?.name)
    .filter((n): n is string => Boolean(n));
  const killingBlow = coopKillingBlowReward(kind.id);
  return (
    <div className="space-y-1.5">
      <p className="text-xs text-zinc-600 dark:text-zinc-300">
        처치 확정타 · 협동 주화 ×{killingBlow.coin} + {killingBlow.bossMaterialName} ×
        {killingBlow.bossMaterialCount}
        <span className="text-zinc-400 dark:text-zinc-500">
          {" "}(기여 등급과 별도 즉시 지급)
        </span>
      </p>
      {fruit && (
        <p className="text-xs text-zinc-600 dark:text-zinc-300">
          보상 ·{" "}
          <span className="font-medium text-amber-700 dark:text-amber-300">
            {fruit.name}
          </span>{" "}
          <span className="text-zinc-400 dark:text-zinc-500">
            (사용 시 SP 최대치 +{fruit.spPerUse})
          </span>
        </p>
      )}
      {uniqueNames.length > 0 && (
        <p className="text-xs text-zinc-600 dark:text-zinc-300">
          트로피 ·{" "}
          <span className="font-medium text-violet-700 dark:text-violet-300">
            {uniqueNames.join(" · ")}
          </span>{" "}
          <span className="text-zinc-400 dark:text-zinc-500">
            (보스 전용 유니크 {uniqueNames.length}종 · EPIC+ 랜덤 1개)
          </span>
        </p>
      )}
    </div>
  );
}

function pct(n: number): string {
  return `${Math.round(n * 100)}%`;
}

function requiredDamage(kind: CoopBossKind, tier: CoopRewardTier): number {
  return Math.ceil(coopTierThresholdFor(tier, kind) * kind.sharedMaxHp);
}

function rewardDropList(kind: CoopBossKind, tier: CoopRewardTier): string {
  if (!isStandardCoopBossKindId(kind.id)) return "개인 토벌 보상";
  const fruitTier = fruitTierForBoss(kind.id);
  const fruit = fruitTier != null ? SP_FRUIT[fruitTier] : null;
  const uniqueNames = kind.uniqueIds
    .map((id) => V2_EQUIPMENT[id]?.name)
    .filter((n): n is string => Boolean(n));
  const fruitChance = COOP_SP_FRUIT_CHANCE[tier];
  const uniqueChance = COOP_UNIQUE_CHANCE[tier];
  const extra = coopExtraRewardRuleFor(kind.id, tier);
  const bossMaterial = COOP_BOSS_MATERIAL[kind.id];
  const equipmentBox = COOP_EQUIPMENT_BOX[kind.id];
  const drops: string[] = [];

  drops.push(`협동 주화 x${extra.coin}`);
  drops.push(`${bossMaterial.name} x${extra.bossMaterial}`);
  if (extra.equipmentBoxChance > 0) {
    drops.push(
      `${equipmentBox.name} (${Math.round(extra.equipmentBoxChance * 100)}%)`,
    );
  }
  if (fruit && fruitChance > 0) {
    drops.push(`${fruit.name} (${pct(fruitChance)})`);
  }
  if (uniqueChance > 0 && uniqueNames.length > 0) {
    drops.push(`보스 유니크 (${pct(uniqueChance)})`);
  }
  return drops.length > 0 ? drops.join(", ") : "드랍 없음";
}

export function CoopContributionCriteria({ kind }: { kind: CoopBossKind }) {
  if (!isStandardCoopBossKindId(kind.id)) {
    return (
      <p className="text-xs text-zinc-600 dark:text-zinc-300">
        개인 토벌 보상은 기여도 티어를 사용하지 않습니다.
      </p>
    );
  }
  const fruitTier = fruitTierForBoss(kind.id);
  const hasFruit = fruitTier != null;
  const killingBlow = coopKillingBlowReward(kind.id);
  return (
    <div className="space-y-3 text-xs text-zinc-600 dark:text-zinc-300">
      <p>
        기여도는{" "}
        <span className="font-semibold text-zinc-900 dark:text-zinc-100">
          내 누적 데미지 ÷ 보스 최대 HP
        </span>
        로 계산합니다. 보스가 처치되었을 때 도달한 가장 높은 티어 기준으로 보상을
        받을 수 있습니다.
      </p>
      <p className="font-medium text-emerald-700 dark:text-emerald-300">
        마지막 공격으로 보스를 처치하면 기여 등급과 별도로 협동 주화 ×
        {killingBlow.coin}, {killingBlow.bossMaterialName} ×
        {killingBlow.bossMaterialCount}을 즉시 받습니다.
      </p>
      <div className="overflow-hidden rounded-md border border-zinc-200 dark:border-zinc-700">
        <table className="w-full border-collapse text-left">
          <thead className="bg-zinc-100 text-xs text-zinc-600 dark:bg-zinc-900 dark:text-zinc-300">
            <tr>
              <th className="border-b border-zinc-200 px-2 py-1.5 dark:border-zinc-700">
                보상 단계
              </th>
              <th className="border-b border-zinc-200 px-2 py-1.5 text-right dark:border-zinc-700">
                비율
              </th>
              <th className="border-b border-zinc-200 px-2 py-1.5 text-right dark:border-zinc-700">
                필요 데미지
              </th>
            </tr>
          </thead>
          <tbody>
            {COOP_TIER_ORDER.map((tier, index) => (
              <tr
                key={tier}
                className={
                  index % 2 === 0
                    ? "bg-white dark:bg-zinc-900"
                    : "bg-zinc-50 dark:bg-zinc-900"
                }
              >
                <td className="border-t border-zinc-100 px-2 py-1.5 font-semibold dark:border-zinc-700">
                  {COOP_TIER_LABEL[tier]}
                </td>
                <td className="border-t border-zinc-100 px-2 py-1.5 text-right font-mono dark:border-zinc-700">
                  {pct(coopTierThresholdFor(tier, kind))}+
                </td>
                <td className="border-t border-zinc-100 px-2 py-1.5 text-right font-mono dark:border-zinc-700">
                  {requiredDamage(kind, tier).toLocaleString()}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-zinc-500 dark:text-zinc-400">
        {hasFruit
          ? "GOLD 이상부터 SP 열매를 굴리고, EPIC 이상부터 보스 유니크를 별도로 굴립니다."
          : "도달 티어에 따라 보스 재료와 장비 상자 보상이 달라지고, EPIC 이상부터 보스 유니크를 별도로 굴립니다."}
      </p>
    </div>
  );
}

export function CoopRewardTable({
  kind,
  myDamage,
  hideCaptions,
}: {
  kind: CoopBossKind;
  /** 내 누적 기여 — 전달 시 현재 티어 강조 + 다음 티어 진행 안내. */
  myDamage?: number;
  /** 보상 캡션(무엇을 주나)을 인라인에서 숨김 — 상세 화면은 모달 버튼으로 대체. 기본 표시. */
  hideCaptions?: boolean;
}) {
  if (!isStandardCoopBossKindId(kind.id)) {
    const bossId = parseUnexploredBossId(kind.id);
    if (!bossId) {
      // 미답의 왕: 재료와 고유 장비 없이 SP 열매 VII과 HP 성장 단계.
      return (
        <div className={`${SURFACE_INSET} space-y-1 p-3 text-xs text-zinc-700 dark:text-zinc-200`}>
          {finalBossRewardLines().map((line) => <p key={line}>{line}</p>)}
        </div>
      );
    }
    const boss = UNEXPLORED_BOSSES[bossId];
    return (
      <div className={`${SURFACE_INSET} space-y-2 p-3 text-xs`}>
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-zinc-700 dark:text-zinc-200">
          <span>{UNEXPLORED_BOSS_CORE_MATERIAL.name} ×1 확정</span>
          <span>연결 특화 재료 ×1 확정</span>
          <span>협동 주화 ×{UNEXPLORED_BOSS_COOP_COIN} 확정</span>
        </div>
        <ul className="space-y-1 text-violet-700 dark:text-violet-300">
          {boss.uniqueDrops.map((drop) => (
            <li key={drop.equipmentId} className="flex justify-between gap-3">
              <span>{V2_EQUIPMENT[drop.equipmentId].name}</span>
              <strong>{drop.chancePct}%</strong>
            </li>
          ))}
        </ul>
        <p className="text-zinc-500 dark:text-zinc-400">
          고유 장비 3종은 각각 독립적으로 등장합니다.
        </p>
      </div>
    );
  }
  const myTier =
    myDamage != null && myDamage > 0
      ? coopTierForRatio(myDamage / kind.sharedMaxHp, kind)
      : null;
  const nextTier =
    myDamage != null
      ? COOP_TIER_ORDER.find(
          (t) => myDamage < coopTierThresholdFor(t, kind) * kind.sharedMaxHp,
        )
      : undefined;
  // 이 보스의 SP 열매 등급(산악→I·협곡→II·호수→III).
  const fruitTier = fruitTierForBoss(kind.id);
  const fruit = fruitTier != null ? SP_FRUIT[fruitTier] : null;
  const duration = coopBossDurationLabel(kind);
  return (
    <div className="space-y-1.5">
      {/* 보상 캡션(무엇을 주나) — 상세 화면(hideCaptions)은 모달로 빼고, 목록은 인라인 유지. */}
      {!hideCaptions && <CoopRewardCaptions kind={kind} />}
      <div className="overflow-x-auto rounded-md border border-zinc-300 bg-zinc-900 dark:border-zinc-700">
        <table className="min-w-[620px] w-full border-collapse text-center text-xs leading-tight text-zinc-100">
          <thead>
            <tr className="bg-zinc-800">
              <th
                colSpan={3}
                className="border border-zinc-700 px-2 py-1.5 font-semibold"
              >
                소환조건
              </th>
              <th className="border border-zinc-700 px-2 py-1.5 font-semibold">
                소환서 {kind.scrollCost}장
              </th>
              <th className="border border-zinc-700 px-2 py-1.5 font-semibold">
                제한시간
              </th>
            </tr>
            <tr className="bg-zinc-800">
              <th className="w-20 border border-zinc-700 px-2 py-1.5 font-semibold">
                이름
              </th>
              <th className="w-24 border border-zinc-700 px-2 py-1.5 font-semibold">
                체력
              </th>
              <th className="w-28 border border-zinc-700 px-2 py-1.5 font-semibold">
                요구딜
              </th>
              <th className="border border-zinc-700 px-2 py-1.5 font-semibold">
                Droplist
              </th>
              <th className="w-20 border border-zinc-700 px-2 py-1.5 font-semibold">
                {duration}
              </th>
            </tr>
          </thead>
          <tbody>
            {COOP_TIER_ORDER.map((tier, index) => {
              const mine = myTier === tier;
              const rowClass = mine
                ? "bg-zinc-950 text-amber-100 ring-1 ring-inset ring-amber-700"
                : index % 2 === 0
                  ? "bg-zinc-900"
                  : "bg-zinc-800";
              return (
                <tr key={tier} className={rowClass}>
                  {index === 0 && (
                    <>
                      <td
                        rowSpan={COOP_TIER_ORDER.length}
                        className="border border-zinc-700 px-2 py-2 font-semibold align-middle"
                      >
                        {kind.name}
                      </td>
                      <td
                        rowSpan={COOP_TIER_ORDER.length}
                        className="border border-zinc-700 px-2 py-2 font-mono font-semibold align-middle"
                      >
                        {kind.sharedMaxHp.toLocaleString()}
                      </td>
                    </>
                  )}
                  <td className="border border-zinc-700 px-2 py-1.5 align-middle">
                    <span className="block font-semibold">
                      {COOP_TIER_LABEL[tier]}
                    </span>
                    <span className="text-xs text-zinc-400">
                      기여 기준
                    </span>
                    {mine && (
                      <span className="ml-1 rounded bg-amber-400 px-1 text-xs font-semibold text-zinc-950">
                        현재
                      </span>
                    )}
                  </td>
                  <td className="border border-zinc-700 px-2 py-1.5 align-middle">
                    {rewardDropList(kind, tier)}
                  </td>
                  {index === 0 && (
                    <td
                      rowSpan={COOP_TIER_ORDER.length}
                      className="border border-zinc-700 px-2 py-2 font-semibold align-middle"
                    >
                      {duration}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {myDamage != null && nextTier && (
        <p className="text-xs text-zinc-500 dark:text-zinc-400">
          {nextTier === COOP_TIER_ORDER[0]
            ? "기본 보상"
            : `추가 보상(${COOP_TIER_LABEL[nextTier]})`}
          까지{" "}
          <span className="font-mono font-medium text-zinc-700 dark:text-zinc-200">
            {Math.max(
              0,
              Math.ceil(
                coopTierThresholdFor(nextTier, kind) * kind.sharedMaxHp -
                  myDamage,
              ),
            ).toLocaleString()}
          </span>{" "}
          데미지
        </p>
      )}
      {fruit && myTier && coopSpFruitMaxAt(myTier) > 0 && (
        <p className="text-xs text-amber-700 dark:text-amber-400">
          현재 단계 보상 (토벌 성공 시 {fruit.name} 최대{" "}
          {coopSpFruitMaxAt(myTier)}개 (각 단계 확률 독립 굴림)
        </p>
      )}
      {fruit ? (
        <p className="text-xs text-zinc-400 dark:text-zinc-500">
          기여 기준 = 내 누적 데미지 ÷ 보스 최대 HP. 최소 기여도를 채우면 모두 같은 기본
          보상을 받고, 기본·EPIC·LEGEND 단계마다 따로 굴려 통과 시 {fruit.name} 1개. LEGEND
          달성 시 최대 3개.
        </p>
      ) : (
        <p className="text-xs text-zinc-400 dark:text-zinc-500">
          기여 기준 = 내 누적 데미지 ÷ 보스 최대 HP. 최소 기여도를 채우면 모두 같은 기본
          보상을 받고, 보스별 재료와 장비 상자는 도달 단계 기준으로 더 받습니다.
        </p>
      )}
    </div>
  );
}
