"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useAdventureDashboard } from "./AdventureDashboardProvider";
import {
  ArrowRight,
  CheckCircle,
  Lock,
  Circle,
  Gift,
  Star,
  Trophy,
  X,
} from "@phosphor-icons/react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { HeaderPanel } from "@/components/ui/HeaderPanel";
import { PageShell } from "@/components/ui/PageShell";
import { Skeleton } from "@/components/ui/Skeleton";
import { SubViewHeader } from "@/components/ui/SubViewHeader";
import { SURFACE_INSET } from "@/components/ui/surfaces";
import { TabBar } from "@/components/ui/TabBar";
import { TwoPane } from "@/components/ui/TwoPane";
import { PlumpGameIcon } from "@/components/icons/PlumpGameIcon";
import { useRefreshGameState } from "./GameStateRefreshContext";
import type { SeasonPassView } from "@/adventure/data/v2/seasonPass";
import { SeasonPassEntry } from "./SeasonPassEntry";
import { useRewardToast } from "./RewardToastProvider";
import {
  addQuestReward,
  type QuestLine,
  type QuestView,
  type QuestReward,
  isTutorialLine,
  type AchievementSummary,
} from "@/adventure/data/v2/v2Quests";
import { TITLES } from "@/adventure/data/titles";
import { questRewardText } from "@/adventure/data/v2/questRewardText";
import type {
  RepeatBundleView as BaseRepeatBundleView,
  RepeatQuestView,
} from "@/adventure/data/v2/v2RepeatQuests";
import {
  V2_EQUIPMENT,
  type V2EquipmentId,
} from "@/adventure/data/v2/v2Equipment";
import {
  FARM_CROPS,
  type FarmCropId,
  type FarmSeedInventory,
} from "./farm";
import type { MonsterHuntCodexView } from "@/adventure/data/v2/monsterHuntCodex";
import type {
  GrowthLeapMilestoneId,
  GrowthLeapMissionView,
} from "@/adventure/data/v2/growthLeap";

// 퀘스트 — 일일/주간/업적 3탭.
//   업적(가이드 퀘스트): 튜토리얼 겸 성장 안내. 완료 자동 감지, 개별 보상 "받기".
//   일일/주간: 개별 보상 폐지 — 4개/3개 "완료"(진행도≥목표) 시 마일스톤 번들 보상(스태미나 포션) 수령.

type RepeatSection = {
  daily: RepeatQuestView[];
  weekly: RepeatQuestView[];
  dailyResetAt: number;
  weeklyResetAt: number;
  dailyBundle: RepeatBundleView;
  weeklyBundle: RepeatBundleView;
};

type SeedPouchReward = {
  name: string;
  seeds: FarmSeedInventory;
};

type RepeatBundleView = BaseRepeatBundleView & {
  seedPouch?: SeedPouchReward | null;
};

type QuestsResponse = {
  ok?: boolean;
  lines?: QuestLine[];
  quests?: QuestView[];
  repeat?: RepeatSection;
  achievementSummary?: AchievementSummary;
  monsterCodex?: MonsterHuntCodexView;
  trackedQuestId?: string | null;
  growthLeap?: GrowthLeapMissionView;
  seasonPass?: SeasonPassView | null;
};

type TopTab = "tutorial" | "daily" | "weekly" | "achievement";
type ClaimAllScope = Extract<TopTab, "tutorial" | "achievement">;
type GrowthLeapMilestoneView = Exclude<
  GrowthLeapMissionView,
  { status: "not_purchased" }
>["milestones"][number];

/** 아직 첫 전투를 치르지 않은 계정인가. 첫 전투 목표가 진행 중일 때만 그렇게 본다. */
export function isFirstBattlePending(
  quests: readonly Pick<QuestView, "id" | "status">[],
): boolean {
  return quests.some(
    (quest) => quest.id === "g_first_battle" && quest.status === "active",
  );
}

export function QuestTabContent({
  tab,
  children,
}: {
  tab: TopTab;
  children: ReactNode;
}) {
  return (
    <div data-quest-tab-content={tab} className="ui-tab-content-reveal">
      {children}
    </div>
  );
}

export function GuideEmptyState({
  tab,
  groupLabel,
}: {
  tab: "active" | "done";
  groupLabel: string;
}) {
  return (
    <Card padding="md">
      <p className="flex items-center gap-1.5 text-sm text-zinc-500 dark:text-zinc-400">
        {tab === "done" ? (
          `아직 완료한 ${groupLabel} 항목이 없어요.`
        ) : (
          <>
            <span>{`진행 중인 ${groupLabel} 항목이 없어요.`}</span>
            <PlumpGameIcon name="celebration" size={18} />
          </>
        )}
      </p>
    </Card>
  );
}

export function QuestTopTabs({
  active,
  dailyRewardReady,
  weeklyRewardReady,
  onChange,
}: {
  active: TopTab;
  dailyRewardReady: boolean;
  weeklyRewardReady: boolean;
  onChange: (tab: TopTab) => void;
}) {
  return (
    <TabBar
      tabs={[
        { key: "tutorial", label: "튜토리얼" },
        {
          key: "daily",
          label: "일일",
          badge: dailyRewardReady ? "받기" : undefined,
          badgeLabel: dailyRewardReady ? "일일 보상 수령 가능" : undefined,
        },
        {
          key: "weekly",
          label: "주간",
          badge: weeklyRewardReady ? "받기" : undefined,
          badgeLabel: weeklyRewardReady ? "주간 보상 수령 가능" : undefined,
        },
        { key: "achievement", label: "업적" },
      ]}
      active={active}
      onChange={onChange}
      ariaLabel="퀘스트 분류"
      size="md"
      badgeVariant="alert"
      scrollable
    />
  );
}

