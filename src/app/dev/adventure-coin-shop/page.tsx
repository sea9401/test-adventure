"use client";

import { useEffect, useState } from "react";
import {
  adventureCoinRefreshCost,
  adventureCoinSeasonTitleGood,
  adventureCoinShopDisplayKey,
  adventureCoinShopView,
  buyAdventureCoinGood,
  drawAdventureCoinRandomGoods,
  findAdventureCoinGood,
  refreshAdventureCoinShop,
  type AdventureCoinShopState,
} from "@/adventure/data/v2/adventureCoinShop";
import {
  EMPTY_WEEKLY_COIN_PROGRESS,
  weeklyCoinEarnRows,
} from "@/adventure/data/v2/adventureCoinWeekly";
import { AdventureCoinShopView } from "@/adventure/v2/AdventureCoinShopView";

// 주화 상점 화면 미리보기. /api/v2/adventure-coin-shop 요청을 이 페이지 안의 예시 상태로 응답한다.
//   구매와 새로고침은 실제 규칙 함수로 계산한다(서버 없이 이 탭 안에서만 바뀐다).
//   ?state=late  여러 번 사고 새로고침한 뒤의 화면
//   ?tab=earn    주화 얻는 곳 탭

const TITLE = adventureCoinSeasonTitleGood("s1", "season_pass_1");
const DAY = "2027-01-05";

type Sample = { coins: number; state: AdventureCoinShopState };

function sample(late: boolean): Sample {
  const random = drawAdventureCoinRandomGoods(() => 0.37);
  return late
    ? {
        coins: 680,
        state: {
          day: DAY,
          refreshes: 3,
          bought: { potion1: 1, potion5: 1, potion10: 1, scroll: 2, emblem1: 1, reroll: 1, [random[1]]: 1 },
          random,
          owned: { "title:s1": 1 },
          requests: [],
        },
      }
    : {
        coins: 3450,
        state: { day: DAY, refreshes: 0, bought: {}, random, owned: {}, requests: [] },
      };
}

const EARN = {
  weekId: "2027-01-04",
  earnedThisWeek: 550,
  participation: 450,
  passCoinsThisWeek: 100,
  lastWeekRankBonus: 0,
  rows: weeklyCoinEarnRows({
    ...EMPTY_WEEKLY_COIN_PROGRESS,
    raid: { value: 3, rank: 4 },
    arena: { value: 3, rank: 12 },
    tower: { value: 100, rank: 4, ticks: 1_203 },
  }),
};

let current: Sample = sample(false);
let installed = false;

function installMockFetch() {
  if (installed || typeof window === "undefined") return;
  installed = true;
  const realFetch = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (!url.includes("/api/v2/adventure-coin-shop")) return realFetch(input, init);
    const view = () => ({
      coins: current.coins,
      ...adventureCoinShopView(current.state, TITLE),
    });
    if (!init?.method || init.method === "GET") {
      return Response.json({
        ok: true,
        ...view(),
        earn: EARN,
        pass: { level: 12, xpToNext: 40, claimable: 0 },
      });
    }
    const body = JSON.parse(String(init.body)) as {
      action: "buy" | "refresh";
      goodId?: string;
      displayKey: string;
    };
    if (body.displayKey !== adventureCoinShopDisplayKey(current.state)) {
      return Response.json({ ok: false, error: "display_changed", ...view() }, { status: 409 });
    }
    if (body.action === "refresh") {
      const cost = adventureCoinRefreshCost(current.state.refreshes);
      if (current.coins < cost) {
        return Response.json({ ok: false, error: "insufficient_coins", coins: current.coins }, { status: 400 });
      }
      current = {
        coins: current.coins - cost,
        state: refreshAdventureCoinShop(current.state, Math.random),
      };
      return Response.json({ ok: true, ...view() });
    }
    const good = findAdventureCoinGood(body.goodId ?? "", TITLE);
    if (!good) return Response.json({ ok: false, error: "unknown_good" }, { status: 400 });
    const bought = buyAdventureCoinGood(current.state, good);
    if (!bought.ok) {
      return Response.json({ ok: false, error: bought.error, ...view() }, { status: 409 });
    }
    if (current.coins < good.price) {
      return Response.json({ ok: false, error: "insufficient_coins", coins: current.coins }, { status: 400 });
    }
    current = { coins: current.coins - good.price, state: bought.state };
    return Response.json({ ok: true, ...view(), granted: good.reward });
  };
}

export default function AdventureCoinShopPreview() {
  // 주소 옵션은 브라우저에서만 읽는다. 읽은 뒤에 화면을 그려 예시 상태가 처음부터 맞게 한다.
  const [ready, setReady] = useState<{ tab: "shop" | "earn" } | null>(null);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    current = sample(params.get("state") === "late");
    installMockFetch();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 주소 옵션을 읽은 뒤 한 번만 그린다
    setReady({ tab: params.get("tab") === "earn" ? "earn" : "shop" });
  }, []);
  return ready ? <AdventureCoinShopView initialTab={ready.tab} /> : null;
}
