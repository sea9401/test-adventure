"use client";

import { GameIcon } from "@/adventure/v2/GameIcon";
import { RewardNotice } from "@/adventure/v2/RewardNotice";
import { SECRET_MASTERY_SCORE } from "@/adventure/data/v2/skillSecretMastery";
import { skillSecretDisplayName, type SkillSecretGrade } from "@/adventure/data/v2/skillSecrets";

export type SkillSecretHuntDrop = { kindId: string; grade: SkillSecretGrade; value: number; pointsGained?: number };

/**
 * 사냥 결과의 룬 줄. 극의는 유니크 획득과 같은 카드, 나머지는 보상 알림 한 줄에 모은다.
 * 자세한 수치는 룬 화면에서 본다(결과 줄은 무엇을 얻었는지만).
 */
export function SkillSecretHuntRewards({ drops }: { drops: readonly SkillSecretHuntDrop[] }) {
  if (drops.length === 0) return null;
  const mastery = drops.reduce((sum, drop) => sum + SECRET_MASTERY_SCORE[drop.grade], 0);
  const pointsGained = drops.reduce((sum, drop) => sum + (drop.pointsGained ?? 0), 0);
  const apex = drops.filter((drop) => drop.grade === "apex");
  const others = drops.filter((drop) => drop.grade !== "apex");
  return (
    <>
      {apex.map((drop, index) => (
        <div
          key={`apex-${drop.kindId}-${index}`}
          className="ui-reward-flash mb-2 flex items-center justify-center gap-1.5 rounded-md border border-violet-400 bg-violet-50 px-2 py-1.5 text-center text-xs font-semibold text-violet-800 dark:border-violet-600 dark:bg-violet-950 dark:text-violet-200"
        >
          <GameIcon name="Sparkle" size={15} className="shrink-0" />
          <span>극의 「{skillSecretDisplayName(drop.kindId)}」 획득!</span>
        </div>
      ))}
      {others.length > 0 && (
        <RewardNotice className="mb-2">
          룬 획득 · {others.map((drop) => skillSecretDisplayName(drop.kindId, drop.grade)).join(", ")} · 탐색 숙련 +{mastery}
        </RewardNotice>
      )}
      {others.length === 0 && <RewardNotice className="mb-2">탐색 숙련 +{mastery}</RewardNotice>}
      {pointsGained > 0 && (
        <RewardNotice className="mb-2">
          탐색 포인트 +{pointsGained} · 탐사망의 룬 가지에서 쓸 수 있습니다.
        </RewardNotice>
      )}
    </>
  );
}
