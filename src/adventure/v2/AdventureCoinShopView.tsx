"use client";

import Image from "next/image";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ADVENTURE_COIN_FIXED_GOODS,
  ADVENTURE_COIN_RANDOM_POOL,
  ADVENTURE_COIN_RANDOM_SLOTS,
  ADVENTURE_COIN_SHOP_REFRESH_COSTS,
  type AdventureCoinGoodView,
  type AdventureCoinShopResponse,
} from "@/adventure/data/v2/adventureCoinShop";
import {
  WEEKLY_PARTICIPATION_COINS,
  WEEKLY_PARTICIPATION_MAX,
  WEEKLY_RANK_BONUS,
  type WeeklyCoinContent,
} from "@/adventure/data/v2/adventureCoinWeekly";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { LoadErrorBanner } from "@/components/ui/LoadErrorBanner";
import { PageShell } from "@/components/ui/PageShell";
import { ROW_THUMB_CLASS } from "@/components/ui/PersonThumb";
import { SectionHeading } from "@/components/ui/SectionHeading";
import {
  SHOP_PRODUCT_GRID_CLASS,
  ShopProductArt,
  ShopProductTile,
} from "@/components/ui/ShopProductTile";
import { SubViewHeader } from "@/components/ui/SubViewHeader";
import { TabBar } from "@/components/ui/TabBar";
import { confirmGameAction } from "@/components/ui/gameDialog";
import { useOptionalRefreshGameState } from "./GameStateRefreshContext";
import { useSystemToast } from "./RewardToastProvider";

// 주화 상점 — 모험 주화로 사는 상점. 상품 탭(고정 상품, 오늘의 상품)과 주화 얻는 곳 탭.
//   서버: /api/v2/adventure-coin-shop

const API = "/api/v2/adventure-coin-shop";
const COIN_ART = "/images/items/cash/adventure_coin.svg";

const count = (n: number) => n.toLocaleString("ko-KR");

type ShopTab = "shop" | "earn";
const SHOP_TABS: { key: ShopTab; label: string }[] = [
  { key: "shop", label: "상품" },
  { key: "earn", label: "주화 얻는 곳" },
];

const EARN_IMAGE: Record<WeeklyCoinContent | "pass", string> = {
  pass: "/images/ui/townhall.webp",
  raid: "/images/ui/guild.webp",
  arena: "/images/ui/arena.webp",
  tower: "/images/ui/masterytower.webp",
  festival: "/images/ui/farm.webp",
};

type EarnRow = {
  id: string;
  image: string;
  title: string;
  status: string;
  amount: string;
  state: string;
  done: boolean;
};

/** 순위 구간을 "1위 250, 2~3위 150, 4~10위 100" 꼴로 적는다. */
function rankTierText(
  tiers: readonly { maxRank: number; coins: number }[],
): string {
  let from = 1;
  return tiers
    .map((tier) => {
      const range = from === tier.maxRank ? `${from}위` : `${from}~${tier.maxRank}위`;
      from = tier.maxRank + 1;
      return `${range} ${count(tier.coins)}`;
    })
    .join(", ");
}

const REFRESH_COST_TEXT = ADVENTURE_COIN_SHOP_REFRESH_COSTS.filter((cost) => cost > 0)
  .map(count)
  .join(", ");
const REFRESH_COST_CAP = count(
  ADVENTURE_COIN_SHOP_REFRESH_COSTS[ADVENTURE_COIN_SHOP_REFRESH_COSTS.length - 1],
);
const TRADEABLE_FIXED_NAMES = ADVENTURE_COIN_FIXED_GOODS.filter((good) => good.tradeable)
  .map((good) => good.name.replace(/ [\d,]+(개|장)$/, ""))
  .join(", ");

function newRequestId(): string {
  const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (c?.randomUUID) return c.randomUUID();
  return `r${Date.now().toString(36)}${Math.floor(Math.random() * 1e12).toString(36)}`;
}

function errorMessage(error: string | undefined, status: number): string {
  switch (error) {
    case "display_changed":
      return "진열이 바뀌었습니다. 다시 확인해 주세요";
    case "insufficient_coins":
      return "주화가 모자랍니다";
    case "sold_out":
      return "품절된 상품입니다";
    case "already_owned":
      return "이미 가진 상품입니다";
    case "not_on_display":
    case "unknown_good":
      return "지금 진열에 없는 상품입니다";
    case "unauthorized":
      return "로그인이 필요합니다";
    default:
      return status === 429
        ? "잠시 뒤에 다시 시도해 주세요"
        : "처리하지 못했습니다. 잠시 뒤에 다시 시도해 주세요";
  }
}