export type ClaimAllReward = {
  gold: number;
  equipment: V2EquipmentId[];
  staminaPotions: number;
  boundStaminaPotions?: number;
  masteryCertificates?: number;
  titleIds: string[];
};

// 리셋 카운트다운 — "11시간 후" / "32분 후" (마운트 시점 고정 — 분 단위 정밀도면 충분).
function resetLabel(at: number, nowMs: number): string {
  const ms = Math.max(0, at - nowMs);
  const h = Math.floor(ms / 3600_000);
  if (h >= 1) return `${h}시간 후 리셋`;
  return `${Math.max(1, Math.floor(ms / 60_000))}분 후 리셋`;
}

function seedPouchText(pouch: SeedPouchReward): string {
  const seeds = Object.entries(pouch.seeds)
    .filter(([, count]) => (count ?? 0) > 0)
    .map(
      ([id, count]) =>
        `${FARM_CROPS[id as FarmCropId].seedName} ${count}개`,
    )
    .join(", ");
  return seeds ? `${pouch.name}(${seeds})` : pouch.name;
}

function namedRewardText(
  ids: readonly string[],
  resolveName: (id: string) => string,
): string {
  const counts = new Map<string, number>();
  for (const id of ids) {
    const name = resolveName(id);
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return [...counts]
    .map(([name, count]) => (count > 1 ? `${name} ×${count}` : name))
    .join(", ");
}

export function claimAllRewardText(reward: ClaimAllReward): string {
  const parts: string[] = [];
  if (reward.gold > 0) {
    parts.push(`${reward.gold.toLocaleString()} 골드(은행 입금)`);
  }
  if (reward.equipment.length > 0) {
    parts.push(
      `장비: ${namedRewardText(
        reward.equipment,
        (id) => V2_EQUIPMENT[id as V2EquipmentId]?.name ?? id,
      )}`,
    );
  }
  if (reward.staminaPotions > 0) {
    parts.push(`스태미나 회복약 ${reward.staminaPotions}개`);
  }
  if ((reward.boundStaminaPotions ?? 0) > 0) {
    parts.push(`귀속 스태미나 회복약 ${reward.boundStaminaPotions}개`);
  }
  if ((reward.masteryCertificates ?? 0) > 0) {
    parts.push(
      `숙련 증서 ${(reward.masteryCertificates ?? 0).toLocaleString("ko-KR")}개`,
    );
  }
  if (reward.titleIds.length > 0) {
    parts.push(
      `칭호: ${namedRewardText(
        reward.titleIds,
        (id) => TITLES[id]?.name ?? id,
      )}`,
    );
  }
  return parts.join(" · ");
}

function growthLeapRewardText(
  milestone: GrowthLeapMilestoneView,
): string {
  return [
    `숙련 증서 ${milestone.masteryCertificates.toLocaleString()}개`,
    milestone.staminaPotions > 0
      ? `귀속 회복약 ${milestone.staminaPotions}개`
      : null,
    milestone.cosmeticExtensions > 0
      ? `꾸미기 30일 연장권 ${milestone.cosmeticExtensions}개`
      : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

function growthLeapTimeLabel(until: number, now: number): string {
  const remaining = Math.max(0, until - now);
  const days = Math.floor(remaining / 86_400_000);
  if (days > 0) return `${days}일 ${Math.floor((remaining % 86_400_000) / 3_600_000)}시간 남음`;
  const hours = Math.floor(remaining / 3_600_000);
  if (hours > 0) return `${hours}시간 남음`;
  return `${Math.max(1, Math.ceil(remaining / 60_000))}분 남음`;
}

export function GrowthLeapMissionPanel({
  mission,
  busyId,
  onClaim,
  now,
  coinShopAccessible = false,
}: {
  mission: GrowthLeapMissionView;
  busyId: GrowthLeapMilestoneId | null;
  onClaim: (milestoneId: GrowthLeapMilestoneId) => void;
  now: number;
  coinShopAccessible?: boolean;
}) {
  if (mission.status === "not_purchased") {
    // 상점을 쓸 수 없는 계정에는 살 수 없는 패키지를 안내하지 않는다.
    if (!coinShopAccessible) return null;
    return (
      <Card padding="md" className="space-y-2">
        <div className="flex items-center gap-2">
          <Gift size={20} weight="duotone" className="text-amber-500" />
          <h2 className="text-sm font-semibold">성장 도약 의뢰</h2>
        </div>
        <p className="text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
          성장 도약 패키지를 구매하면 30일 동안 스태미나 사용량에 따라 단계 보상을
          받을 수 있습니다.
        </p>
        {coinShopAccessible && (
          <Link
            href="/settings/coin-shop"
            className="inline-flex text-xs font-semibold text-amber-700 hover:underline dark:text-amber-300"
          >
            무슨 코인 상점에서 확인
          </Link>
        )}
      </Card>
    );
  }

  const pct = Math.min(
    100,
    (mission.staminaSpent / Math.max(1, mission.maxStamina)) * 100,
  );
  // 다 받은 의뢰에는 남은 기간이나 만료가 뜻이 없다(건의 #896).
  const allClaimed = mission.milestones.every((milestone) => milestone.claimed);
  const statusText = allClaimed
    ? "완료 · 보상을 모두 받았습니다"
    : mission.status === "active"
      ? `진행 중 · ${growthLeapTimeLabel(mission.progressUntil, now)}`
      : mission.status === "claim_only"
        ? `진행 종료 · 보상 수령만 가능 · ${growthLeapTimeLabel(mission.claimUntil, now)}`
        : "수령 기간 만료";

  return (
    <Card padding="md" className="space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold">성장 도약 의뢰</h2>
          <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
            {statusText}
          </p>
        </div>
        <strong className="shrink-0 text-sm tabular-nums text-amber-700 dark:text-amber-300">
          {mission.staminaSpent.toLocaleString()}/{mission.maxStamina.toLocaleString()}
        </strong>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
        <div
          className="h-full rounded-full bg-amber-500 transition-all"
          style={{ width: `${pct}%` }}
        />
      </div>
      <ul className="space-y-2">
        {mission.milestones.map((milestone) => {
          const claimable = mission.status !== "expired" && milestone.claimable;
          return (
            <li
              key={milestone.id}
              className={`${SURFACE_INSET} flex items-center gap-3 p-3`}
            >
              {milestone.claimed ? (
                <CheckCircle size={18} weight="fill" className="shrink-0 text-emerald-500" />
              ) : claimable ? (
                <Gift size={18} weight="fill" className="shrink-0 text-amber-500" />
              ) : (
                <Circle size={18} className="shrink-0 text-zinc-400" />
              )}
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-baseline justify-between gap-x-2">
                  <span className="text-sm font-semibold">{milestone.name}</span>
                  <span className="text-xs tabular-nums text-zinc-500 dark:text-zinc-400">
                    누적 {milestone.stamina.toLocaleString()}
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] text-amber-700 dark:text-amber-400">
                  {growthLeapRewardText(milestone)}
                </p>
              </div>
              {milestone.claimed ? (
                <span className="shrink-0 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                  수령 완료
                </span>
              ) : claimable ? (
                <Button
                  size="xs"
                  variant="warning"
                  disabled={busyId !== null}
                  loading={busyId === milestone.id}
                  loadingLabel={`${milestone.name} 보상 수령 중`}
                  onClick={() => onClaim(milestone.id)}
                >
                  받기
                </Button>
              ) : null}
            </li>
          );
        })}
      </ul>
      <p className="text-[11px] leading-relaxed text-zinc-500 dark:text-zinc-400">
        실제로 차감된 캐릭터 스태미나만 누적됩니다. 회복약 사용 자체는 진행도에
        포함되지 않습니다.
      </p>
    </Card>
  );
}

export function V2QuestView({ onBack }: { onBack: () => void }) {
  const { refresh: refreshDashboard } = useAdventureDashboard();
  const refreshGameState = useRefreshGameState();
  const { notifyReward, notifySystem } = useRewardToast();
  const [lines, setLines] = useState<QuestLine[]>([]);
  const [quests, setQuests] = useState<QuestView[]>([]);
  const [repeat, setRepeat] = useState<RepeatSection | null>(null);
  const [seasonPass, setSeasonPass] = useState<SeasonPassView | null>(null);
  const [achievement, setAchievement] = useState<AchievementSummary | null>(null);
  const [monsterCodex, setMonsterCodex] =
    useState<MonsterHuntCodexView | null>(null);
  const [growthLeap, setGrowthLeap] = useState<GrowthLeapMissionView>({
    status: "not_purchased",
  });
  const [growthLeapNow, setGrowthLeapNow] = useState(0);
  const [coinShopAccessible, setCoinShopAccessible] = useState(
    process.env.NEXT_PUBLIC_MUSEUN_COIN_SHOP_OPEN === "true",
  );
  const [monsterCodexOpen, setMonsterCodexOpen] = useState(false);
  const [trackedQuestId, setTrackedQuestId] = useState<string | null>(null);
  const [trackingBusy, setTrackingBusy] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [claimAllBusy, setClaimAllBusy] = useState<ClaimAllScope | null>(null);
  const [bundleBusy, setBundleBusy] = useState<"daily" | "weekly" | null>(null);
  const [growthLeapBusy, setGrowthLeapBusy] =
    useState<GrowthLeapMilestoneId | null>(null);
  // 초기 탭 — 홈 튜토리얼 배너가 ?tab=tutorial 로 딥링크. 그 외 기본 일일.
  const tabParam = useSearchParams().get("tab");
  const [topTab, setTopTab] = useState<TopTab>(
    tabParam === "tutorial" ||
      tabParam === "weekly" ||
      tabParam === "achievement"
      ? tabParam
      : "daily",
  );
  // 업적(가이드) 안 진행중/완료 분리.
  const [tab, setTab] = useState<"active" | "done">("active");

  const refresh = useCallback(async () => {
    try {
      const res = await fetch("/api/v2/me/quests");
      const j = (await res.json().catch(() => null)) as QuestsResponse | null;
      if (j?.ok) {
        setLines(j.lines ?? []);
        setQuests(j.quests ?? []);
        setRepeat(j.repeat ?? null);
        setSeasonPass(j.seasonPass ?? null);
        setAchievement(j.achievementSummary ?? null);
        setMonsterCodex(j.monsterCodex ?? null);
        setTrackedQuestId(j.trackedQuestId ?? null);
        setGrowthLeap(j.growthLeap ?? { status: "not_purchased" });
        setGrowthLeapNow(Date.now());
        await refreshDashboard();
      }
    } catch {}
    setLoading(false);
  }, [refreshDashboard]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 마운트 1회 퀘스트 fetch
    refresh();
  }, [refresh]);

  useEffect(() => {
    if (coinShopAccessible) return;
    const controller = new AbortController();
    void fetch("/api/v2/museun-coin-shop/access", {
      cache: "no-store",
      signal: controller.signal,
    })
      .then((response) => {
        if (response.ok) setCoinShopAccessible(true);
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [coinShopAccessible]);

  // 가이드(업적) 퀘 보상 수령.
  const claim = useCallback(
    async (q: {
      id: string;
      reward: QuestReward;
      newcomerBonus?: QuestReward | null;
    }) => {
      setBusy(q.id);
      try {
        const res = await fetch("/api/v2/me/quests/claim", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ questId: q.id }),
        });
        const j = (await res.json().catch(() => null)) as {
          ok?: boolean;
          error?: string;
        } | null;
        if (!j?.ok) {
          notifySystem(`✗ ${claimErr(j?.error, res.status)}`);
          return;
        }
        const text = questRewardText(addQuestReward(q.reward, q.newcomerBonus));
        if (text) notifyReward("보상 수령", text);
        else notifySystem("업적 완료로 기록했어요.");
        await Promise.all([refresh(), refreshGameState()]);
      } catch (err) {
        notifySystem(`✗ ${(err as Error).message}`);
      } finally {
        setBusy(null);
      }
    },
    [notifyReward, notifySystem, refresh, refreshGameState],
  );

  // 마일스톤 번들 보상(스태미나 포션) 수령.
  const claimBundle = useCallback(
    async (scope: "daily" | "weekly") => {
      setBundleBusy(scope);
      try {
        const res = await fetch("/api/v2/me/quests/claim-bundle", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ scope }),
        });
        const j = (await res.json().catch(() => null)) as {
          ok?: boolean;
          error?: string;
          potions?: number;
          seedPouch?: SeedPouchReward | null;
        } | null;
        if (!j?.ok) {
          notifySystem(`✗ ${claimErr(j?.error, res.status)}`);
          return;
        }
        const title = `${scope === "daily" ? "일일" : "주간"} 보상`;
        const detail = [
          `스태미나 포션 ${j.potions}개`,
          j.seedPouch ? seedPouchText(j.seedPouch) : null,
        ]
          .filter(Boolean)
          .join(" · ");
        notifyReward(title, detail);
        await Promise.all([refresh(), refreshGameState()]);
      } catch (err) {
        notifySystem(`✗ ${(err as Error).message}`);
      } finally {
        setBundleBusy(null);
      }
    },
    [notifyReward, notifySystem, refresh, refreshGameState],
  );

  const claimAll = useCallback(
    async (scope: ClaimAllScope) => {
      setClaimAllBusy(scope);
      try {
        const res = await fetch("/api/v2/me/quests/claim-all", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ scope }),
        });
        const j = (await res.json().catch(() => null)) as {
          ok?: boolean;
          error?: string;
          count?: number;
          reward?: ClaimAllReward;
        } | null;
        if (!j?.ok || !j.reward || !j.count) {
          notifySystem(`✗ ${claimErr(j?.error, res.status)}`);
          return;
        }
        const groupLabel = scope === "tutorial" ? "튜토리얼" : "업적";
        notifyReward(
          `${groupLabel} 보상 ${j.count}개 수령`,
          claimAllRewardText(j.reward) || "완료로 기록했어요.",
        );
        await Promise.all([refresh(), refreshGameState()]);
      } catch (err) {
        notifySystem(`✗ ${(err as Error).message}`);
      } finally {
        setClaimAllBusy(null);
      }
    },
    [notifyReward, notifySystem, refresh, refreshGameState],
  );

  const toggleQuestTracking = useCallback(
    async (questId: string) => {
      const nextQuestId = trackedQuestId === questId ? null : questId;
      setTrackingBusy(questId);
      try {
        const response = await fetch("/api/v2/me/quests/track", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ questId: nextQuestId }),
        });
        const body = (await response.json().catch(() => null)) as {
          ok?: boolean;
          error?: string;
          trackedQuestId?: string | null;
        } | null;
        if (!response.ok || body?.ok !== true) {
          notifySystem(`✗ ${body?.error ?? `http ${response.status}`}`);
          return;
        }
        setTrackedQuestId(body.trackedQuestId ?? null);
        notifySystem(
          body.trackedQuestId
            ? "메인 화면에서 이 업적을 추적합니다."
            : "업적 추적을 해제했습니다.",
        );
        await refresh();
      } catch (error) {
        notifySystem(`✗ ${(error as Error).message}`);
      } finally {
        setTrackingBusy(null);
      }
    },
    [notifySystem, refresh, trackedQuestId],
  );

  const claimGrowthLeap = useCallback(
    async (milestoneId: GrowthLeapMilestoneId) => {
      setGrowthLeapBusy(milestoneId);
      try {
        const res = await fetch("/api/v2/me/growth-leap/claim", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ milestoneId }),
        });
        const j = (await res.json().catch(() => null)) as {
          ok?: boolean;
          error?: string;
          mission?: GrowthLeapMissionView;
          reward?: {
            masteryCertificates: number;
            staminaPotions: number;
            cosmeticExtensions: number;
          };
        } | null;
        if (!res.ok || !j?.ok || !j.reward || !j.mission) {
          notifySystem(`✗ ${claimErr(j?.error, res.status)}`);
          return;
        }
        setGrowthLeap(j.mission);
        setGrowthLeapNow(Date.now());
        notifyReward(
          "성장 도약 보상 수령",
          [
            `숙련 증서 ${j.reward.masteryCertificates.toLocaleString()}개`,
            j.reward.staminaPotions > 0
              ? `귀속 회복약 ${j.reward.staminaPotions}개`
              : null,
            j.reward.cosmeticExtensions > 0
              ? `꾸미기 30일 연장권 ${j.reward.cosmeticExtensions}개`
              : null,
          ]
            .filter(Boolean)
            .join(" · "),
        );
        await Promise.all([refresh(), refreshGameState()]);
      } catch (error) {
        notifySystem(`✗ ${(error as Error).message}`);
      } finally {
        setGrowthLeapBusy(null);
      }
    },
    [notifyReward, notifySystem, refresh, refreshGameState],
  );

  return (
    <PageShell spacing="tight">
      <SubViewHeader title="퀘스트" onBack={onBack} />

      <HeaderPanel className="py-2">
        <QuestTopTabs
          active={topTab}
          onChange={setTopTab}
          dailyRewardReady={repeat?.dailyBundle.claimable === true}
          weeklyRewardReady={repeat?.weeklyBundle.claimable === true}
        />
      </HeaderPanel>

      {seasonPass ? <SeasonPassEntry view={seasonPass} /> : null}

      <QuestTabContent key={topTab} tab={topTab}>
        {loading ? (
          <Card padding="md">
            <Skeleton rows={4} />
          </Card>
        ) : topTab === "tutorial" ? (
          renderGuide(true)
        ) : topTab === "achievement" ? (
          renderGuide(false)
        ) : (
          renderRepeatTab(topTab)
        )}
      </QuestTabContent>
    </PageShell>
  );

  function renderRepeatTab(scope: "daily" | "weekly") {
    if (!repeat) return null;
    const now = Date.now();
    const list = scope === "daily" ? repeat.daily : repeat.weekly;
    const bundle = scope === "daily" ? repeat.dailyBundle : repeat.weeklyBundle;
    const resetAt =
      scope === "daily" ? repeat.dailyResetAt : repeat.weeklyResetAt;
    const completed = list.filter((q) => q.complete).length;
    // PC(1024px 이상)는 왼쪽에 마일스톤 보상, 오른쪽에 퀘스트 목록.
    return (
      <TwoPane
        aside={
          <BundleCard
            scope={scope}
            bundle={bundle}
            busy={bundleBusy === scope}
            onClaim={() => claimBundle(scope)}
          />
        }
      >
        <Card padding="md" className="space-y-3">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="text-sm font-semibold">
              {scope === "daily" ? "일일 퀘스트" : "주간 퀘스트"}
            </h2>
            <span className="text-xs tabular-nums text-zinc-500 dark:text-zinc-400">
              {completed}/{list.length} 완료 · {resetLabel(resetAt, now)}
            </span>
          </div>
          <ul className="space-y-1.5">
            {list.map((q) => (
              <RepeatRow key={q.id} quest={q} />
            ))}
          </ul>
        </Card>
      </TwoPane>
    );
  }

  function renderGuide(forTutorial: boolean) {
    const isDone = (q: QuestView) => q.status === "claimed";
    // 가이드 퀘를 라인 tutorial 플래그로 분리 — 튜토리얼 탭 vs 업적 탭.
    const scoped = quests.filter((q) => isTutorialLine(q.line) === forTutorial);
    const groupLabel = forTutorial ? "튜토리얼" : "업적";
    const claimAllScope: ClaimAllScope = forTutorial
      ? "tutorial"
      : "achievement";
    const claimableCount = scoped.filter(
      (q) => q.status === "claimable",
    ).length;
    const activeCount = scoped.filter((q) => !isDone(q)).length;
    const doneCount = scoped.filter(isDone).length;
    const shown = scoped.filter((q) => (tab === "done" ? isDone(q) : !isDone(q)));

    // PC(1024px 이상)는 왼쪽에 성장 미션·업적 점수·진행 중/완료·모두 받기, 오른쪽에 계열별 퀘스트.
    //   튜토리얼의 성장 미션은 길어질 수 있어 고정하지 않고, 업적은 짧아서 긴 목록을 따라오게 한다.
    return (
      <TwoPane
        sticky={!forTutorial}
        aside={
          <>
            {/* 첫 전투 전에는 구매 안내를 띄우지 않는다. 이미 구매한 의뢰는 그대로 보여 준다. */}
            {forTutorial &&
              !(
                growthLeap.status === "not_purchased" &&
                isFirstBattlePending(quests)
              ) && (
              <GrowthLeapMissionPanel
                mission={growthLeap}
                now={growthLeapNow}
                busyId={growthLeapBusy}
                onClaim={(milestoneId) => void claimGrowthLeap(milestoneId)}
                coinShopAccessible={coinShopAccessible}
              />
            )}
            {!forTutorial && achievement && (
              <Card padding="md" className="space-y-2">
                <div className="flex items-center gap-3">
                  <Trophy size={24} weight="duotone" className="shrink-0 text-amber-600 dark:text-amber-500" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <h2 className="text-sm font-semibold">업적 점수</h2>
                      <strong className="text-lg tabular-nums text-zinc-800 dark:text-zinc-100">
                        {achievement.score.toLocaleString()}점
                      </strong>
                    </div>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">
                      {achievement.completed}/{achievement.total}개 달성 · 전체 {achievement.maxScore.toLocaleString()}점
                    </p>
                  </div>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
                  <div
                    className="h-full rounded-full bg-amber-400 dark:bg-amber-600"
                    style={{ width: `${Math.min(100, (achievement.score / Math.max(1, achievement.maxScore)) * 100)}%` }}
                  />
                </div>
              </Card>
            )}
            <HeaderPanel className="py-2">
              <TabBar
                tabs={[
                  { key: "active", label: `진행 중 (${activeCount})` },
                  { key: "done", label: `완료 (${doneCount})` },
                ]}
                active={tab}
                onChange={setTab}
                ariaLabel={`${groupLabel} 탭`}
                size="sm"
              />
            </HeaderPanel>

            {tab === "active" && (
              <Card padding="sm">
                <div className="flex items-center justify-between gap-3">
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    받을 수 있는 {groupLabel} 보상 {claimableCount}개
                  </p>
                  <Button
                    onClick={() => claimAll(claimAllScope)}
                    disabled={
                      claimableCount === 0 || busy !== null || claimAllBusy !== null
                    }
                    loading={claimAllBusy === claimAllScope}
                    loadingLabel={`${groupLabel} 보상 모두 수령 중`}
                    variant="warning"
                    size="sm"
                    className="shrink-0"
                  >
                    <Gift size={16} weight="fill" aria-hidden />
                    모두 받기 ({claimableCount})
                  </Button>
                </div>
              </Card>
            )}
          </>
        }
      >
        {!forTutorial && monsterCodexOpen && monsterCodex && (
          <MonsterHuntCodexCard
            codex={monsterCodex}
            onClose={() => setMonsterCodexOpen(false)}
          />
        )}

        {shown.length === 0 ? (
          <GuideEmptyState tab={tab} groupLabel={groupLabel} />
        ) : (
          lines
            .filter((line) => isTutorialLine(line.id) === forTutorial)
            .map((line) => {
            const lineQuests = shown.filter((q) => q.line === line.id);
            if (lineQuests.length === 0) return null;
            return (
              <Card key={line.id} padding="md" className="space-y-3">
                <div className="flex items-baseline justify-between gap-2">
                  <h2 className="text-sm font-semibold">{line.name}</h2>
                  <span className="text-xs tabular-nums text-zinc-500 dark:text-zinc-400">
                    {tab === "done"
                      ? `${lineQuests.length}개 완료`
                      : `현재 목표 ${lineQuests.length}개`}
                  </span>
                </div>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  {line.subtitle}
                </p>
                <ul className="space-y-1.5">
                  {lineQuests.map((q) => (
                    <QuestRow
                      key={q.id}
                      quest={q}
                      busy={busy === q.id || claimAllBusy !== null}
                      onClaim={() => claim(q)}
                      tracked={q.id === trackedQuestId}
                      trackingBusy={trackingBusy !== null}
                      onToggleTracking={
                        !forTutorial &&
                        (q.status === "active" || q.status === "claimable")
                          ? () => toggleQuestTracking(q.id)
                          : undefined
                      }
                      onOpenMonsterCodex={
                        q.detailKind === "monster_codex" && monsterCodex
                          ? () => setMonsterCodexOpen(true)
                          : undefined
                      }
                    />
                  ))}
                </ul>
              </Card>
            );
          })
        )}
      </TwoPane>
    );
  }
}

