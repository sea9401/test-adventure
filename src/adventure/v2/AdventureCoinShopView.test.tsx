// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ADVENTURE_COIN_FIXED_GOODS,
  ADVENTURE_COIN_RANDOM_POOL,
  adventureCoinSeasonTitleGood,
  adventureCoinShopView,
  type AdventureCoinShopResponse,
  type AdventureCoinShopState,
} from "@/adventure/data/v2/adventureCoinShop";
import {
  EMPTY_WEEKLY_COIN_PROGRESS,
  weeklyCoinEarnRows,
} from "@/adventure/data/v2/adventureCoinWeekly";

const mocks = vi.hoisted(() => ({
  confirm: vi.fn(async () => true),
  notify: vi.fn(),
  push: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mocks.push }),
}));
vi.mock("@/components/ui/gameDialog", () => ({
  confirmGameAction: mocks.confirm,
}));
vi.mock("./RewardToastProvider", () => ({
  useSystemToast: () => ({ notifySystem: mocks.notify }),
}));

import { AdventureCoinShopView } from "./AdventureCoinShopView";

const RANDOM = ADVENTURE_COIN_RANDOM_POOL.slice(0, 3).map((good) => good.id);
const TITLE = adventureCoinSeasonTitleGood("s1", "season_pass_1");

function response(
  patch: Partial<AdventureCoinShopState> = {},
  coins = 3450,
): AdventureCoinShopResponse {
  return {
    ok: true,
    coins,
    ...adventureCoinShopView(
      { day: "2027-01-05", refreshes: 0, bought: {}, random: RANDOM, owned: {}, requests: [], ...patch },
      TITLE,
    ),
    earn: {
      weekId: "2027-01-04",
      earnedThisWeek: 550,
      participation: 450,
      passCoinsThisWeek: 100,
      lastWeekRankBonus: 0,
      rows: weeklyCoinEarnRows({
        ...EMPTY_WEEKLY_COIN_PROGRESS,
        raid: { value: 3, rank: 4 },
        arena: { value: 3, rank: 12 },
        tower: { value: 52, rank: 14 },
      }),
    },
    pass: { level: 12, xpToNext: 40, claimable: 0 },
  };
}

type Call = { url: string; method: string; body: Record<string, unknown> | null };
const calls: Call[] = [];
let queue: { status: number; body: unknown }[] = [];

function reply(body: unknown, status = 200) {
  queue.push({ status, body });
}

const tile = (name: string) =>
  screen.getByRole("heading", { level: 3, name }).closest("button") as HTMLButtonElement;

