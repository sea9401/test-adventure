import { SlidersHorizontal } from "@phosphor-icons/react/dist/ssr";
import { SURFACE_CARD } from "@/components/ui/surfaces";
import { SubViewHeader } from "@/components/ui/SubViewHeader";

export function DungeonContextSummary({
  displayName,
  challenge,
  growthLabel,
  readiness,
  activePresetName = null,
  onBack,
}: {
  displayName: string;
  challenge: boolean;
  growthLabel: string | null;
  readiness: { label: string; tone: "positive" | "warning" | "neutral" };
  /** 지금 장착한 세팅과 같은 프리셋 이름. 다른 빌드로 잘못 들어오는 일을 줄이려고 보여 준다. */
  activePresetName?: string | null;
  onBack: () => void;
}) {
  return (
    // 제목은 다른 화면처럼 배경 위에 바로 두고, 성장·위험 안내는 작은 불투명 줄 하나로 줄인다.
    <section aria-label="사냥터 정보" className="space-y-1.5">
      <SubViewHeader
        title={
          <>
            {displayName}
            {challenge && (
              <span className="rounded bg-amber-100 px-1.5 py-0.5 text-xs font-semibold text-amber-800 dark:bg-amber-950 dark:text-amber-200">
                도전
              </span>
            )}
          </>
        }
        onBack={onBack}
      />
      <p className={`${SURFACE_CARD} mx-auto flex w-fit max-w-full flex-wrap items-center justify-center gap-x-2 gap-y-0.5 rounded-md px-3 py-1 text-xs text-zinc-500 shadow-none dark:text-zinc-400`}>
        {growthLabel && <span>{growthLabel}</span>}
        <span className={readiness.tone === "positive" ? "font-semibold text-emerald-700 dark:text-emerald-300" : readiness.tone === "warning" ? "font-semibold text-amber-700 dark:text-amber-300" : "font-semibold text-zinc-600 dark:text-zinc-300"}>
          {readiness.label}
        </span>
        {activePresetName ? (
          <span
            aria-label={`지금 쓰는 프리셋 ${activePresetName}`}
            className="inline-flex min-w-0 items-center gap-1"
          >
            <SlidersHorizontal size={13} className="shrink-0 text-violet-500" aria-hidden />
            <span className="max-w-40 truncate">프리셋 {activePresetName}</span>
          </span>
        ) : null}
      </p>
    </section>
  );
}
