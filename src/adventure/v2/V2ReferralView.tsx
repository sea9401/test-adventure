"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import {
  Check,
  Copy,
  Gift,
  ShareNetwork,
  UserPlus,
  WarningCircle,
} from "@phosphor-icons/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { LoadErrorBanner } from "@/components/ui/LoadErrorBanner";
import { PageShell } from "@/components/ui/PageShell";
import { Skeleton } from "@/components/ui/Skeleton";
import { SubViewHeader } from "@/components/ui/SubViewHeader";
import { SURFACE_INSET } from "@/components/ui/surfaces";
import {
  REFERRAL_TUTORIAL_TASKS,
  type ReferralTutorialProgressTaskId,
  type ReferralTutorialTask,
} from "@/adventure/data/v2/referralTutorial";
import { ReferralTutorialRoadmap } from "./ReferralTutorialRoadmap";
import { ReferralRegistrationForm } from "./ReferralRegistrationForm";

type ReferralSummary = {
  ok: true;
  code: string | null;
  hasReferrer: boolean;
  referrerRegistrationClosed?: boolean;
  newUserStaminaPotions: number;
  referrerSignupStaminaPotions: number;
  tutorialTaskStaminaPotions: number;
  tutorialTasks: ReferralTutorialTask[];
  myReferralProgress: {
    signupRewarded: boolean;
    completedTaskIds: ReferralTutorialProgressTaskId[];
    completedRewardStages: number;
  } | null;
  attributedCount: number;
  totalRewardStaminaPotions: number;
  referrals: Array<{
    name: string;
    deleted: boolean;
    signupRewarded: boolean;
    completedTaskIds: ReferralTutorialProgressTaskId[];
    completedRewardStages: number;
    convertedAt: string;
  }>;
};

export function referralProgressStatus({
  deleted,
  completedRewardStages,
}: {
  deleted: boolean;
  completedRewardStages: number;
}): string {
  return deleted
    ? `탈퇴 · 보상 완료 ${completedRewardStages}단계`
    : `보상 완료 ${completedRewardStages}단계`;
}

const subscribeOrigin = () => () => {};

export async function fetchReferralSummary(): Promise<ReferralSummary> {
  const syncResponse = await fetch("/api/referrals/me/sync", { method: "POST" });
  const syncJson = (await syncResponse.json().catch(() => null)) as {
    ok?: boolean;
  } | null;
  if (!syncResponse.ok || !syncJson?.ok) throw new Error("sync failed");

  const response = await fetch("/api/referrals/me", { cache: "no-store" });
  const json = (await response.json().catch(() => null)) as ReferralSummary | null;
  if (!response.ok || !json?.ok) throw new Error("load failed");
  return json;
}

