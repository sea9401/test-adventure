"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { SURFACE_CARD, SURFACE_INSET } from "@/components/ui/surfaces";
import { UNEXPLORED_BOSS_CORE_MATERIAL, UNEXPLORED_BOSS_IDS } from "@/adventure/data/v2/unexploredBosses";
import {
  maxSelectableBossRisk,
  riskHpMultiplier,
  riskStatMultiplier,
} from "@/adventure/data/v2/unexploredBossRisk";
import {
  FINAL_BOSS_FRUIT_PITY,
  UNEXPLORED_FINAL_BOSS,
  UNEXPLORED_FINAL_BOSS_STONE_COST,
  UNEXPLORED_FINAL_BOSS_SUMMON_STONE,
  finalBossFruitChancePct,
  finalBossRewardLines,
  type UnexploredFinalBossState,
} from "@/adventure/data/v2/unexploredFinalBoss";

// 미개척지 흔적 보관함의 일곱째 카드. 여섯 우두머리를 모두 처치하기 전에는 소환만 잠기고 제작은 열려 있다
// (소환석은 거래할 수 있다). 잠김은 글자 색과 안내 문구로만 나타내고 카드 배경은 불투명하게 둔다.
export type UnexploredFinalBossCardProps = {
  /** 처치한 개인 보스 수(0~6). */
  defeatedCount: number;
  finalBoss: UnexploredFinalBossState;
  /** 보유 소환석. */
  stones: number;
  bossCores: number;
  spendableGold: number;
  /** 장비 해방 할인을 반영한 제작 골드. */
  goldCost: number;
  /** 이 카드의 제작·소환 요청이 진행 중. */
  busy: boolean;
  /** 다른 보스의 요청이 진행 중이라 누를 수 없음. */
  disabled: boolean;
  onCraft: () => void;
  onSummon: (riskTier: number) => void;
};

const multiplier = (value: number) => (Math.round(value * 100) / 100).toString();

export function UnexploredFinalBossCard({
  defeatedCount,
  finalBoss,
  stones,
  bossCores,
  spendableGold,
  goldCost,
  busy,
  disabled,
  onCraft,
  onSummon,
}: UnexploredFinalBossCardProps) {
  const [pickedRisk, setPickedRisk] = useState(0);
  const boss = UNEXPLORED_FINAL_BOSS;
  const total = UNEXPLORED_BOSS_IDS.length;
  const unlocked = defeatedCount >= total;
  const maxRisk = maxSelectableBossRisk({ defeated: finalBoss.defeated, best: finalBoss.bestRisk });
  const riskTier = Math.min(pickedRisk, maxRisk);
  const hasRecipe = bossCores >= UNEXPLORED_FINAL_BOSS_STONE_COST.bossCore && spendableGold >= goldCost;
  return (
    <article aria-label={boss.name} className={`${SURFACE_INSET} space-y-3 p-3`}>
      <div>
        <h3 className="text-sm font-bold">{UNEXPLORED_FINAL_BOSS_SUMMON_STONE.name}</h3>
        <p className="text-xs text-zinc-500 dark:text-zinc-400">
          보유 {stones.toLocaleString()}개 · 나만 전투
        </p>
        {!unlocked && (
          <p className="mt-1 text-xs font-semibold text-zinc-600 dark:text-zinc-300">
            여섯 우두머리를 모두 처치하면 열립니다 ({Math.max(0, defeatedCount)}/{total})
          </p>
        )}
      </div>
      <div className="grid gap-3 lg:grid-cols-2">
        <div className="space-y-3">
          <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1 text-xs">
            <dt>{UNEXPLORED_BOSS_CORE_MATERIAL.name}</dt>
            <dd className="text-right font-mono">{bossCores.toLocaleString()} / {UNEXPLORED_FINAL_BOSS_STONE_COST.bossCore}</dd>
            <dt>골드</dt>
            <dd className="text-right font-mono">{goldCost.toLocaleString()}G</dd>
          </dl>
          <ul className="space-y-0.5 text-xs text-zinc-600 dark:text-zinc-300">
            {boss.traits.map((trait) => <li key={trait}>{trait}</li>)}
          </ul>
        </div>
        <div className={`${SURFACE_CARD} space-y-1 p-3 text-xs`}>
          <p className="font-semibold">토벌 보상 기준 · 기여 등급 없음</p>
          {finalBossRewardLines().map((line) => <p key={line}>{line}</p>)}
          <p className="text-zinc-600 dark:text-zinc-300">연속으로 못 얻은 처치 {finalBoss.fruitPity}/{FINAL_BOSS_FRUIT_PITY}</p>
        </div>
      </div>
      {unlocked && maxRisk > 0 && (
        <div className="space-y-1 text-xs text-zinc-600 dark:text-zinc-300">
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label={`${boss.name} 위험도`}
              value={riskTier}
              disabled={busy || disabled}
              onChange={(event) => setPickedRisk(Number(event.target.value))}
              className="min-h-10 rounded-md border border-zinc-300 bg-white px-2 text-sm text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
            >
              {Array.from({ length: maxRisk + 1 }, (_, tier) => (
                <option key={tier} value={tier}>위험도 {tier}</option>
              ))}
            </select>
            <span>최고 처치 위험도 {finalBoss.bestRisk}</span>
          </div>
          {riskTier > 0 && (
            <p>
              체력 {multiplier(riskHpMultiplier(riskTier))}배 · 공격·방어 {multiplier(riskStatMultiplier(riskTier))}배 · SP 열매 VII 확률 {finalBossFruitChancePct(riskTier)}%
            </p>
          )}
        </div>
      )}
      <div className="grid grid-cols-2 gap-2 sm:max-w-xs">
        <Button
          size="xs"
          variant="secondary"
          loading={busy}
          disabled={busy || disabled || !hasRecipe}
          aria-label={`${boss.name} 소환석 제작`}
          onClick={onCraft}
        >
          제작
        </Button>
        <Button
          size="xs"
          variant="primary"
          loading={busy}
          disabled={busy || disabled || !unlocked || stones < 1}
          aria-label={`${boss.name} 소환`}
          onClick={() => onSummon(riskTier)}
        >
          소환
        </Button>
      </div>
    </article>
  );
}