function claimErr(error: string | undefined, status: number): string {
  if (error === "not_complete") return "아직 완료 조건을 채우지 못했어요";
  if (error === "already_claimed") return "이미 수령했어요";
  if (error === "nothing_to_claim") return "지금 받을 수 있는 보상이 없어요";
  return error ?? `http ${status}`;
}

// 일일/주간 마일스톤 번들 — 완료 개수 달성 시 스태미나 포션 수령.
function BundleCard({
  scope,
  bundle,
  busy,
  onClaim,
}: {
  scope: "daily" | "weekly";
  bundle: RepeatBundleView;
  busy: boolean;
  onClaim: () => void;
}) {
  const pct = Math.min(100, Math.round((bundle.completed / bundle.goal) * 100));
  return (
    <Card
      padding="md"
      className={
        bundle.claimable
          ? "border-amber-300 bg-amber-50 dark:border-amber-900/70 dark:bg-zinc-800"
          : undefined
      }
    >
      <div className="flex items-center gap-3">
        {bundle.claimed ? (
          <CheckCircle
            size={20}
            weight="fill"
            className="shrink-0 text-emerald-500"
          />
        ) : bundle.claimable ? (
          <Gift size={20} weight="fill" className="shrink-0 text-amber-500" />
        ) : (
          <Circle size={20} className="shrink-0 text-zinc-400" />
        )}
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-sm font-semibold">
              {scope === "daily" ? "일일" : "주간"} 마일스톤
            </span>
            <span className="shrink-0 text-xs tabular-nums text-zinc-500 dark:text-zinc-400">
              {bundle.completed}/{bundle.goal} 완료
            </span>
          </div>
          <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
            퀘스트 {bundle.goal}개를 완료하면{" "}
            {[
              `스태미나 포션 ${bundle.potions}개`,
              bundle.seedPouch ? seedPouchText(bundle.seedPouch) : null,
            ]
              .filter(Boolean)
              .join(" · ")}
            를 받아요.
          </p>
          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
            <div
              className={`h-full rounded-full transition-all ${
                bundle.claimable || bundle.claimed
                  ? "bg-amber-500"
                  : "bg-emerald-500"
              }`}
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>
        {bundle.claimed ? (
          <span className="shrink-0 text-xs font-medium text-emerald-600 dark:text-emerald-400">
            수령 완료
          </span>
        ) : (
          <Button
            onClick={onClaim}
            disabled={!bundle.claimable || busy}
            loading={busy}
            loadingLabel={`${scope === "daily" ? "일일" : "주간"} 마일스톤 보상 수령 중`}
            variant="warning"
            size="xs"
            className="shrink-0"
          >
            받기
          </Button>
        )}
      </div>
    </Card>
  );
}

