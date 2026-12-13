"use client";

import type { SecretBranchProgress } from "@/adventure/data/v2/skillSecretBranch";
import { SURFACE_INSET } from "@/components/ui/surfaces";

/** 지도 위의 탐색 숙련: 다음 탐색 포인트까지의 진행과 남은 포인트. */
export function SecretMasteryBar({ progress }: { progress: SecretBranchProgress }) {
  const complete = progress.needNext <= 0;
  return (
    <section aria-label="탐색 숙련" className={`${SURFACE_INSET} space-y-1.5 px-3 py-2 text-sm`}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
        <p className="font-semibold">탐색 숙련</p>
        <p className="tabular-nums text-zinc-600 dark:text-zinc-300">남은 탐색 포인트 {progress.pointsLeft} / {progress.points}</p>
      </div>
      {complete ? (
        <p className="text-zinc-600 dark:text-zinc-300">탐색 포인트를 모두 얻었습니다.</p>
      ) : (
        <div className="flex items-center gap-2">
          <div
            role="progressbar"
            aria-label="다음 탐색 포인트까지"
            aria-valuemin={0}
            aria-valuemax={progress.needNext}
            aria-valuenow={progress.intoNext}
            className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-700"
          >
            <div className="h-full bg-teal-600 dark:bg-teal-400" style={{ width: `${(progress.intoNext / progress.needNext) * 100}%` }} />
          </div>
          <p className="shrink-0 text-xs tabular-nums text-zinc-600 dark:text-zinc-300">다음 포인트까지 {progress.intoNext} / {progress.needNext}</p>
        </div>
      )}
    </section>
  );
}
