"use client";

import { useRouter } from "next/navigation";
import { CaretRight, Ticket } from "@phosphor-icons/react";
import {
  SEASON_PASS_MAX_LEVEL,
  type SeasonPassView,
} from "@/adventure/data/v2/seasonPass";
import { EntryList, EntryRow } from "@/components/ui/EntryList";
import { SURFACE_ACCENT } from "@/components/ui/surfaces";

/** 지금 받을 수 있는 단계 보상 수. 받을 기한이 남은 지난 시즌 것도 센다. */
export function seasonPassEntryClaimable(view: SeasonPassView | null | undefined): number {
  if (!view) return 0;
  const past = view.past.reduce((total, entry) => total + entry.claimable, 0);
  return past + (view.season && view.current ? view.current.claimable : 0);
}

/** 홈과 퀘스트 화면의 시즌 패스 줄에 적는 상태 글. 보여 줄 것이 없으면 null. */
export function seasonPassEntryText(view: SeasonPassView | null | undefined): string | null {
  if (!view) return null;
  const claimable = seasonPassEntryClaimable(view);
  const current = view.current;
  if (!view.season || !current) {
    if (claimable > 0) return `지난 시즌 보상 ${claimable.toLocaleString("ko-KR")}개 남음`;
    if (view.nextStartsAt === null) return null;
    const start = new Date(view.nextStartsAt + 9 * 60 * 60 * 1000);
    return `${start.getUTCMonth() + 1}월 ${start.getUTCDate()}일 시작`;
  }
  if (claimable > 0) {
    return `${current.level}단계 · 받을 보상 ${claimable.toLocaleString("ko-KR")}개`;
  }
  return current.level >= SEASON_PASS_MAX_LEVEL
    ? `${current.level}단계 · 마지막 단계`
    : `${current.level}단계 · 다음까지 경험치 ${current.xpPerLevel - current.xpIntoLevel}`;
}

/**
 * 홈과 퀘스트 화면에서 시즌 패스로 가는 줄. 받을 보상이 있으면 수령 가능한 퀘스트 카드와 같은
 * 강조 표면으로 그리고, 받고 나면 보통 줄로 돌아간다.
 */
export function SeasonPassEntry({ view }: { view: SeasonPassView }) {
  const router = useRouter();
  const text = seasonPassEntryText(view);
  if (!text) return null;
  const open = () => router.push("/quests/season-pass");
  if (seasonPassEntryClaimable(view) > 0) {
    return (
      <button
        type="button"
        onClick={open}
        data-claimable="true"
        className={`${SURFACE_ACCENT} ui-quest-card is-claimable flex min-h-16 w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-amber-100 dark:hover:bg-zinc-700`}
      >
        <span
          aria-hidden
          className="flex size-12 shrink-0 items-center justify-center rounded-lg bg-white text-amber-600 ring-1 ring-amber-300 dark:bg-zinc-900 dark:text-amber-400 dark:ring-amber-800"
        >
          <Ticket size={24} weight="fill" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-base font-medium text-zinc-900 dark:text-zinc-100">
            시즌 패스
          </span>
          <span className="block truncate text-sm font-semibold tabular-nums text-amber-800 dark:text-amber-200">
            {text}
          </span>
        </span>
        <CaretRight
          size={16}
          weight="bold"
          aria-hidden
          className="shrink-0 text-amber-700 dark:text-amber-300"
        />
      </button>
    );
  }
  return (
    <EntryList>
      <EntryRow
        icon={<Ticket size={24} weight="duotone" className="text-amber-600" />}
        title="시즌 패스"
        description={text}
        onClick={open}
      />
    </EntryList>
  );
}