export function V2ReferralView({ embedded = false }: { embedded?: boolean }) {
  const router = useRouter();
  const [summary, setSummary] = useState<ReferralSummary | null>(null);
  const origin = useSyncExternalStore(
    subscribeOrigin,
    () => window.location.origin,
    () => "",
  );
  const [loading, setLoading] = useState(true);
  const [issuing, setIssuing] = useState(false);
  const [error, setError] = useState(false);
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(false);
    try {
      setSummary(await fetchReferralSummary());
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    void fetchReferralSummary()
      .then((json) => {
        if (!cancelled) setSummary(json);
      })
      .catch(() => {
        if (!cancelled) setError(true);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const link = useMemo(
    () => (summary?.code && origin ? `${origin}/r/${summary.code}` : ""),
    [origin, summary?.code],
  );
  const tutorialTasks = summary?.tutorialTasks ?? REFERRAL_TUTORIAL_TASKS;
  const rewardStageCount = tutorialTasks.length;
  const referrerSignupReward = summary?.referrerSignupStaminaPotions ?? 2;
  const tutorialTaskReward = summary?.tutorialTaskStaminaPotions ?? 2;
  const maxReferrerReward =
    referrerSignupReward + (rewardStageCount - 1) * tutorialTaskReward;

  const issue = async () => {
    if (issuing) return;
    setIssuing(true);
    setError(false);
    try {
      const response = await fetch("/api/referrals/me", { method: "POST" });
      const json = (await response.json().catch(() => null)) as ReferralSummary | null;
      if (!response.ok || !json?.ok) throw new Error("issue failed");
      setSummary(json);
    } catch {
      setError(true);
    } finally {
      setIssuing(false);
    }
  };

  const copy = async () => {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2_000);
    } catch {
      setCopied(false);
    }
  };

  const share = async () => {
    if (!link) return;
    if (navigator.share) {
      try {
        await navigator.share({
          title: "무슨무슨게임",
          text: "함께 모험을 시작해요!",
          url: link,
        });
        return;
      } catch {
        return;
      }
    }
    await copy();
  };

  const content = (
    <>
      {error && <LoadErrorBanner onRetry={load} />}

      <Card padding="lg" className="space-y-4">
        <div className="flex items-start gap-3">
          <span className="rounded-full bg-amber-100 p-2 text-amber-700 dark:bg-amber-950 dark:text-amber-300">
            <Gift size={24} weight="duotone" />
          </span>
          <div>
            <h2 className="font-bold">친구를 초대하고 보상받기</h2>
            <p className="mt-1 text-sm leading-relaxed text-zinc-600 dark:text-zinc-300">
              링크로 합류한 친구와 나는 가입 완료 시 회복약 2개씩 받고,
              친구가 사냥·길드·생활 단계를 완료할 때마다 둘 다 추가 보상을 받습니다.
            </p>
          </div>
        </div>

        <div className={`${SURFACE_INSET} flex items-start gap-2.5 p-3`}>
          <WarningCircle
            size={19}
            weight="fill"
            className="mt-0.5 shrink-0 text-amber-700 dark:text-amber-300"
          />
          <div className="text-xs leading-relaxed text-zinc-600 dark:text-zinc-300">
            <p className="font-semibold text-zinc-800 dark:text-zinc-100">
              홍보 전에 확인해 주세요
            </p>
            <p className="mt-1">
              홍보가 허용된 공간에 게시하거나 공유에 동의한 사람에게만
              링크를 보내세요. 무단 광고·도배와 수신거부 후 재전송은
              금지됩니다. 외부 공유는 참여자 개인의 활동이며 운영사가
              수신자를 정하거나 메시지를 직접 발송하지 않습니다. 2026년
              10월 4일부터 위반 홍보는 보상 회수 또는 이용 제한 대상이 될
              수 있습니다.{" "}
              <Link
                href="/operations"
                className="font-semibold text-amber-700 underline underline-offset-2 dark:text-amber-300"
              >
                운영정책 보기
              </Link>
            </p>
          </div>
        </div>

        {loading ? (
          <Skeleton rows={3} />
        ) : summary?.code ? (
          <div className="space-y-2">
            <label className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
              내 홍보 링크
            </label>
            <div className={`${SURFACE_INSET} flex items-center gap-2 p-2`}>
              <input
                readOnly
                value={link}
                aria-label="내 홍보 링크"
                className="min-w-0 flex-1 bg-transparent px-1 text-sm text-zinc-800 outline-none dark:text-zinc-100"
              />
              <Button size="sm" onClick={copy}>
                {copied ? <Check size={16} /> : <Copy size={16} />}
                {copied ? "복사됨" : "복사"}
              </Button>
            </div>
            <Button variant="warning" size="md" fullWidth onClick={share}>
              <ShareNetwork size={18} weight="bold" />
              공유하기
            </Button>
          </div>
        ) : (
          <Button
            variant="warning"
            size="md"
            fullWidth
            disabled={issuing}
            onClick={issue}
          >
            <ShareNetwork size={18} weight="bold" />
            {issuing ? "발급 중…" : "내 홍보 링크 발급하기"}
          </Button>
        )}

        <p className="text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
          신규 모험가: 가입 시 스태미나 회복약{" "}
          {summary?.newUserStaminaPotions ?? 2}개 + 튜토리얼 단계마다{" "}
          {tutorialTaskReward}개 · 홍보자: 가입 시 {referrerSignupReward}개
          + 튜토리얼 단계마다 {tutorialTaskReward}개 · 각자 1명당 최대{" "}
          {maxReferrerReward}개 · 한
          계정은 한 번만 인정 · 본인 링크는 제외됩니다.
        </p>
      </Card>

      {!loading &&
        summary &&
        !summary.hasReferrer &&
        (summary.referrerRegistrationClosed ? (
          <Card padding="md" className="space-y-1">
            <h2 className="text-sm font-bold">추천인 등록</h2>
            <p className="text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
              이미 추천인 등록을 마친 계정입니다. 추천인은 계정당 한 번만 등록할
              수 있어 새로 등록할 수 없습니다. 추천인이 탈퇴했거나 탈퇴한 뒤 다시
              가입한 계정은 진행 현황이 표시되지 않습니다.
            </p>
          </Card>
        ) : (
          <ReferralRegistrationForm onRegistered={load} />
        ))}

      <Card padding="md" className="space-y-3">
        <div>
          <h2 className="text-sm font-bold">진행도별 보상</h2>
          <p className="mt-1 text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
            가입, 사냥터 깊이 24·36, 길드 가입, 최고 생활 레벨 5·10을
            각각 완료하면 양쪽에 보상이 지급됩니다.
          </p>
        </div>
        <ReferralTutorialRoadmap
          tasks={tutorialTasks}
          signupRewarded={summary?.myReferralProgress?.signupRewarded ?? false}
          completedTaskIds={summary?.myReferralProgress?.completedTaskIds ?? []}
          showActions={summary?.myReferralProgress != null}
          showProgress={!summary?.referrerRegistrationClosed}
        />
      </Card>

      <div className="grid grid-cols-2 gap-3">
        <Card padding="md">
          <p className="text-xs text-zinc-500 dark:text-zinc-400">홍보 참여</p>
          <p className="mt-1 text-2xl font-bold">
            {loading ? "-" : (summary?.attributedCount.toLocaleString() ?? "0")}
            <span className="ml-1 text-sm font-medium text-zinc-500">명</span>
          </p>
        </Card>
        <Card padding="md">
          <p className="text-xs text-zinc-500 dark:text-zinc-400">내 누적 보상</p>
          <p className="mt-1 text-2xl font-bold text-amber-700 dark:text-amber-300">
            {loading
              ? "-"
              : (summary?.totalRewardStaminaPotions.toLocaleString() ?? "0")}
            <span className="ml-1 text-sm font-medium">개</span>
          </p>
        </Card>
      </div>

      {!loading && summary && (
        <Card padding="none" className="overflow-hidden">
          <div className="border-b border-zinc-200 px-4 py-3 dark:border-zinc-700">
            <h2 className="text-sm font-bold">내 링크로 합류한 모험가</h2>
            <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
              각 모험가의 {rewardStageCount}단계 보상 진척도를 확인할 수 있습니다.
            </p>
          </div>
          {summary.referrals.length > 0 ? (
            <ul className="divide-y divide-zinc-200 dark:divide-zinc-700">
              {summary.referrals.map((item) => {
                const completedRewardStages = item.completedRewardStages;
                return (
                  <li
                    key={`${item.convertedAt}-${item.name}`}
                    className="flex items-start gap-3 px-4 py-3"
                  >
                    <UserPlus
                      size={19}
                      className="mt-0.5 shrink-0 text-emerald-600 dark:text-emerald-400"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-3">
                        <p className="truncate text-sm font-medium">{item.name}</p>
                        <span className="shrink-0 text-xs font-semibold text-amber-700 dark:text-amber-300">
                          {completedRewardStages}/{rewardStageCount}단계
                        </span>
                      </div>
                      <div className="mt-2 h-2 overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-700">
                        <div
                          className="h-full rounded-full bg-emerald-600"
                          style={{
                            width: `${Math.min(100, (completedRewardStages / rewardStageCount) * 100)}%`,
                          }}
                        />
                      </div>
                      <p className="mt-1.5 text-xs text-zinc-500 dark:text-zinc-400">
                        {referralProgressStatus({
                          deleted: item.deleted,
                          completedRewardStages,
                        })}
                        {" · "}
                        {new Date(item.convertedAt).toLocaleDateString("ko-KR")}
                      </p>
                      <details className="mt-2">
                        <summary className="cursor-pointer text-xs font-semibold text-zinc-600 dark:text-zinc-300">
                          단계별 보기
                        </summary>
                        <div className="mt-2">
                          <ReferralTutorialRoadmap
                            tasks={tutorialTasks}
                            signupRewarded={item.signupRewarded}
                            completedTaskIds={item.completedTaskIds}
                          />
                        </div>
                      </details>
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="px-4 py-6 text-center text-sm text-zinc-500 dark:text-zinc-400">
              아직 내 링크로 합류한 모험가가 없습니다.
            </p>
          )}
        </Card>
      )}
    </>
  );

  if (embedded) return content;

  return (
    <PageShell>
      <SubViewHeader title="게임 홍보" onBack={() => router.back()} />
      {content}
    </PageShell>
  );
}