export function QuestRow({
  quest,
  busy,
  onClaim,
  tracked = false,
  trackingBusy = false,
  onToggleTracking,
  onOpenMonsterCodex,
}: {
  quest: QuestView;
  busy: boolean;
  onClaim: () => void;
  tracked?: boolean;
  trackingBusy?: boolean;
  onToggleTracking?: () => void;
  onOpenMonsterCodex?: () => void;
}) {
  const { status } = quest;
  const reward = questRewardText(quest.reward);
  const newcomerBonus = quest.newcomerBonus
    ? questRewardText(quest.newcomerBonus)
    : "";

  const icon =
    status === "claimed" ? (
      <CheckCircle
        size={18}
        weight="fill"
        className="shrink-0 text-emerald-600 dark:text-emerald-500"
      />
    ) : status === "claimable" ? (
      <Gift size={18} weight="fill" className="shrink-0 text-amber-500" />
    ) : status === "locked" ? (
      <Lock size={18} className="shrink-0 text-zinc-400 dark:text-zinc-600" />
    ) : (
      <Circle size={18} className="shrink-0 text-zinc-400 dark:text-zinc-500" />
    );

  const mutedText = status === "locked" || status === "claimed";
  const hasProgress = quest.progress != null && quest.goal != null;
  const progress = hasProgress ? Math.min(quest.progress!, quest.goal!) : 0;
  const progressPct = hasProgress
    ? Math.min(100, (progress / Math.max(1, quest.goal!)) * 100)
    : 0;

  return (
    <li
      className={`flex items-center gap-3 rounded-md border px-3 py-2 ${
        status === "claimable"
          ? "border-amber-200 bg-zinc-50 dark:border-amber-900 dark:bg-zinc-900"
          : SURFACE_INSET
      }`}
    >
      {icon}
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2">
          <span className={`truncate text-sm font-semibold ${mutedText ? "text-zinc-500 dark:text-zinc-400" : ""}`}>{quest.title}</span>
          {quest.points > 0 && (
            <span className="shrink-0 rounded bg-zinc-200 px-1.5 py-0.5 text-[10px] font-semibold text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
              +{quest.points}점
            </span>
          )}
          {status === "active" && (
            <span className="shrink-0 rounded bg-zinc-200 px-1.5 py-0.5 text-[10px] font-medium text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400">
              진행 중
            </span>
          )}
          {tracked && (
            <span className="shrink-0 rounded bg-sky-100 px-1.5 py-0.5 text-[10px] font-medium text-sky-700 dark:bg-sky-950 dark:text-sky-300">
              메인 추적 중
            </span>
          )}
        </div>
        {status !== "claimed" && (
          <p className="mt-0.5 text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
            {status === "locked" ? "앞선 목표를 먼저 완료하세요" : quest.desc}
          </p>
        )}
        {status !== "claimed" && hasProgress && (
          <>
            <div className="mt-1 flex justify-end text-[11px] tabular-nums text-zinc-500 dark:text-zinc-400">
              {progress.toLocaleString()}/{quest.goal!.toLocaleString()}
            </div>
            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
              <div
                className={`h-full rounded-full ${status === "claimable" ? "bg-amber-400 dark:bg-amber-600" : "bg-zinc-500 dark:bg-zinc-400"}`}
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </>
        )}
        {reward && (
          <p className="mt-0.5 text-[11px] text-amber-700 dark:text-amber-400">
            보상 {reward}
          </p>
        )}
        {/* 잠긴 단계마다 되풀이하지 않는다. 받을 수 있거나 진행 중인 단계에만 적는다. */}
        {newcomerBonus && (status === "claimable" || status === "active") && (
          <p className="mt-0.5 text-xs text-amber-700 dark:text-amber-400">
            신규 모험가 추가 보상 {newcomerBonus}
          </p>
        )}
      </div>
      {(onToggleTracking || onOpenMonsterCodex || status === "claimable" || (status === "active" && quest.href)) && (
        <div className="flex shrink-0 flex-col gap-1">
          {onToggleTracking && (
            <Button
              onClick={onToggleTracking}
              disabled={trackingBusy || busy}
              loading={trackingBusy}
              loadingLabel={`${quest.title} 추적 상태 변경 중`}
              variant={tracked ? "warning" : "secondary"}
              size="xs"
            >
              <Star size={12} weight={tracked ? "fill" : "regular"} aria-hidden />
              {tracked ? "추적 해제" : "메인 표시"}
            </Button>
          )}
          {onOpenMonsterCodex && (
            <Button
              onClick={onOpenMonsterCodex}
              variant="secondary"
              size="xs"
            >
              처치 현황
            </Button>
          )}
          {status === "claimable" && (
            <Button
              onClick={onClaim}
              disabled={busy}
              loading={busy}
              loadingLabel={`${quest.title} 보상 수령 중`}
              variant="secondary"
              size="xs"
            >
              {reward ? "받기" : "완료"}
            </Button>
          )}
          {status === "active" && quest.href && (
            <Link
              href={quest.href}
              aria-label={`${quest.title} 하러 가기`}
              className="ui-game-button inline-flex min-h-7 items-center justify-center gap-1 rounded-md border border-zinc-300 bg-white px-2 py-1 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
            >
              이동
              <ArrowRight size={12} aria-hidden />
            </Link>
          )}
        </div>
      )}
    </li>
  );
}

