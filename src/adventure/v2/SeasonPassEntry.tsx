"use client";

import { useRouter } from "next/navigation";
import { Ticket } from "@phosphor-icons/react";
import {
  SEASON_PASS_MAX_LEVEL,
  type SeasonPassView,
} from "@/adventure/data/v2/seasonPass";
import { EntryList, EntryRow } from "@/components/ui/EntryList";

/** 홈과 퀘스트 화면의 시즌 패스 줄에 적는 상태 글. 보여 줄 것이 없으면 null. */
export function seasonPassEntryText(view: SeasonPassView | null | undefined): string | null {
  if (!view) return null;
  const pastClaimable = view.past.reduce((total, entry) => total + entry.claimable, 0);
  const current = view.current;
  if (!view.season || !current) {
    if (pastClaimable > 0) return `지난 시즌 보상 ${pastClaimable.toLocaleString("ko-KR")}개 남음`;
    if (view.nextStartsAt === null) return null;
    const start = new Date(view.nextStartsAt + 9 * 60 * 60 * 1000);
    return `${start.getUTCMonth() + 1}월 ${start.getUTCDate()}일 시작`;
  }
  const claimable = current.claimable + pastClaimable;
  if (claimable > 0) {
    return `${current.level}단계 · 받을 보상 ${claimable.toLocaleString("ko-KR")}개`;
  }
  return current.level >= SEASON_PASS_MAX_LEVEL
    ? `${current.level}단계 · 마지막 단계`
    : `${current.level}단계 · 다음까지 경험치 ${current.xpPerLevel - current.xpIntoLevel}`;
}

/** 홈과 퀘스트 화면에서 시즌 패스로 가는 줄. */
export function SeasonPassEntry({ view }: { view: SeasonPassView }) {
  const router = useRouter();
  const text = seasonPassEntryText(view);
  if (!text) return null;
  return (
    <EntryList>
      <EntryRow
        icon={<Ticket size={24} weight="duotone" className="text-amber-600" />}
        title="시즌 패스"
        description={text}
        onClick={() => router.push("/quests/season-pass")}
      />
    </EntryList>
  );
}
