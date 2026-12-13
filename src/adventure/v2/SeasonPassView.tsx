"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Ticket } from "@phosphor-icons/react";
import {
  adventureRewardLabel,
  type AdventureReward,
} from "@/adventure/data/v2/adventureRewards";
import { SEASON_PASS_PREMIUM_PRICE } from "@/adventure/data/v2/museunCashItems";
import {
  SEASON_PASS_CLAIM_GRACE_MS,
  SEASON_PASS_MAIN_LEVELS,
  SEASON_PASS_MAX_LEVEL,
  SEASON_PASS_QUEST_XP,
  SEASON_PASS_FIRST_SEASON_WEEKS,
  SEASON_PASS_WEEKS,
  seasonPassRewards,
  type SeasonPassClaimResponse,
  type SeasonPassResponse,
  type SeasonPassTrack,
  type SeasonPassView as SeasonPassViewData,
} from "@/adventure/data/v2/seasonPass";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { LoadErrorBanner } from "@/components/ui/LoadErrorBanner";
import { PageShell } from "@/components/ui/PageShell";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { StatusBanner } from "@/components/ui/StatusBanner";
import { SubViewHeader } from "@/components/ui/SubViewHeader";
import { useOptionalRefreshGameState } from "./GameStateRefreshContext";
import { useSystemToast } from "./RewardToastProvider";

// 시즌 패스 — 일일·주간 퀘스트로 단계를 올리고 단계 보상을 받는다.
//   서버: /api/v2/season-pass (조회), /api/v2/season-pass/claim (모두 받기)

const DAY_MS = 24 * 60 * 60 * 1000;
const count = (n: number) => n.toLocaleString("ko-KR");

/** 단계 목록을 나눠 보는 구간. 본 구간 둘과 주화만 주는 꼬리 구간. */
const SECTION_SIZE = 25;
const SECTIONS = Array.from(
  { length: Math.ceil(SEASON_PASS_MAX_LEVEL / SECTION_SIZE) },
  (_, index) => {
    const from = index * SECTION_SIZE + 1;
    const to = Math.min(SEASON_PASS_MAX_LEVEL, from + SECTION_SIZE - 1);
    return { key: String(index), label: `${from}~${to}`, from, to };
  },
);

function sectionKeyOf(level: number): string {
  const index = Math.floor((Math.max(1, level) - 1) / SECTION_SIZE);
  return String(Math.min(SECTIONS.length - 1, index));
}

function kstDateLabel(ms: number): string {
  const date = new Date(ms + 9 * 60 * 60 * 1000);
  return `${date.getUTCFullYear()}년 ${date.getUTCMonth() + 1}월 ${date.getUTCDate()}일`;
}

function daysLeft(until: number, now: number): number {
  return Math.max(0, Math.ceil((until - now) / DAY_MS));
}

function rewardLines(track: SeasonPassTrack, level: number): string[] {
  const reward = seasonPassRewards(track, level);
  return [
    ...(reward.coins > 0 ? [`주화 ${count(reward.coins)}`] : []),
    ...reward.items.map(adventureRewardLabel),
  ];
}

/** 표 칸에 적는 아이템 이름. 패스 보상은 모두 귀속이라 표에서는 "귀속"을 되풀이하지 않는다. */
function itemLabel(reward: AdventureReward): string {
  return reward.kind === "bound_stamina_potion"
    ? `스태미나 회복약 ${count(reward.count)}개`
    : adventureRewardLabel(reward);
}

/** 받음 / 지금 받을 수 있음 / 프리미엄이 없어 잠김 / 아직 오르지 않은 단계. */
type CellState = "claimed" | "claimable" | "locked" | "upcoming";

const CELL_TONE: Record<CellState, string> = {
  claimed: "text-zinc-400 dark:text-zinc-500",
  claimable: "font-semibold text-amber-700 dark:text-amber-300",
  locked: "text-zinc-400 dark:text-zinc-500",
  upcoming: "text-zinc-600 dark:text-zinc-300",
};

type Loaded = { view: SeasonPassViewData; now: number };

