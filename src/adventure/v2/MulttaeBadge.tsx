"use client";

// 낚시 물때 배지 — 현재 물때 + 지금 입질하는 특별 손님 + 다음 물때 예보.
// 결정론(서버와 동일 계산)이라 클라가 직접 multtaeAt 으로 그린다(서버 호출 0). 1초 틱으로 창 전환 자동 반영.

import { useEffect, useState } from "react";
import { formatRemainingMinutesFloor } from "@/lib/timeFormat";
import { multtaeForecast } from "@/adventure/data/v2/multtae";
import { FISH } from "@/adventure/data/v2/fish";
import {
  multtaeGuestForSpot,
  type FishingSpot,
} from "@/adventure/data/v2/fishingSpots";
import { GameIcon } from "@/adventure/v2/GameIcon";
import { SURFACE_INSET } from "@/components/ui/surfaces";

const fmtRemain = (ms: number) => `${formatRemainingMinutesFloor(ms)} 뒤`;

export function MulttaeBadge({
  compact = false,
  spot,
}: {
  compact?: boolean;
  /** 낚시터 안에서는 그 낚시터에 나오는 손님만 적는다. 없으면 그 물때의 손님을 적는다. */
  spot?: FishingSpot;
}) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const [cur, next] = multtaeForecast(now, 2);
  const c = cur.condition;
  const guestId = spot ? multtaeGuestForSpot(spot, c.id) : c.specialFishId;
  const special = guestId ? FISH[guestId] : null;

  if (compact) {
    return (
      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-0.5 sm:flex sm:gap-1.5">
        <span className="inline-flex items-center gap-1 whitespace-nowrap font-medium">
          <GameIcon name={c.iconName} size={14} />
          {c.label}
        </span>
        <span className="col-span-2 row-start-2 whitespace-normal text-[11px] leading-tight text-sky-700 sm:col-auto sm:row-auto sm:min-w-0 sm:truncate dark:text-sky-300">
          {special ? `특별한 손님 · ${special.name}` : c.effect.label}
        </span>
        <span className="col-start-2 row-start-1 inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-[10px] text-zinc-500 sm:col-auto sm:row-auto dark:text-zinc-400">
          <GameIcon name={next.condition.iconName} size={12} />
          {fmtRemain(cur.endsAt - now)}
        </span>
      </div>
    );
  }

  return (
    <div
      role="group"
      aria-label="지금 물때"
      className={`${SURFACE_INSET} px-3 py-2 text-xs text-zinc-600 dark:text-zinc-300`}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
        <span className="inline-flex items-center gap-1 text-sm font-bold text-zinc-900 dark:text-zinc-100">
          <GameIcon name={c.iconName} size={16} />
          <span>{c.label}</span>
        </span>
        <span className="tabular-nums">
          {`${fmtRemain(cur.endsAt - now)} ${next.condition.label}`}
        </span>
      </div>
      <div
        className={`mt-1 ${special ? "font-semibold text-sky-700 dark:text-sky-300" : ""}`}
      >
        {special ? `물때 손님 · ${special.name}` : "물때 손님 없음"}
      </div>
      <div className="mt-0.5">효과 · {c.effect.label}</div>
    </div>
  );
}
