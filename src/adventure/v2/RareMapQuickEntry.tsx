"use client";

import { useEffect, useRef, useState } from "react";
import { GameIcon } from "@/adventure/v2/GameIcon";
import {
  formatRareMapRemaining,
  formatRareMapRemainingShort,
  rareMapRemainingMs,
} from "@/adventure/v2/rareMapCountdown";
import { huntStageName } from "@/adventure/data/v2/dungeon";
import {
  RARE_MAP_KINDS,
  type RareMapInstance,
} from "@/adventure/data/v2/rareMaps";
import type { RareMapEntryMode } from "@/adventure/v2/rareMapEntryMode";

export function sortHuntRareMaps(
  maps: readonly RareMapInstance[],
): RareMapInstance[] {
  return maps
    .filter((map) => RARE_MAP_KINDS[map.kind]?.category === "hunt")
    .slice()
    .sort((a, b) => a.foundAt - b.foundAt || a.iid.localeCompare(b.iid));
}

export function heldRareMapsAfterExpedition(
  maps: readonly RareMapInstance[],
  activeIid: string,
  won: boolean,
): RareMapInstance[] {
  return won ? maps.filter((map) => map.iid !== activeIid) : [...maps];
}

/** 1초마다 갱신되는 이 기기의 현재 시각. */
function useClientNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1_000);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}

/**
 * 사냥 버튼 옆에 놓는 희귀 탐사 단추. 가장 먼저 만료되는 지도의 남은 시간과 지도 수만 보여 준다.
 * 바로 입장(`direct`)이면 누르는 즉시 그 지도로 들어가고, 목록에서 고르기(`list`)이면 버튼 줄 위로
 * 지도 목록(`RareMapEntryList`)이 펼쳐진다. 사냥형 지도가 없으면 그리지 않는다.
 * 만료된 지도는 여기서 알아채 `onExpire`로 알린다.
 */
export function RareMapEntryButton({
  maps,
  clockOffsetMs,
  mode,
  onEnter,
  open,
  onToggle,
  onExpire,
}: {
  maps: readonly RareMapInstance[];
  /** 서버 시각 − 이 기기 시각. 아직 모르면 null(남은 시간을 그리지 않는다). */
  clockOffsetMs: number | null;
  mode: RareMapEntryMode;
  /** 바로 입장일 때 가장 먼저 만료되는 지도로 부른다. */
  onEnter: (map: RareMapInstance) => void;
  /** 목록에서 고르기일 때만 쓴다. */
  open: boolean;
  onToggle: () => void;
  onExpire?: (map: RareMapInstance) => void;
}) {
  const huntMaps = sortHuntRareMaps(maps);
  const now = useClientNow();
  const notified = useRef(new Set<string>());

  useEffect(() => {
    if (clockOffsetMs == null) return;
    for (const map of huntMaps) {
      if (notified.current.has(map.iid)) continue;
      if (rareMapRemainingMs(map.foundAt, clockOffsetMs, now) > 0) continue;
      notified.current.add(map.iid);
      onExpire?.(map);
    }
  });

  const primary = huntMaps[0];
  if (!primary) return null;
  const remaining =
    clockOffsetMs == null
      ? null
      : formatRareMapRemainingShort(
          rareMapRemainingMs(primary.foundAt, clockOffsetMs, now),
        );
  const direct = mode === "direct";
  const label =
    (direct
      ? `희귀 탐사 입장: ${RARE_MAP_KINDS[primary.kind].name}, 지도 ${huntMaps.length}개`
      : `희귀 탐사 지도 ${huntMaps.length}개`) +
    (remaining ? `, 남은 시간 ${remaining}` : "");
  return (
    <button
      type="button"
      onClick={direct ? () => onEnter(primary) : onToggle}
      aria-label={label}
      aria-expanded={direct ? undefined : open}
      data-rare-map-entry
      className="ui-game-button relative flex size-[3.25rem] shrink-0 flex-col items-center justify-center gap-0.5 rounded-lg border border-amber-500 bg-amber-500 text-white hover:bg-amber-600 dark:border-amber-500 dark:bg-amber-600 dark:hover:bg-amber-500"
    >
      <GameIcon name="Sparkle" size={18} className="shrink-0" />
      {remaining && (
        <span className="text-xs font-bold leading-none tabular-nums">
          {remaining}
        </span>
      )}
      {huntMaps.length > 1 && (
        <span
          aria-hidden
          className="absolute -right-1.5 -top-1.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full border-2 border-white bg-zinc-900 px-0.5 text-[10px] font-extrabold leading-none text-white dark:border-zinc-900 dark:bg-zinc-100 dark:text-zinc-900"
        >
          {huntMaps.length}
        </span>
      )}
    </button>
  );
}