export function SeasonPassView({
  previewNow,
}: {
  /** 미리보기에서 남은 날을 예시 시각으로 계산할 때만 준다. */
  previewNow?: number;
} = {}) {
  const router = useRouter();
  const { notifySystem } = useSystemToast();
  const refreshGameState = useOptionalRefreshGameState();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [section, setSection] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    void fetch("/api/v2/season-pass", { cache: "no-store" })
      .then(async (res) => {
        const body = (await res.json().catch(() => null)) as SeasonPassResponse | null;
        if (!res.ok || !body?.ok) throw new Error("load_failed");
        setLoaded({ view: body, now: previewNow ?? Date.now() });
        setLoadFailed(false);
      })
      .catch(() => setLoadFailed(true));
  }, [previewNow]);
  useEffect(() => {
    load();
  }, [load]);

  const claimAll = useCallback(async () => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await fetch("/api/v2/season-pass/claim", { method: "POST" });
      const body = (await res.json().catch(() => null)) as SeasonPassClaimResponse | null;
      if (body && "current" in body) {
        setLoaded({ view: body, now: previewNow ?? Date.now() });
      }
      if (!res.ok || !body?.ok) {
        notifySystem(
          body && !body.ok && body.error === "nothing_to_claim"
            ? "✗ 받을 보상이 없습니다"
            : "✗ 보상을 받지 못했습니다. 잠시 뒤에 다시 시도해 주세요",
        );
        return;
      }
      const got = [
        ...(body.granted.coins > 0 ? [`주화 ${count(body.granted.coins)}`] : []),
        ...body.granted.items.map(adventureRewardLabel),
      ];
      notifySystem(`✓ ${got.join(", ")} 받음`);
      void refreshGameState?.();
    } catch {
      notifySystem("✗ 보상을 받지 못했습니다. 잠시 뒤에 다시 시도해 주세요");
    } finally {
      setBusy(false);
    }
  }, [busy, notifySystem, previewNow, refreshGameState]);

  const header = (
    <SubViewHeader
      title="시즌 패스"
      onBack={() => router.push("/quests")}
      help={
        <ul className="list-disc space-y-1 pl-5">
          <li>
            첫 시즌은 {SEASON_PASS_FIRST_SEASON_WEEKS}주, 그 뒤 시즌은 {SEASON_PASS_WEEKS}주입니다. 일일 퀘스트 하나를 채우면 경험치{" "}
            {SEASON_PASS_QUEST_XP.daily}, 주간 퀘스트 하나를 채우면{" "}
            {SEASON_PASS_QUEST_XP.weekly}을 얻고, 경험치 100마다 한 단계 오릅니다.
          </li>
          <li>
            1~{SEASON_PASS_MAIN_LEVELS}단계는 주화와 아이템을,{" "}
            {SEASON_PASS_MAIN_LEVELS + 1}~{SEASON_PASS_MAX_LEVEL}단계는 주화를 줍니다.
          </li>
          <li>
            단계 보상 표에서 ✓ 표시는 받은 보상이고, 굵은 주황색은 지금 받을 수 있는
            보상입니다. 보상은 모두 받기로 한 번에 받습니다.
          </li>
          <li>
            프리미엄 줄은 프리미엄 패스가 있어야 받습니다. 프리미엄 패스는 무슨 코인
            상점에서 시즌마다 한 번 살 수 있고, 시즌 중간에 사도 지나온 단계의 프리미엄
            보상을 모두 받습니다.
          </li>
          <li>
            패스 보상은 계정에 귀속됩니다. 받은 주화는 시즌이 끝나도 남고, 주화 상점에서
            씁니다.
          </li>
          <li>
            시즌이 끝나면 단계는 처음으로 돌아갑니다. 받지 않은 보상은 시즌이 끝난 뒤{" "}
            {SEASON_PASS_CLAIM_GRACE_MS / DAY_MS}일 안에 받아야 합니다.
          </li>
        </ul>
      }
    />
  );

  if (!loaded) {
    return (
      <PageShell spacing="normal">
        {header}
        {loadFailed ? (
          <LoadErrorBanner onRetry={load} message="시즌 패스를 불러오지 못했습니다." />
        ) : (
          <Card padding="md">
            <p role="status" className="py-8 text-center text-sm text-zinc-500 dark:text-zinc-400">
              시즌 패스를 여는 중...
            </p>
          </Card>
        )}
      </PageShell>
    );
  }

  const { view, now } = loaded;
  const { season, current } = view;
  const pastClaimable = view.past.reduce((total, entry) => total + entry.claimable, 0);
  const pastBanners = view.past.map((entry) => (
    <StatusBanner key={entry.seasonId} tone="warning">
      시즌 {entry.number} 보상 {count(entry.claimable)}개가 남아 있습니다.{" "}
      {daysLeft(entry.claimUntil, now)}일 안에 받아 주세요.
    </StatusBanner>
  ));

  if (!season || !current) {
    return (
      <PageShell spacing="normal">
        {header}
        {pastBanners}
        {pastClaimable > 0 ? (
          <Button variant="primary" size="md" fullWidth disabled={busy} onClick={() => void claimAll()}>
            {`모두 받기 ${count(pastClaimable)}`}
          </Button>
        ) : null}
        <EmptyState
          icon={<Ticket size={40} weight="duotone" />}
          title={
            view.nextStartsAt !== null
              ? `첫 시즌은 ${kstDateLabel(view.nextStartsAt)}에 시작합니다`
              : "시즌을 준비하는 중입니다"
          }
          message="시즌이 시작되면 일일·주간 퀘스트를 채울 때마다 패스 경험치가 쌓입니다."
          action={{ label: "퀘스트 보기", href: "/quests" }}
        />
      </PageShell>
    );
  }

  const claimable = current.claimable + pastClaimable;
  const atMax = current.level >= SEASON_PASS_MAX_LEVEL;
  const activeSection =
    SECTIONS.find((entry) => entry.key === (section ?? sectionKeyOf(current.level))) ??
    SECTIONS[0];

  const cellState = (track: "basic" | "premium", level: number): CellState => {
    if (level <= current.claimed[track]) return "claimed";
    if (level > current.level) return "upcoming";
    return track === "premium" && !current.premium ? "locked" : "claimable";
  };
  const cell = (track: "basic" | "premium", level: number) => {
    const state = cellState(track, level);
    return (
      <td data-state={state} className={`px-2 py-2 align-top ${CELL_TONE[state]}`}>
        {seasonPassRewards(track, level).items.map((reward, index) => (
          <span key={`${reward.kind}:${index}`} className="block">
            {index === 0 && state === "claimed" ? "✓ " : ""}
            {itemLabel(reward)}
          </span>
        ))}
      </td>
    );
  };

  const levels: number[] = [];
  for (let level = activeSection.from; level <= activeSection.to; level += 1) {
    levels.push(level);
  }
  /** 주화만 주는 구간인가. 단계마다 같은 주화라 단계를 늘어놓지 않고 줄마다 요약한다. */
  const coinsOnly = activeSection.from > SEASON_PASS_MAIN_LEVELS;
  const coinsPerLevel = (track: "basic" | "premium") =>
    `단계마다 주화 ${count(seasonPassRewards(track, activeSection.from).coins)}`;
  const tailRow = (track: "basic" | "premium", label: string) => {
    const size = activeSection.to - activeSection.from + 1;
    const reached = Math.max(0, Math.min(current.level, activeSection.to) - activeSection.from + 1);
    const claimed = Math.max(0, Math.min(current.claimed[track], activeSection.to) - activeSection.from + 1);
    const open = track === "premium" && !current.premium ? 0 : reached - claimed;
    return (
      <li className="flex items-baseline justify-between gap-3 py-2.5">
        <div className="min-w-0">
          <p className="text-sm font-semibold">{label}</p>
          <p className="text-xs text-zinc-600 dark:text-zinc-300">{coinsPerLevel(track)}</p>
        </div>
        <div className="shrink-0 text-right text-xs tabular-nums">
          <p className="text-zinc-500 dark:text-zinc-400">
            {count(claimed)} / {size}단계 받음
          </p>
          {open > 0 ? (
            <p className="font-semibold text-amber-700 dark:text-amber-300">
              {count(open)}단계 받을 수 있음
            </p>
          ) : null}
        </div>
      </li>
    );
  };

  return (
    <PageShell spacing="normal">
      {header}

      <Card padding="md" className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs tabular-nums text-zinc-500 dark:text-zinc-400">
              시즌 {season.number} · 종료까지 {daysLeft(season.endsAt, now)}일
            </p>
            <p className="text-xl font-bold tabular-nums">{current.level}단계</p>
          </div>
          <Button
            variant="primary"
            size="sm"
            className="shrink-0"
            disabled={busy || claimable <= 0}
            onClick={() => void claimAll()}
          >
            {claimable > 0 ? `모두 받기 ${count(claimable)}` : "모두 받기"}
          </Button>
        </div>
        <div>
          <div
            role="progressbar"
            aria-label="다음 단계까지 경험치"
            aria-valuemin={0}
            aria-valuemax={current.xpPerLevel}
            aria-valuenow={atMax ? current.xpPerLevel : current.xpIntoLevel}
            className="ui-game-meter h-2 overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800"
          >
            <div
              className="ui-game-meter-fill h-full bg-primary transition-all"
              style={{
                width: `${atMax ? 100 : (current.xpIntoLevel / current.xpPerLevel) * 100}%`,
              }}
            />
          </div>
          <p className="mt-1.5 text-xs tabular-nums text-zinc-500 dark:text-zinc-400">
            {atMax
              ? "마지막 단계에 올랐습니다"
              : `경험치 ${count(current.xpIntoLevel)} / ${count(current.xpPerLevel)}`}
          </p>
        </div>
        {pastBanners}
        {current.premium ? (
          <p className="border-t border-zinc-200 pt-3 text-sm font-semibold text-amber-700 dark:border-zinc-700 dark:text-amber-300">
            프리미엄 패스 이용 중
          </p>
        ) : (
          <Button
            variant="secondary"
            size="sm"
            fullWidth
            onClick={() => router.push("/settings/coin-shop")}
          >
            {`프리미엄 패스 ${count(SEASON_PASS_PREMIUM_PRICE)}코인`}
          </Button>
        )}
      </Card>

      {current.newbie ? (
        <Card as="section" padding="md" className="space-y-1.5">
          <SectionHeading
            title="신규 모험가 보상"
            right={
              <span className="text-xs tabular-nums text-zinc-500 dark:text-zinc-400">
                {count(current.claimed.newbie)} / {SEASON_PASS_MAIN_LEVELS}단계 받음
              </span>
            }
          />
          <p className="text-xs text-zinc-600 dark:text-zinc-300">
            1~{SEASON_PASS_MAIN_LEVELS}단계에서 단계마다{" "}
            {rewardLines("newbie", 1).join(", ")}를 더 받습니다. 5단계마다{" "}
            {rewardLines("newbie", 5).slice(1).join(", ")}를 함께 받습니다.
          </p>
        </Card>
      ) : null}

      <Card padding="md" className="space-y-3">
        <SectionHeading title="단계 보상" />
        <SegmentedControl
          options={SECTIONS.map(({ key, label }) => ({ key, label }))}
          value={activeSection.key}
          onChange={setSection}
          ariaLabel="단계 구간"
        />
        {coinsOnly ? (
          <ul className="divide-y divide-zinc-200 dark:divide-zinc-700">
            {tailRow("basic", "기본")}
            {tailRow("premium", "프리미엄")}
          </ul>
        ) : (
          <table className="w-full table-fixed border-collapse text-xs tabular-nums">
            <thead>
              <tr className="border-b border-zinc-200 text-left align-bottom dark:border-zinc-700">
                <th scope="col" className="w-10 px-1 py-1.5 font-semibold text-zinc-500 dark:text-zinc-400">
                  단계
                </th>
                {(["basic", "premium"] as const).map((track) => (
                  <th key={track} scope="col" className="px-2 py-1.5">
                    <span className="block text-sm font-semibold">
                      {track === "basic" ? "기본" : "프리미엄"}
                    </span>
                    <span className="block font-normal text-zinc-500 dark:text-zinc-400">
                      {coinsPerLevel(track)}
                    </span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200 dark:divide-zinc-700">
              {levels.map((level) => (
                <tr key={level}>
                  <th
                    scope="row"
                    aria-label={`${level}단계`}
                    className={`px-1 py-2 text-left align-top font-bold ${
                      level <= current.level
                        ? "text-selected"
                        : "text-zinc-400 dark:text-zinc-500"
                    }`}
                  >
                    {level}
                  </th>
                  {cell("basic", level)}
                  {cell("premium", level)}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </PageShell>
  );
}