export function AdventureCoinShopView({
  initialTab = "shop",
}: {
  /** 처음 여는 탭. 주화 얻는 곳으로 바로 보내는 길과 미리보기에서 쓴다. */
  initialTab?: ShopTab;
} = {}) {
  const router = useRouter();
  const { notifySystem } = useSystemToast();
  const refreshGameState = useOptionalRefreshGameState();
  const [data, setData] = useState<AdventureCoinShopResponse | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [tab, setTab] = useState<ShopTab>(initialTab);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    void fetch(API, { cache: "no-store" })
      .then(async (res) => {
        const body = (await res.json().catch(() => null)) as
          | AdventureCoinShopResponse
          | null;
        if (!res.ok || !body?.ok) throw new Error("load_failed");
        setData(body);
        setLoadFailed(false);
      })
      .catch(() => setLoadFailed(true));
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  /** 구매·새로고침을 보낸다. 진열과 주화가 실려 오면 실패한 답이어도 화면을 맞춘다. */
  const act = useCallback(
    async (body: Record<string, unknown>, done: string) => {
      if (!data || busy) return;
      setBusy(true);
      try {
        const res = await fetch(API, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            ...body,
            displayKey: data.displayKey,
            requestId: newRequestId(),
          }),
        });
        const result = (await res.json().catch(() => null)) as
          | (Partial<AdventureCoinShopResponse> & { ok?: boolean; error?: string })
          | null;
        if (result && typeof result.coins === "number") {
          const { coins } = result;
          setData((current) =>
            current
              ? {
                  ...current,
                  coins,
                  ...(result.displayKey && result.fixed && result.random
                    ? {
                        displayKey: result.displayKey,
                        refreshes: result.refreshes ?? current.refreshes,
                        refreshCost: result.refreshCost ?? current.refreshCost,
                        fixed: result.fixed,
                        random: result.random,
                      }
                    : {}),
                }
              : current,
          );
        }
        if (!res.ok || !result?.ok) {
          notifySystem(`✗ ${errorMessage(result?.error, res.status)}`);
          return;
        }
        notifySystem(`✓ ${done}`);
        // 산 물건(회복약, 재료 등)이 다른 화면의 보유량에 바로 보이게 한다.
        if (result.granted) void refreshGameState?.();
      } catch {
        notifySystem("✗ 처리하지 못했습니다. 잠시 뒤에 다시 시도해 주세요");
      } finally {
        setBusy(false);
      }
    },
    [busy, data, notifySystem, refreshGameState],
  );

  const buy = async (good: AdventureCoinGoodView) => {
    const ok = await confirmGameAction({
      title: good.name,
      message: good.tradeable
        ? `${count(good.price)}주화를 씁니다. 일반 재료로 들어오며 거래할 수 있습니다.`
        : `${count(good.price)}주화를 씁니다. 이 상품은 계정에 귀속됩니다.`,
      confirmLabel: "구매",
      tone: "default",
    });
    if (!ok) return;
    await act({ action: "buy", goodId: good.id }, `${good.name} 구매`);
  };

  const refresh = async () => {
    if (!data) return;
    if (data.refreshCost > 0) {
      const ok = await confirmGameAction({
        title: "진열 새로고침",
        message: `${count(data.refreshCost)}주화를 씁니다. 고정 상품 재고가 다시 차고 오늘의 상품이 새로 뽑힙니다.`,
        confirmLabel: "새로고침",
        tone: "default",
      });
      if (!ok) return;
    }
    await act({ action: "refresh" }, "진열을 새로 채웠습니다");
  };

  const header = (
    <SubViewHeader
      title="주화 상점"
      onBack={() => router.push("/town")}
      help={
        <ul className="list-disc space-y-1 pl-5">
          <li>
            모험 주화는 시즌 패스와 길드 토벌전, 아레나, 숙련의 탑, 생활 축제의 주간
            보상으로 얻습니다. 콘텐츠마다 참여하면 {count(WEEKLY_PARTICIPATION_COINS[0])},
            꾸준히 하면 {count(WEEKLY_PARTICIPATION_COINS[1])}을 받습니다.
          </li>
          <li>
            진열은 매일 0시에 새로 찹니다. 그날 첫 새로고침은 무료이고, 이후{" "}
            {REFRESH_COST_TEXT}주화가 듭니다. {REFRESH_COST_CAP}주화부터는 값이 더 오르지
            않습니다.
          </li>
          <li>새로고침하면 고정 상품 재고가 다시 차고 오늘의 상품이 새로 뽑힙니다.</li>
          <li>
            주화와 고정 상품은 계정에 귀속됩니다. 거래소와 선물, 길드 창고에 올릴 수
            없습니다.
            {TRADEABLE_FIXED_NAMES
              ? ` ${TRADEABLE_FIXED_NAMES}만은 일반 재료라 거래할 수 있습니다.`
              : ""}
          </li>
          <li>
            오늘의 상품은 후보 {ADVENTURE_COIN_RANDOM_POOL.length}종 가운데 서로 다른{" "}
            {ADVENTURE_COIN_RANDOM_SLOTS}종이 같은 확률로 뽑힙니다. 일반 재료라 거래할 수
            있습니다.
          </li>
          <li>
            후보: {ADVENTURE_COIN_RANDOM_POOL.map((good) => good.name).join(", ")}
          </li>
        </ul>
      }
    />
  );

  if (!data) {
    return (
      <PageShell spacing="normal">
        {header}
        {loadFailed ? (
          <LoadErrorBanner onRetry={load} message="주화 상점을 불러오지 못했습니다." />
        ) : (
          <Card padding="md">
            <p role="status" className="py-8 text-center text-sm text-zinc-500 dark:text-zinc-400">
              주화 상점을 여는 중...
            </p>
          </Card>
        )}
      </PageShell>
    );
  }

  const tile = (good: AdventureCoinGoodView) => {
    const soldOut = good.left <= 0;
    const short = !soldOut && data.coins < good.price;
    const caption = soldOut ? (
      good.limitNote ? "보유 중" : "품절"
    ) : short ? (
      <span className="text-rose-600 dark:text-rose-400">주화 부족</span>
    ) : (
      (good.limitNote ?? `재고 ${good.left}/${good.stock}`)
    );
    return (
      <ShopProductTile
        key={good.id}
        art={<ShopProductArt src={good.art} />}
        name={good.name}
        caption={caption}
        price={`${count(good.price)}주화`}
        muted={soldOut}
        disabled={soldOut || short || busy}
        onClick={() => void buy(good)}
      />
    );
  };

  const earn = data.earn ?? null;
  const pass = data.pass ?? null;
  const earnRows: EarnRow[] = earn
    ? [
        ...(pass
          ? [
              {
                id: "pass",
                image: EARN_IMAGE.pass,
                title: "시즌 패스",
                status:
                  pass.xpToNext === null
                    ? `${pass.level}단계 · 마지막 단계`
                    : `${pass.level}단계 · 다음까지 경험치 ${count(pass.xpToNext)}`,
                amount: "단계마다 50",
                state:
                  earn.passCoinsThisWeek > 0
                    ? `이번 주 ${count(earn.passCoinsThisWeek)} 받음`
                    : pass.claimable > 0
                      ? "받을 보상이 있습니다"
                      : "이번 주 받은 주화 없음",
                done: earn.passCoinsThisWeek > 0,
              },
            ]
          : []),
        ...earn.rows.map((row) => ({
          id: row.id,
          image: EARN_IMAGE[row.id],
          title: row.title,
          status: row.status,
          amount: `${count(row.coins)} / ${count(WEEKLY_PARTICIPATION_COINS[1])}`,
          state: row.state,
          done: row.done,
        })),
      ]
    : [];

  return (
    <PageShell spacing="normal">
      {header}

      <Card padding="none" className="overflow-hidden">
        <div className="flex items-center justify-between gap-3 px-4 pb-3 pt-4">
          <div className="flex min-w-0 items-center gap-3">
            <ShopProductArt src={COIN_ART} size={48} />
            <div className="min-w-0">
              <p className="text-xs text-zinc-500 dark:text-zinc-400">보유 주화</p>
              <p className="text-xl font-bold tabular-nums">{count(data.coins)}</p>
            </div>
          </div>
          {earn ? (
            <p className="text-right text-xs text-zinc-500 dark:text-zinc-400">
              이번 주 모은 주화
              <span className="block text-sm font-semibold tabular-nums text-zinc-900 dark:text-zinc-100">
                {count(earn.earnedThisWeek)}
              </span>
            </p>
          ) : null}
        </div>
        <TabBar tabs={SHOP_TABS} active={tab} onChange={setTab} ariaLabel="주화 상점" size="md" fit className="px-1" />
      </Card>

      {tab === "shop" ? (
        <>
          <Card padding="md" className="space-y-3">
            <SectionHeading
              title="고정 상품"
              right={
                <Button
                  variant={data.refreshCost === 0 ? "primary" : "secondary"}
                  size="sm"
                  disabled={busy || data.coins < data.refreshCost}
                  onClick={() => void refresh()}
                >
                  {data.refreshCost === 0
                    ? "새로고침 무료"
                    : `새로고침 ${count(data.refreshCost)}주화`}
                </Button>
              }
            />
            <p className="text-xs tabular-nums text-zinc-500 dark:text-zinc-400">
              오늘 {data.refreshes + 1}번째 진열 · 내일 0시에 새로 찹니다
            </p>
            <div className={SHOP_PRODUCT_GRID_CLASS}>{data.fixed.map(tile)}</div>
          </Card>

          <Card padding="md" className="space-y-3">
            <SectionHeading title="오늘의 상품" />
            <div className={SHOP_PRODUCT_GRID_CLASS}>{data.random.map(tile)}</div>
          </Card>
        </>
      ) : (
        <Card padding="md" className="space-y-2">
          <SectionHeading
            title="이번 주"
            right={
              earn ? (
                <span className="text-xs tabular-nums text-zinc-500 dark:text-zinc-400">
                  참여 보상 {count(earn.participation)} / {count(WEEKLY_PARTICIPATION_MAX)}
                </span>
              ) : null
            }
          />
          {earn ? (
            <ul aria-label="이번 주 주화" className="divide-y divide-zinc-200 dark:divide-zinc-700">
              {earnRows.map((row) => (
                <li key={row.id} className="flex min-h-16 items-center gap-3 py-2.5">
                  <span
                    aria-hidden
                    className={`${ROW_THUMB_CLASS} relative block size-12 shrink-0 overflow-hidden rounded-lg ring-1 ring-zinc-200 dark:ring-zinc-700`}
                  >
                    <Image src={row.image} alt="" fill sizes="48px" className="object-cover" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold">{row.title}</span>
                    <span className="block break-keep text-xs tabular-nums text-zinc-500 dark:text-zinc-400">
                      {row.status}
                    </span>
                  </span>
                  <span className="shrink-0 text-right">
                    <span className="block text-sm font-bold tabular-nums text-amber-700 dark:text-amber-300">
                      {row.amount}
                    </span>
                    <span
                      className={`block text-xs ${
                        row.done
                          ? "text-emerald-600 dark:text-emerald-400"
                          : "text-zinc-500 dark:text-zinc-400"
                      }`}
                    >
                      {row.state}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <LoadErrorBanner onRetry={load} message="이번 주 주화를 불러오지 못했습니다." />
          )}
          <p className="border-t border-zinc-200 pt-3 text-xs text-zinc-500 dark:border-zinc-700 dark:text-zinc-400">
            순위 보너스는 참여 보상에 더해 월요일 정산 때 들어옵니다.{" "}
            {rankTierText(WEEKLY_RANK_BONUS.arena)}입니다. 길드 토벌전은 길드 순위로{" "}
            {WEEKLY_RANK_BONUS.raid.map((tier) => count(tier.coins)).join(", ")}입니다.
            {earn && earn.lastWeekRankBonus > 0
              ? ` 지난주 순위 보너스로 ${count(earn.lastWeekRankBonus)}주화가 들어왔습니다.`
              : ""}
          </p>
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              모자란 주화는 무슨 코인 상점에서도 살 수 있습니다.
            </p>
            <Button
              variant="ghost"
              size="sm"
              className="shrink-0 whitespace-nowrap"
              onClick={() => router.push("/settings/coin-shop")}
            >
              코인 상점
            </Button>
          </div>
        </Card>
      )}
    </PageShell>
  );
}
