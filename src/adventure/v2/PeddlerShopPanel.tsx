"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { SURFACE_CARD } from "@/components/ui/surfaces";
import { peddlerRankConditionText, type PeddlerRouteView, type PeddlerShopView } from "./peddlerClient";
import { PEDDLER_SHOP_QUANTITY_LIMIT } from "./peddlerRules";

function formatNumber(value: number): string {
  return value.toLocaleString("ko-KR");
}

type ShopRowProps = {
  item: PeddlerShopView;
  tokens: number;
  quantity: number | undefined;
  busy: boolean;
  onQuantity: (quantity: number) => void;
  onBuy: (quantity: number) => void;
};

function ShopRow({ item, tokens, quantity: picked, busy, onQuantity, onBuy }: ShopRowProps) {
  const remaining = item.weeklyLimit === null ? PEDDLER_SHOP_QUANTITY_LIMIT : item.weeklyLimit - item.purchased;
  const affordable = Math.max(0, Math.min(remaining, PEDDLER_SHOP_QUANTITY_LIMIT, Math.floor(tokens / item.tokenCost)));
  const max = item.locked ? 0 : affordable;
  const quantity = Math.max(1, Math.min(picked ?? 1, Math.max(1, max)));
  return (
    <li data-testid={`peddler-shop-${item.id}`} className="flex items-center gap-2 py-2.5">
      <div className="min-w-0 flex-1">
        <p
          className={`truncate font-semibold ${
            item.locked ? "text-zinc-500 dark:text-zinc-400" : "text-zinc-900 dark:text-zinc-100"
          }`}
        >
          {item.name}
        </p>
        <p className="text-xs tabular-nums text-zinc-600 dark:text-zinc-300">
          증표 {formatNumber(item.tokenCost)}개
          {item.weeklyLimit === null ? "" : ` · 이번 주 ${item.purchased} / ${item.weeklyLimit}`}
        </p>
        {item.locked && item.unlock ? (
          <p className="text-xs text-zinc-500 dark:text-zinc-400">교역 {item.unlock.rank}등급에 열립니다.</p>
        ) : item.nextLimit ? (
          <p className="text-xs tabular-nums text-zinc-500 dark:text-zinc-400">
            {`${peddlerRankConditionText(item.nextLimit.at)}부터 주 ${item.nextLimit.weeklyLimit}개`}
          </p>
        ) : null}
      </div>
      <input
        type="number"
        inputMode="numeric"
        min={1}
        max={Math.max(1, max)}
        aria-label={`${item.name} 수량`}
        value={quantity}
        disabled={max < 1}
        onChange={(event) => onQuantity(Math.floor(Number(event.target.value)) || 1)}
        className="min-h-10 w-16 shrink-0 rounded-md border border-zinc-300 bg-white px-2 text-right text-sm tabular-nums text-zinc-900 disabled:text-zinc-400 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:disabled:text-zinc-600"
      />
      <Button className="min-h-10 shrink-0" disabled={max < 1} loading={busy} onClick={() => onBuy(quantity)}>
        교환
      </Button>
    </li>
  );
}

// 행상 증표 교환. 한도가 있는 품목은 이번 주에 바꾼 수량을 함께 보여 준다.
// 교역로 등급에 묶인 품목은 교역로별로 모으고, 등급이 모자라면 여는 등급을 보여 준다.
export function PeddlerShopPanel({
  items,
  routes,
  tokens,
  busyKey,
  onBuy,
}: {
  items: readonly PeddlerShopView[];
  routes: readonly Pick<PeddlerRouteView, "id" | "name" | "rank">[];
  tokens: number;
  busyKey: string | null;
  onBuy: (item: PeddlerShopView, quantity: number) => void;
}) {
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const row = (item: PeddlerShopView) => (
    <ShopRow
      key={item.id}
      item={item}
      tokens={tokens}
      quantity={quantities[item.id]}
      busy={busyKey === `shop:${item.id}`}
      onQuantity={(quantity) => setQuantities((current) => ({ ...current, [item.id]: quantity }))}
      onBuy={(quantity) => onBuy(item, quantity)}
    />
  );
  const listClass = "divide-y divide-zinc-200 dark:divide-zinc-800";
  const routeGroups = routes
    .map((route) => ({ route, items: items.filter((item) => item.unlock?.routeId === route.id) }))
    .filter((group) => group.items.length > 0);

  return (
    <section className={`${SURFACE_CARD} p-3`}>
      <SectionHeading title="증표 교환" />
      <ul className={`mt-2 ${listClass}`}>{items.filter((item) => !item.unlock).map(row)}</ul>
      {routeGroups.map(({ route, items: routeItems }) => {
        const headingId = `peddler-shop-route-${route.id}`;
        return (
          <div
            key={route.id}
            role="group"
            aria-labelledby={headingId}
            className="mt-2 border-t border-zinc-200 pt-3 dark:border-zinc-800"
          >
            <div className="flex items-baseline justify-between gap-2">
              <h3 id={headingId} className="text-xs font-semibold text-zinc-500 dark:text-zinc-400">
                {route.name}
              </h3>
              <p className="text-xs tabular-nums text-zinc-600 dark:text-zinc-300">교역 {route.rank}등급</p>
            </div>
            <ul className={listClass}>{routeItems.map(row)}</ul>
          </div>
        );
      })}
    </section>
  );
}
