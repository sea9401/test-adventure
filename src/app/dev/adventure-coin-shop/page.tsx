"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { PageShell } from "@/components/ui/PageShell";
import { SectionHeading } from "@/components/ui/SectionHeading";
import {
  SHOP_PRODUCT_GRID_CLASS,
  ShopProductArt,
  ShopProductTile,
} from "@/components/ui/ShopProductTile";
import { SubViewHeader } from "@/components/ui/SubViewHeader";
import { TabBar } from "@/components/ui/TabBar";
import { confirmGameAction } from "@/components/ui/gameDialog";

// 주화 상점 화면 시안. 서버 없이 이 페이지 안의 예시 상태로만 동작한다.
//   설계: docs/superpowers/specs/2026-12-13-season-pass-currency-shop-design.md (값은 전부 잠정)
//   ?state=late  여러 번 사고 새로고침한 뒤의 화면
//   ?tab=earn    주화 얻는 곳 탭
//   ?view=coin   무슨 코인 상점에 더해질 상품(&coinTab=coins 면 모험 주화 탭)

const ART = (name: string) => `/images/items/cash/${name}.svg`;

type Good = { id: string; name: string; price: number; stock: number; art: string; limitNote?: string; tradeable?: boolean };

const FIXED: Good[] = [
  { id: "potion1", name: "스태미나 회복약 1개", price: 50, stock: 1, art: ART("stamina_potion") },
  { id: "potion5", name: "스태미나 회복약 5개", price: 250, stock: 1, art: ART("stamina_potion") },
  { id: "potion10", name: "스태미나 회복약 10개", price: 500, stock: 1, art: ART("stamina_potion") },
  { id: "scroll", name: "마법부여서 1장", price: 200, stock: 2, art: ART("enchant_scroll") },
  { id: "emblem1", name: "문장 상자 1개", price: 150, stock: 2, art: ART("emblem_box") },
  { id: "emblem5", name: "문장 상자 5개", price: 750, stock: 1, art: ART("emblem_box") },
  { id: "cert", name: "숙련 증서 100개", price: 250, stock: 2, art: ART("mastery_certificate") },
  { id: "reset", name: "수행 초기화 물약", price: 150, stock: 1, art: ART("cultivation_reset_potion") },
  { id: "coop", name: "협동 주화 50개", price: 100, stock: 1, art: ART("coop_coin") },
  { id: "rune", name: "룬 조각 10개", price: 200, stock: 2, art: ART("rune_fragment") },
  { id: "reroll", name: "품질 재굴림권", price: 2000, stock: 1, art: ART("quality_reroll_ticket") },
  // 늘 파는 품목은 따로 칸을 두지 않고 고정 상품에 같이 놓는다. 계정당 한도라 새로고침해도 다시 차지 않는다.
  { id: "title", name: "시즌 한정 칭호", price: 1000, stock: 1, art: ART("season_title"), limitNote: "계정당 1개" },
];

// 오늘의 상품은 일반 재료 그대로 준다. 거래할 수 있다. 후보는 무리 특화 재료 12종, 우두머리 핵, 보스 소환서다.
const RANDOM: Good[] = [
  { id: "core", name: "우두머리 핵 10개", price: 100, stock: 1, art: ART("unexplored_boss_core"), tradeable: true },
  { id: "summon", name: "보스 소환서 20장", price: 40, stock: 1, art: ART("boss_summon_scroll"), tradeable: true },
  { id: "groupmat", name: "강화 철편 10개", price: 50, stock: 1, art: ART("unexplored_group_material"), tradeable: true },
];

// 무슨 코인 상점에서 파는 것(개명 허가증·프로필 이미지 변경권·꾸미기 상자)은 넣지 않는다.

const REFRESH_COSTS = [0, 150, 300, 600];
function refreshCost(used: number): number {
  return REFRESH_COSTS[Math.min(used, REFRESH_COSTS.length - 1)];
}

const count = (n: number) => n.toLocaleString("ko-KR");

type ShopState = {
  coins: number;
  refreshes: number;
  bought: Record<string, number>;
};