/** 희귀 탐사 단추를 눌렀을 때 버튼 줄 위로 펼치는 지도 목록. 줄을 누르면 그 지도로 입장한다. */
export function RareMapEntryList({
  maps,
  clockOffsetMs,
  onEnter,
}: {
  maps: readonly RareMapInstance[];
  clockOffsetMs: number | null;
  onEnter: (map: RareMapInstance) => void;
}) {
  const huntMaps = sortHuntRareMaps(maps);
  const now = useClientNow();
  if (huntMaps.length === 0) return null;
  return (
    <section
      aria-label="희귀 탐사 지도"
      data-rare-map-list
      className="mb-3 grid gap-1.5"
    >
      <h3 className="text-[13px] font-extrabold text-zinc-900 dark:text-zinc-100">
        희귀 탐사 · 지도 {huntMaps.length}개
      </h3>
      {huntMaps.map((map) => {
        const name = RARE_MAP_KINDS[map.kind].name;
        return (
          <button
            key={map.iid}
            type="button"
            onClick={() => onEnter(map)}
            aria-label={`${name} 입장`}
            className="ui-game-button flex w-full items-center gap-2 rounded-[10px] border border-amber-200 bg-white px-2.5 py-[7px] text-left hover:bg-amber-50 dark:border-amber-800 dark:bg-zinc-900 dark:hover:bg-zinc-800"
          >
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13px] font-bold text-zinc-900 dark:text-zinc-100">
                {name}
              </span>
              <span className="block truncate text-[11px] text-zinc-500 dark:text-zinc-400">
                {huntStageName(map.depth)} · 보상 {map.runsLeft}회분
                {clockOffsetMs != null && (
                  <span className="tabular-nums">
                    {" "}
                    · 남은 시간{" "}
                    {formatRareMapRemaining(
                      rareMapRemainingMs(map.foundAt, clockOffsetMs, now),
                    )}
                  </span>
                )}
              </span>
            </span>
            <span
              aria-hidden
              className="shrink-0 rounded-lg bg-amber-500 px-2.5 py-1.5 text-xs font-bold text-white shadow-[0_2px_0_#b45309] dark:bg-amber-600"
            >
              입장
            </span>
          </button>
        );
      })}
    </section>
  );
}

const ENTRY_MODE_OPTIONS: readonly { mode: RareMapEntryMode; label: string }[] = [
  { mode: "direct", label: "바로 입장" },
  { mode: "list", label: "목록에서 고르기" },
];

/** 전투 설정 칸 — 희귀 탐사 단추를 눌렀을 때 바로 들어갈지, 목록에서 고를지 정한다. */
export function RareMapEntryModeSetting({
  mode,
  onChange,
}: {
  mode: RareMapEntryMode;
  onChange: (mode: RareMapEntryMode) => void;
}) {
  return (
    <div className="space-y-2" data-rare-map-entry-mode>
      <p className="text-xs text-zinc-500 dark:text-zinc-400">
        희귀 탐사 단추: 바로 입장은 가장 먼저 끝나는 지도로 들어갑니다.
      </p>
      <div className="flex gap-2">
        {ENTRY_MODE_OPTIONS.map((option) => {
          const selected = mode === option.mode;
          return (
            <button
              key={option.mode}
              type="button"
              onClick={() => onChange(option.mode)}
              aria-pressed={selected}
              className={`ui-game-button flex-1 rounded-md border px-3 py-2 text-sm transition-colors ${
                selected
                  ? "border-emerald-500 bg-emerald-100 font-medium text-emerald-900 dark:border-emerald-500 dark:bg-emerald-900 dark:text-emerald-100"
                  : "border-zinc-200 bg-zinc-50 text-zinc-600 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800"
              }`}
            >
              {option.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