beforeEach(() => {
  vi.clearAllMocks();
  mocks.confirm.mockResolvedValue(true);
  calls.length = 0;
  queue = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({
        url,
        method: init?.method ?? "GET",
        body: init?.body ? JSON.parse(String(init.body)) : null,
      });
      const next = queue.shift() ?? { status: 500, body: null };
      return {
        ok: next.status >= 200 && next.status < 300,
        status: next.status,
        json: async () => next.body,
      };
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("주화 상점 화면", () => {
  it("보유 주화와 이번 주 모은 주화, 진열을 보여 준다", async () => {
    reply(response());
    render(<AdventureCoinShopView />);

    expect(await screen.findByText("3,450")).toBeTruthy();
    expect(screen.getByText("이번 주 모은 주화").textContent).toContain("550");
    expect(
      screen.getAllByRole("heading", { level: 3 }).map((heading) => heading.textContent),
    ).toEqual([
      ...ADVENTURE_COIN_FIXED_GOODS.map((good) => good.name),
      "시즌 한정 칭호",
      ...ADVENTURE_COIN_RANDOM_POOL.slice(0, 3).map((good) => good.name),
    ]);
    expect(tile("마법부여서 1장").textContent).toContain("재고 2/2");
    expect(tile("마법부여서 1장").textContent).toContain("200주화");
    expect(tile("시즌 한정 칭호").textContent).toContain("계정당 1개");
    expect(screen.getByRole("button", { name: "새로고침 무료" })).toBeTruthy();
    expect(screen.getByText(/오늘 1번째 진열/)).toBeTruthy();
  });

  it("품절, 주화 부족, 보유 중을 칸마다 알려 주고 누를 수 없게 한다", async () => {
    reply(
      response(
        { refreshes: 2, bought: { scroll: 2, potion1: 1 }, owned: { "title:s1": 1 } },
        680,
      ),
    );
    render(<AdventureCoinShopView />);

    await screen.findByText("680");
    expect(tile("마법부여서 1장").textContent).toContain("품절");
    expect(tile("마법부여서 1장").disabled).toBe(true);
    expect(tile("시즌 한정 칭호").textContent).toContain("보유 중");
    expect(tile("시즌 한정 칭호").disabled).toBe(true);
    expect(tile("품질 재굴림권").textContent).toContain("주화 부족");
    expect(tile("품질 재굴림권").disabled).toBe(true);
    expect(tile("스태미나 회복약 5개").disabled).toBe(false);
    expect(screen.getByRole("button", { name: "새로고침 300주화" })).toBeTruthy();
    expect(screen.getByText(/오늘 3번째 진열/)).toBeTruthy();
  });

  it("확인한 뒤 구매를 보내고 돌아온 주화와 재고로 바꾼다", async () => {
    reply(response());
    render(<AdventureCoinShopView />);
    await screen.findByText("3,450");
    const after = response({ bought: { scroll: 1 } }, 3250);
    reply({ ...after, earn: undefined, pass: undefined });

    fireEvent.click(tile("마법부여서 1장"));

    await screen.findByText("3,250");
    expect(mocks.confirm).toHaveBeenCalledWith(
      expect.objectContaining({
        title: "마법부여서 1장",
        message: "200주화를 씁니다. 이 상품은 계정에 귀속됩니다.",
        confirmLabel: "구매",
      }),
    );
    expect(calls[1]).toMatchObject({
      url: "/api/v2/adventure-coin-shop",
      method: "POST",
      body: { action: "buy", goodId: "scroll", displayKey: "2027-01-05:0" },
    });
    expect(String(calls[1].body?.requestId)).toMatch(/^[A-Za-z0-9_-]{8,80}$/);
    expect(tile("마법부여서 1장").textContent).toContain("재고 1/2");
    // 구매 응답에는 이번 주 수입이 없다. 처음 받은 값을 그대로 둔다.
    expect(screen.getByText("이번 주 모은 주화").textContent).toContain("550");
    expect(mocks.notify).toHaveBeenCalledWith("✓ 마법부여서 1장 구매");
  });

  it("오늘의 상품은 거래할 수 있는 재료라고 알리고, 취소하면 보내지 않는다", async () => {
    reply(response());
    render(<AdventureCoinShopView />);
    await screen.findByText("3,450");
    mocks.confirm.mockResolvedValue(false);
    const good = ADVENTURE_COIN_RANDOM_POOL[0];

    fireEvent.click(tile(good.name));

    await waitFor(() => expect(mocks.confirm).toHaveBeenCalled());
    expect(mocks.confirm).toHaveBeenCalledWith(
      expect.objectContaining({
        message: `${good.price}주화를 씁니다. 일반 재료로 들어오며 거래할 수 있습니다.`,
      }),
    );
    expect(calls).toHaveLength(1);
  });

  it("진열이 바뀌었다는 답이 오면 새 진열로 바꾸고 알린다", async () => {
    reply(response());
    render(<AdventureCoinShopView />);
    await screen.findByText("3,450");
    const changed = response({ refreshes: 1 }, 3300);
    reply({ ...changed, ok: false, error: "display_changed", earn: undefined, pass: undefined }, 409);

    fireEvent.click(tile("마법부여서 1장"));

    await screen.findByText("3,300");
    expect(screen.getByRole("button", { name: "새로고침 150주화" })).toBeTruthy();
    expect(mocks.notify).toHaveBeenCalledWith(
      "✗ 진열이 바뀌었습니다. 다시 확인해 주세요",
    );
  });

  it("무료 새로고침은 바로 보내고, 주화를 쓰는 새로고침은 먼저 묻는다", async () => {
    reply(response());
    render(<AdventureCoinShopView />);
    await screen.findByText("3,450");
    reply({ ...response({ refreshes: 1 }), earn: undefined, pass: undefined });

    fireEvent.click(screen.getByRole("button", { name: "새로고침 무료" }));

    const paid = await screen.findByRole("button", { name: "새로고침 150주화" });
    expect(mocks.confirm).not.toHaveBeenCalled();
    expect(calls[1].body).toMatchObject({ action: "refresh", displayKey: "2027-01-05:0" });

    reply({ ...response({ refreshes: 2 }, 3300), earn: undefined, pass: undefined });
    fireEvent.click(paid);

    await screen.findByRole("button", { name: "새로고침 300주화" });
    expect(mocks.confirm).toHaveBeenCalledWith(
      expect.objectContaining({
        message: expect.stringContaining("150주화를 씁니다"),
        confirmLabel: "새로고침",
      }),
    );
    expect(calls[2].body).toMatchObject({ action: "refresh", displayKey: "2027-01-05:1" });
  });

  it("은신 모드에서 숨길 수 있게 상품과 얻는 곳의 그림에 모두 같은 표시를 단다", async () => {
    reply(response());
    const { container } = render(<AdventureCoinShopView />);
    await screen.findByText("3,450");
    const unmarked = () =>
      [...container.querySelectorAll("img")].filter((image) => !image.closest(".ui-row-thumb"));

    expect(container.querySelectorAll("img").length).toBeGreaterThan(1);
    expect(unmarked()).toEqual([]);

    fireEvent.click(screen.getByRole("tab", { name: "주화 얻는 곳" }));
    expect(container.querySelectorAll('li img').length).toBe(5);
    expect(unmarked()).toEqual([]);
  });

  it("주화 얻는 곳 탭은 시즌 패스와 주간 콘텐츠의 진행을 보여 준다", async () => {
    reply(response());
    render(<AdventureCoinShopView />);
    await screen.findByText("3,450");

    fireEvent.click(screen.getByRole("tab", { name: "주화 얻는 곳" }));

    expect(screen.getByText("참여 보상 450 / 1,000")).toBeTruthy();
    const rows = screen
      .getByRole("list", { name: "이번 주 주화" })
      .querySelectorAll("li");
    expect([...rows].map((row) => row.textContent)).toEqual([
      expect.stringContaining("시즌 패스"),
      expect.stringContaining("길드 토벌전"),
      expect.stringContaining("아레나"),
      expect.stringContaining("숙련의 탑"),
      expect.stringContaining("생활 축제"),
    ]);
    expect(rows[0].textContent).toContain("12단계 · 다음까지 경험치 40");
    expect(rows[0].textContent).toContain("이번 주 100 받음");
    expect(rows[1].textContent).toContain("200 / 250");
    expect(rows[3].textContent).toContain("250 / 250");
    expect(rows[3].textContent).toContain("참여 보상 다 채움");
    expect(screen.getByText(/1위 250, 2~3위 150, 4~10위 100/)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "코인 상점" }));
    expect(mocks.push).toHaveBeenCalledWith("/settings/coin-shop");
  });

  it("시즌 전에는 시즌 패스 줄을 그리지 않는다", async () => {
    reply({ ...response(), pass: null });
    render(<AdventureCoinShopView />);
    await screen.findByText("3,450");

    fireEvent.click(screen.getByRole("tab", { name: "주화 얻는 곳" }));

    expect(
      screen.getByRole("list", { name: "이번 주 주화" }).querySelectorAll("li"),
    ).toHaveLength(4);
  });

  it("불러오지 못하면 다시 시도할 수 있다", async () => {
    reply(null, 500);
    render(<AdventureCoinShopView />);

    const retry = await screen.findByRole("button", { name: "다시 시도" });
    reply(response());
    fireEvent.click(retry);

    expect(await screen.findByText("3,450")).toBeTruthy();
  });
});