const START: ShopState = { coins: 3450, refreshes: 0, bought: {} };
const LATE: ShopState = {
  coins: 680,
  refreshes: 3,
  bought: { potion1: 1, potion5: 1, potion10: 1, scroll: 2, emblem1: 1, reroll: 1, summon: 1, title: 1 },
};

type ShopTab = "shop" | "earn";
const SHOP_TABS: { key: ShopTab; label: string }[] = [
  { key: "shop", label: "상품" },
  { key: "earn", label: "주화 얻는 곳" },
];

// 이번 주 주화 수입. 콘텐츠마다 참여 보상 두 단계(200, 250)가 있고 순위 보너스는 따로 더해진다.
const EARN_ROWS: {
  id: string;
  image: string;
  title: string;
  status: string;
  amount: string;
  state: string;
  done: boolean;
}[] = [
  { id: "pass", image: "/images/ui/townhall.webp", title: "시즌 패스", status: "12단계 · 다음까지 경험치 40", amount: "단계마다 50", state: "이번 주 100 받음", done: true },
  { id: "raid", image: "/images/ui/guild.webp", title: "길드 토벌전", status: "공격 3회 · 길드 4위", amount: "200 / 250", state: "2회 더 공격하면 +50", done: false },
  { id: "arena", image: "/images/ui/arena.webp", title: "아레나", status: "랭크전 3판 · 12위", amount: "0 / 250", state: "5판에 200, 20판에 250", done: false },
  { id: "tower", image: "/images/ui/masterytower.webp", title: "숙련의 탑", status: "이번 주 최고 52층 · 14위", amount: "250 / 250", state: "참여 보상 다 채움", done: true },
  { id: "festival", image: "/images/ui/farm.webp", title: "생활 축제", status: "납품 0회", amount: "0 / 250", state: "1회에 200, 10회에 250", done: false },
];

