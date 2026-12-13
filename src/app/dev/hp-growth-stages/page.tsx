"use client";

import { Card } from "@/components/ui/Card";
import { HpGrowthStagesPanel } from "@/adventure/v2/HpGrowthStagesCard";
import { hpGrowthStageRows, type HpGrowthProgress, type HpGrowthStageId } from "@/adventure/data/v2/hpGrowthStages";

// 내 정보의 HP 성장 단계 QA. 서버 응답 대신 진행도를 직접 넣어 세 상태를 본다. 로그인/DB 불필요.
const CASES: { title: string; unlocked: HpGrowthStageId[]; progress: HpGrowthProgress }[] = [
  {
    title: "아직 연 단계 없음",
    unlocked: [],
    progress: { towerBestFloor: 12, sanctuaryClears: 0, stormClears: 3, personalBossDefeated: false, finalBossDefeated: false },
  },
  {
    title: "일부",
    unlocked: ["sanctuary", "personal_boss"],
    progress: { towerBestFloor: 64, sanctuaryClears: 82, stormClears: 12, personalBossDefeated: true, finalBossDefeated: false },
  },
  {
    title: "전부 · 큰 수치",
    unlocked: ["tower", "sanctuary", "storm", "personal_boss", "final_boss"],
    progress: { towerBestFloor: 100, sanctuaryClears: 1234, stormClears: 12345, personalBossDefeated: true, finalBossDefeated: true },
  },
];

export default function HpGrowthStagesPreview() {
  return (
    <div className="mx-auto max-w-[720px] space-y-4 p-4">
      {CASES.map((item) => (
        <Card key={item.title} padding="md">
          <div className="text-sm font-semibold">{item.title}</div>
          <HpGrowthStagesPanel
            count={item.unlocked.length}
            rows={hpGrowthStageRows({ unlocked: item.unlocked, unlockedAt: {}, notified: item.unlocked }, item.progress)}
          />
        </Card>
      ))}
    </div>
  );
}