export function MonsterHuntCodexCard({
  codex,
  onClose,
}: {
  codex: MonsterHuntCodexView;
  onClose: () => void;
}) {
  const [filter, setFilter] = useState<"missing" | "all">("missing");
  const filtered =
    filter === "missing"
      ? codex.entries.filter((entry) => !entry.defeated)
      : codex.entries;
  const groups = new Map<string, typeof filtered>();
  for (const entry of filtered) {
    const area = entry.areas.join(" · ") || "기타";
    const entries = groups.get(area) ?? [];
    entries.push(entry);
    groups.set(area, entries);
  }

  return (
    <Card padding="md" className="space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold">몬스터 처치 현황</h2>
          <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
            현재 사냥 가능 {codex.currentKilled}/{codex.huntableSpecies}종 처치
            {codex.legacyKilled > 0
              ? ` · 과거 처치 기록 ${codex.legacyKilled}종 포함 업적 진행 ${codex.recordedSpecies}종`
              : ""}
          </p>
        </div>
        <Button
          onClick={onClose}
          variant="ghost"
          size="xs"
          aria-label="몬스터 처치 현황 닫기"
        >
          <X size={16} aria-hidden />
        </Button>
      </div>

      <div className="flex gap-2">
        <Button
          onClick={() => setFilter("missing")}
          variant={filter === "missing" ? "primary" : "secondary"}
          size="xs"
        >
          미처치 {codex.huntableSpecies - codex.currentKilled}종
        </Button>
        <Button
          onClick={() => setFilter("all")}
          variant={filter === "all" ? "primary" : "secondary"}
          size="xs"
        >
          전체 {codex.huntableSpecies}종
        </Button>
      </div>

      {filtered.length === 0 ? (
        <div className={`${SURFACE_INSET} p-3 text-sm text-emerald-700 dark:text-emerald-300`}>
          현재 사냥 가능한 몬스터를 모두 처치했습니다.
        </div>
      ) : (
        <div className="max-h-[32rem] space-y-2 overflow-y-auto pr-1">
          {[...groups.entries()].map(([area, entries]) => (
            <section key={area} className={`${SURFACE_INSET} p-3`}>
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="text-xs font-semibold text-zinc-700 dark:text-zinc-200">
                  {area}
                </h3>
                <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  {filter === "missing"
                    ? `${entries.length}종 미처치`
                    : `${entries.filter((entry) => entry.defeated).length}/${entries.length}종`}
                </span>
              </div>
              <ul className="mt-2 grid gap-1 sm:grid-cols-2">
                {entries.map((entry) => (
                  <li
                    key={entry.name}
                    className="flex min-h-8 items-center gap-2 text-xs text-zinc-700 dark:text-zinc-200"
                  >
                    {entry.defeated ? (
                      <CheckCircle
                        size={15}
                        weight="fill"
                        className="shrink-0 text-emerald-500"
                        aria-label="처치 완료"
                      />
                    ) : (
                      <Circle
                        size={15}
                        className="shrink-0 text-zinc-400"
                        aria-label="미처치"
                      />
                    )}
                    <span className="min-w-0 flex-1 truncate">{entry.name}</span>
                    {entry.kills > 0 && (
                      <span className="shrink-0 tabular-nums text-zinc-500 dark:text-zinc-400">
                        {entry.kills.toLocaleString()}회
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </Card>
  );
}

// 일일/주간 반복 퀘 한 줄 — 개별 보상 폐지로 진행도만 표시(받기 버튼 없음, 완료 시 체크).
function RepeatRow({ quest }: { quest: RepeatQuestView }) {
  const pct = Math.min(100, Math.round((quest.progress / quest.goal) * 100));
  return (
    <li
      className={`rounded-md border px-3 py-2 ${
        quest.complete
          ? "border-emerald-300 bg-emerald-50 dark:border-emerald-900/70 dark:bg-zinc-950"
          : SURFACE_INSET
      }`}
    >
      <div className="flex items-center gap-3">
        {quest.complete ? (
          <CheckCircle
            size={18}
            weight="fill"
            className="shrink-0 text-emerald-500"
          />
        ) : (
          <Circle size={18} className="shrink-0 text-zinc-400" />
        )}
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-2">
            <span className="truncate text-sm font-semibold">{quest.title}</span>
            <span className="shrink-0 text-xs tabular-nums text-zinc-500 dark:text-zinc-400">
              {quest.progress}/{quest.goal}
            </span>
          </div>
          {!quest.complete && (
            <p className="mt-0.5 truncate text-xs text-zinc-500 dark:text-zinc-400">
              {quest.desc}
            </p>
          )}
          {!quest.complete && (
            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
              <div
                className="h-full rounded-full bg-emerald-500 transition-all"
                style={{ width: `${pct}%` }}
              />
            </div>
          )}
        </div>
      </div>
    </li>
  );
}