export default function AdventureCoinShopMock() {
  const [state, setState] = useState<ShopState>(START);
  const [tab, setTab] = useState<ShopTab>("shop");
  const [view, setView] = useState<"shop" | "coin">("shop");
  useEffect(() => {
    // 캡처용 주소 옵션.
    const params = new URLSearchParams(window.location.search);
    if (params.get("state") === "late") setState(LATE);
    if (params.get("tab") === "earn") setTab("earn");
    if (params.get("view") === "coin") setView("coin");
  }, []);

  if (view === "coin") return <CoinShopAdditions />;

  const cost = refreshCost(state.refreshes);

  const buy = async (good: Good) => {
    const ok = await confirmGameAction({
      title: good.name,
      message: good.tradeable
        ? `${count(good.price)}주화를 씁니다. 일반 재료로 들어오며 거래할 수 있습니다.`
        : `${count(good.price)}주화를 씁니다. 이 상품은 계정에 귀속됩니다.`,
      confirmLabel: "구매",
    });
    if (!ok) return;
    setState((s) => {
      const left = good.stock - (s.bought[good.id] ?? 0);
      if (left <= 0 || s.coins < good.price) return s;
      return {
        ...s,
        coins: s.coins - good.price,
        bought: { ...s.bought, [good.id]: (s.bought[good.id] ?? 0) + 1 },
      };
    });
  };

  const refresh = () =>
    setState((s) => {
      const price = refreshCost(s.refreshes);
      if (s.coins < price) return s;
      // 새로고침은 진열 재고만 다시 채운다. 계정당 한도(칭호)는 그대로 둔다.
      const kept: Record<string, number> = s.bought.title ? { title: s.bought.title } : {};
      return { ...s, coins: s.coins - price, refreshes: s.refreshes + 1, bought: kept };
    });

  const tile = (good: Good) => {
    const left = good.stock - (state.bought[good.id] ?? 0);
    const soldOut = left <= 0;
    const short = !soldOut && state.coins < good.price;
    const caption = soldOut ? (
      good.limitNote ? "보유 중" : "품절"
    ) : short ? (
      <span className="text-rose-600 dark:text-rose-400">주화 부족</span>
    ) : Number.isFinite(good.stock) ? (
      (good.limitNote ?? `재고 ${left}/${good.stock}`)
    ) : null;
    return (
      <ShopProductTile
        key={good.id}
        art={<ShopProductArt src={good.art} />}
        name={good.name}
        caption={caption}
        price={`${count(good.price)}주화`}
        muted={soldOut}
        disabled={soldOut || short}
        onClick={() => void buy(good)}
      />
    );
  };

  return (
    <PageShell spacing="normal">
      <SubViewHeader
        title="주화 상점"
        onBack={() => {}}
        help={
          <ul className="list-disc space-y-1 pl-5">
            <li>모험 주화는 시즌 패스와 길드 토벌전, 아레나, 숙련의 탑, 생활 축제의 주간 보상으로 얻습니다. 콘텐츠마다 참여하면 200, 꾸준히 하면 250을 받습니다. 순위 보너스는 참여 보상에 따로 더해집니다.</li>
            <li>진열은 매일 0시에 새로 찹니다. 그날 첫 새로고침은 무료이고, 이후 150, 300, 600주화가 듭니다. 600주화부터는 값이 더 오르지 않습니다.</li>
            <li>새로고침하면 고정 상품 재고가 다시 차고 오늘의 상품이 새로 뽑힙니다.</li>
            <li>주화와 고정 상품은 계정에 귀속됩니다. 거래소와 선물, 길드 창고에 올릴 수 없습니다.</li>
            <li>오늘의 상품으로 나오는 재료는 일반 재료라 거래할 수 있습니다.</li>
          </ul>
        }
      />

      <Card padding="none" className="overflow-hidden">
        <div className="flex items-center justify-between gap-3 px-4 pb-3 pt-4">
          <div className="flex min-w-0 items-center gap-3">
            <ShopProductArt src={ART("adventure_coin")} size={48} />
            <div className="min-w-0">
              <p className="text-xs text-zinc-500 dark:text-zinc-400">보유 주화</p>
              <p className="text-xl font-bold tabular-nums">{count(state.coins)}</p>
            </div>
          </div>
          <p className="text-right text-xs text-zinc-500 dark:text-zinc-400">
            이번 주 모은 주화
            <span className="block text-sm font-semibold tabular-nums text-zinc-900 dark:text-zinc-100">
              550
            </span>
          </p>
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
                  variant={cost === 0 ? "primary" : "secondary"}
                  size="sm"
                  disabled={state.coins < cost}
                  onClick={refresh}
                >
                  {cost === 0 ? "새로고침 무료" : `새로고침 ${count(cost)}주화`}
                </Button>
              }
            />
            <p className="text-xs tabular-nums text-zinc-500 dark:text-zinc-400">
              오늘 {state.refreshes + 1}번째 진열 · 내일 0시에 새로 찹니다
            </p>
            <div className={SHOP_PRODUCT_GRID_CLASS}>{FIXED.map(tile)}</div>
          </Card>

          <Card padding="md" className="space-y-3">
            <SectionHeading title="오늘의 상품" />
            <div className={SHOP_PRODUCT_GRID_CLASS}>{RANDOM.map(tile)}</div>
          </Card>

        </>
      ) : (
        <Card padding="md" className="space-y-2">
          <SectionHeading
            title="이번 주"
            right={
              <span className="text-xs tabular-nums text-zinc-500 dark:text-zinc-400">
                참여 보상 450 / 1,000
              </span>
            }
          />
          <ul aria-label="이번 주 주화" className="divide-y divide-zinc-200 dark:divide-zinc-700">
            {EARN_ROWS.map((row) => (
              <li key={row.id} className="grid min-h-16 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 py-2.5">
                <span
                  aria-hidden
                  className="relative block size-12 shrink-0 overflow-hidden rounded-lg ring-1 ring-zinc-200 dark:ring-zinc-700"
                >
                  <Image src={row.image} alt="" fill sizes="48px" className="object-cover" />
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold">{row.title}</span>
                  <span className="block truncate text-xs tabular-nums text-zinc-500 dark:text-zinc-400">
                    {row.status}
                  </span>
                </span>
                <span className="text-right">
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
          <p className="border-t border-zinc-200 pt-3 text-xs text-zinc-500 dark:border-zinc-700 dark:text-zinc-400">
            순위 보너스는 참여 보상에 더해 월요일 정산 때 들어옵니다. 1위 250, 2~3위 150, 4~10위 100입니다. 길드 토벌전은 길드 순위로 150, 100, 50입니다.
          </p>
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              모자란 주화는 무슨 코인 상점에서도 살 수 있습니다.
            </p>
            <Button variant="ghost" size="sm" className="shrink-0 whitespace-nowrap" onClick={() => {}}>
              코인 상점
            </Button>
          </div>
        </Card>
      )}
    </PageShell>
  );
}

