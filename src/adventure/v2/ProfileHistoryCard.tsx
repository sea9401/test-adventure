"use client";

import { useEffect, useState } from "react";
import {
  daysSinceStart,
  formatHistoryDate,
  type ArenaMedal,
  type ProfileHistory,
  type ProfileHistoryEntry,
} from "@/adventure/data/v2/profileHistory";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Inset } from "@/components/ui/Inset";

// 프로필 "모험 이력" 카드 — 기본 정보 아래. 내 프로필과 다른 모험가 프로필에 똑같이 들어간다.
// 설계: docs/superpowers/specs/2026-12-10-profile-adventure-history-design.md (시안 "가")

const COLLAPSED_COUNT = 5;

const MEDAL_COLOR: Record<ArenaMedal, string> = {
  gold: "#d4a017",
  silver: "#a1a1aa",
  bronze: "#b4683a",
};

function HistoryIcon({ entry }: { entry: ProfileHistoryEntry }) {
  const common = {
    viewBox: "0 0 20 20",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.6,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
    className: "mt-px size-[18px] text-zinc-500 dark:text-zinc-400",
  };
  switch (entry.kind) {
    case "job":
      return (
        <svg {...common}>
          <path d="M5 11l5-5 5 5M5 16l5-5 5 5" />
        </svg>
      );
    case "arena": {
      const color = MEDAL_COLOR[entry.medal ?? "bronze"];
      return (
        <svg {...common} data-medal={entry.medal ?? "bronze"}>
          <path d="M7 2l3 5 3-5" />
          <circle cx="10" cy="12.5" r="5" fill={color} stroke={color} />
        </svg>
      );
    }
    case "trophy":
      return (
        <svg {...common}>
          <path d="M6 3h8v4a4 4 0 0 1-8 0V3zM6 5H3.5a2.5 2.5 0 0 0 2.6 3M14 5h2.5a2.5 2.5 0 0 1-2.6 3M10 11v3M7 17h6M8 14h4v3H8z" />
        </svg>
      );
    case "limited":
      return (
        <svg {...common}>
          <path d="M4 3h12v9l-6 5-6-5V3z" />
          <path d="M7.5 7.5h5" />
        </svg>
      );
    case "record":
    default:
      return (
        <svg {...common}>
          <path d="M5 18V3M5 3h10l-2 3.5L15 10H5" />
        </svg>
      );
  }
}

export function ProfileHistoryView({
  history,
  now,
}: {
  history: ProfileHistory;
  now: Date;
}) {
  const [expanded, setExpanded] = useState(false);
  const { start, entries, undated } = history;
  const foldable = entries.length > COLLAPSED_COUNT;
  const shown = foldable && !expanded ? entries.slice(0, COLLAPSED_COUNT) : entries;
  // 날짜 없는 이력은 날짜순 목록의 맨 아래 — 목록이 다 보일 때만 붙인다.
  const showUndated = undated.length > 0 && (!foldable || expanded);
  const days = daysSinceStart(start.at, now).toLocaleString("ko-KR");

  return (
    <Card padding="md">
      <div className="flex items-baseline justify-between gap-2.5">
        <h2 className="text-sm font-semibold">모험 이력</h2>
        <span
          data-testid="profile-history-since"
          className="whitespace-nowrap text-xs text-zinc-600 dark:text-zinc-300"
        >
          <b className="font-semibold text-zinc-900 dark:text-zinc-100">
            {formatHistoryDate(start.at)}
          </b>
          {` ${start.beta ? "베타 참여" : "시작"} · ${days}일째`}
        </span>
      </div>

      {shown.length > 0 ? (
        <ol className="mt-2.5">
          {shown.map((entry) => (
            <li
              key={`${entry.at}:${entry.kind}:${entry.label}`}
              className="grid grid-cols-[20px_minmax(0,1fr)_auto] items-start gap-x-2.5 gap-y-0.5 border-t border-zinc-200 py-2 text-sm first:border-t-0 dark:border-zinc-700"
            >
              <HistoryIcon entry={entry} />
              <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                {entry.label}
              </span>
              <span className="whitespace-nowrap pt-0.5 text-xs tabular-nums text-zinc-500 dark:text-zinc-400">
                {formatHistoryDate(entry.at)}
              </span>
              {entry.sub ? (
                <span className="col-start-2 text-xs text-zinc-500 dark:text-zinc-400">
                  {entry.sub}
                </span>
              ) : null}
            </li>
          ))}
        </ol>
      ) : null}

      {showUndated ? (
        <Inset
          padding="none"
          data-testid="profile-history-undated"
          className="mt-2 px-3 py-2 text-xs text-zinc-600 dark:text-zinc-300"
        >
          <b className="font-semibold text-zinc-900 dark:text-zinc-100">날짜 기록 전</b>
          {` · ${undated.join(", ")}`}
        </Inset>
      ) : null}

      {foldable ? (
        <Button
          variant="secondary"
          fullWidth
          className="mt-2.5"
          aria-expanded={expanded}
          onClick={() => setExpanded((value) => !value)}
        >
          {expanded ? "접기" : `모두 보기 (${entries.length})`}
        </Button>
      ) : null}
    </Card>
  );
}

type HistoryResponse = ({ ok: true } & ProfileHistory) | { ok: false; error?: string };

export function ProfileHistoryCard({ name }: { name: string }) {
  const [history, setHistory] = useState<ProfileHistory | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch(
          `/api/v2/player/${encodeURIComponent(name)}/history`,
          { cache: "no-store" },
        );
        const json = (await res.json().catch(() => null)) as HistoryResponse | null;
        if (cancelled) return;
        if (!res.ok || !json?.ok) {
          setFailed(true);
          return;
        }
        setHistory({ start: json.start, entries: json.entries, undated: json.undated });
      } catch {
        if (!cancelled) setFailed(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [name]);

  if (history) return <ProfileHistoryView history={history} now={new Date()} />;
  return (
    <Card padding="md">
      {failed ? (
        <div className="text-sm text-rose-600 dark:text-rose-400">
          모험 이력을 불러오지 못했어요.
        </div>
      ) : (
        <div className="text-sm text-zinc-500 dark:text-zinc-400">불러오는 중…</div>
      )}
    </Card>
  );
}
