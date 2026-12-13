"use client";

// 정적 보스 초상은 next/image 대신 raw <img> 사용(협동 보스 화면과 같은 방식).
/* eslint-disable @next/next/no-img-element */
import { Card } from "@/components/ui/Card";
import { COOP_BOSSES, coopBossPortrait } from "@/adventure/data/v2/coopBosses";
import { finalBossSegmentIndex, finalBossSegmentLabel, finalBossSegmentMonster } from "@/adventure/data/v2/unexploredFinalBoss";
import { CoopPersonalRewardLines } from "@/adventure/v2/coop/CoopPersonalRewardLines";
import { CoopRewardTable } from "@/adventure/v2/coop/CoopRewardTable";
import { UnexploredFinalBossCard, type UnexploredFinalBossCardProps } from "@/adventure/v2/unexplored/UnexploredFinalBossCard";

// 미답의 왕 화면 QA. 소환 카드의 세 상태, 토벌 보상표, 구간 표시, 수령 결과를 본다. 로그인/DB 불필요.
const noop = () => {};
const BASE: UnexploredFinalBossCardProps = {
  defeatedCount: 6,
  finalBoss: { defeated: false, bestRisk: 0, fruitPity: 0 },
  stones: 0,
  bossCores: 0,
  spendableGold: 0,
  goldCost: 10_000_000,
  busy: false,
  disabled: false,
  onCraft: noop,
  onSummon: noop,
};
const CARDS: { title: string; props: UnexploredFinalBossCardProps }[] = [
  { title: "잠김 · 재료 부족", props: { ...BASE, defeatedCount: 4, bossCores: 12 } },
  { title: "열림 · 첫 도전", props: { ...BASE, stones: 1, bossCores: 30, spendableGold: 12_000_000 } },
  {
    title: "처치 뒤 · 위험도 선택 · 큰 수치",
    props: {
      ...BASE,
      stones: 12,
      bossCores: 1234,
      spendableGold: 9_876_543_210,
      goldCost: 9_300_000,
      finalBoss: { defeated: true, bestRisk: 6, fruitPity: 17 },
    },
  },
];
const KING = COOP_BOSSES.unreached_king;
const SEGMENT_HP = [1, 0.75, 0.4, 0.05].map((ratio) => Math.round(KING.sharedMaxHp * ratio));

export default function UnexploredFinalBossPreview() {
  return (
    <div className="mx-auto max-w-[960px] space-y-4 p-4">
      {CARDS.map((item) => (
        <Card key={item.title} padding="md" className="space-y-2">
          <div className="text-sm font-semibold">{item.title}</div>
          <UnexploredFinalBossCard {...item.props} />
        </Card>
      ))}
      <Card padding="md" className="space-y-2">
        <div className="text-sm font-semibold">토벌 보상표</div>
        <CoopRewardTable kind={KING} hideCaptions />
      </Card>
      <Card padding="md" className="space-y-3">
        <div className="text-sm font-semibold">목록과 상세의 초상</div>
        <img
          src={coopBossPortrait(KING)}
          alt={KING.name}
          className="h-24 w-24 shrink-0 rounded-md border border-zinc-200 object-cover dark:border-zinc-700"
        />
        <div className="text-sm font-semibold">전투 중 구간 표시와 그림</div>
        {SEGMENT_HP.map((hp) => (
          <div key={hp} className="flex items-center gap-3">
            <img
              src={finalBossSegmentMonster(finalBossSegmentIndex(hp, KING.sharedMaxHp)).image}
              alt={KING.name}
              className="h-14 w-14 shrink-0 rounded-md border border-zinc-200 object-cover dark:border-zinc-700"
            />
            <div className="min-w-0 text-sm">
              <div className="font-semibold">{KING.name}</div>
              <div className="text-xs text-zinc-600 dark:text-zinc-300">{finalBossSegmentLabel(hp, KING.sharedMaxHp)}</div>
              <div className="font-mono text-xs text-zinc-500 dark:text-zinc-400">
                {hp.toLocaleString()} / {KING.sharedMaxHp.toLocaleString()}
              </div>
            </div>
          </div>
        ))}
      </Card>
      <Card padding="md" className="space-y-2">
        <div className="text-sm font-semibold">수령 결과</div>
        {[
          { riskTier: 3, spFruit: 1 as const, fruitPity: 0 },
          { riskTier: 0, spFruit: 0 as const, fruitPity: 7 },
        ].map((reward) => (
          <ul key={reward.fruitPity} className="space-y-0.5 text-xs text-emerald-700 dark:text-emerald-400">
            <CoopPersonalRewardLines
              reward={{
                rewardMode: "unexplored_personal",
                final: true,
                spFruitMaterialId: "sp_fruit_7",
                spFruitName: "SP 열매 VII",
                titleId: KING.titleId,
                ...reward,
              }}
            />
          </ul>
        ))}
      </Card>
    </div>
  );
}