// 무슨 코인 상점에 더해질 상품. 실제 코인 상점과 같은 머리와 상품 칸으로 그린다.
//   시즌 패스 프리미엄은 모험 지원 탭에 넣고, 주화 상품은 새 모험 주화 탭에 둔다(오너 결정 12-13).
type CoinTab = "support" | "cosmetic" | "profile" | "coins";
const COIN_TABS: { key: CoinTab; label: string }[] = [
  { key: "support", label: "모험 지원" },
  { key: "cosmetic", label: "꾸미기" },
  { key: "profile", label: "프로필·계정" },
  { key: "coins", label: "모험 주화" },
];
type CoinProduct = { id: string; name: string; caption?: string; price: number; art: string };
const COIN_PRODUCTS: Partial<Record<CoinTab, CoinProduct[]>> = {
  support: [
    { id: "premium", name: "월간 모험 지원권 프리미엄 (30일)", price: 2000, art: ART("adventure_support_premium_30d") },
    { id: "support", name: "월간 모험 지원권 (30일)", price: 700, art: ART("adventure_support_30d") },
    { id: "pass", name: "시즌 패스 프리미엄", caption: "시즌당 1회", price: 2500, art: ART("season_pass_premium") },
    { id: "potions", name: "월간 스태미나 회복약 세트", caption: "이번 달 1/3회 구매", price: 300, art: ART("monthly_stamina_potion_bundle") },
    { id: "leap", name: "성장 도약 패키지", caption: "계정당 평생 1회", price: 800, art: ART("growth_leap_package") },
  ],
  coins: [
    { id: "c500", name: "모험 주화 500", price: 500, art: ART("adventure_coin") },
    { id: "c1000", name: "모험 주화 1,000", price: 1000, art: ART("adventure_coin") },
    { id: "c3000", name: "모험 주화 3,000", price: 3000, art: ART("adventure_coin") },
    { id: "c5000", name: "모험 주화 5,000", price: 5000, art: ART("adventure_coin") },
  ],
};

function CoinShopAdditions() {
  const [tab, setTab] = useState<CoinTab>("support");
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("coinTab") === "coins") setTab("coins");
  }, []);
  return (
    <PageShell spacing="loose">
      <Card padding="md">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-lg font-bold">무슨 코인 상점</h1>
            <p className="text-sm font-semibold tabular-nums text-amber-700 dark:text-amber-300">
              무슨 코인 3,200개
            </p>
          </div>
          <Button variant="primary" size="md">
            충전
          </Button>
        </div>
      </Card>
      <Card padding="none" className="overflow-hidden">
        <TabBar tabs={COIN_TABS} active={tab} onChange={setTab} ariaLabel="상품 종류" size="md" fit scrollable className="px-1" />
        <div className={`${SHOP_PRODUCT_GRID_CLASS} p-3 sm:p-4`}>
          {(COIN_PRODUCTS[tab] ?? []).map((product) => (
            <ShopProductTile
              key={product.id}
              art={<ShopProductArt src={product.art} />}
              name={product.name}
              caption={product.caption}
              price={`${count(product.price)}코인`}
              onClick={() => {}}
            />
          ))}
        </div>
      </Card>
    </PageShell>
  );
}
