// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PeddlerView } from "./PeddlerView";
import {
  PEDDLER_CARGO_FAVORITES_KEY,
  PEDDLER_DISPATCH_HOURS_STORAGE_KEY,
  type PeddlerPostResult,
  type PeddlerViewData,
} from "./peddlerClient";

vi.mock("@/components/ui/gameDialog", () => ({ confirmGameAction: vi.fn(async () => true) }));

const NOW = 1_800_000_000_000;
const HOUR = 60 * 60 * 1000;

function viewData(overrides: Partial<PeddlerViewData> = {}): PeddlerViewData {
  return {
    now: NOW,
    weekId: "2026-11-16",
    weekEndsAt: new Date(NOW + 5 * 24 * HOUR).toISOString(),
    unlocked: true,
    tokens: 120,
    tokenCarry: 0,
    totalRank: 3,
    routes: [
      {
        id: "river",
        name: "강나루 장터",
        unlocked: true,
        rank: 3,
        standingPoints: 40_000,
        nextRankAt: 56_000,
        capacity: 2_600,
        preferred: [
          { id: "farm:milk", name: "우유" },
          { id: "material:v2_coal", name: "석탄" },
        ],
        dispatch: null,
      },
      {
        id: "ridge",
        name: "산마루 광산촌",
        unlocked: true,
        rank: 0,
        standingPoints: 0,
        nextRankAt: 6_000,
        capacity: 2_000,
        preferred: [
          { id: "farm:wheat", name: "밀" },
          { id: "fish:catch_fresh", name: "신선한 어획물" },
        ],
        dispatch: { hours: 8, startedAt: NOW - 8 * HOUR, readyAt: NOW, points: 2_000, tokens: 14 },
      },
      {
        id: "harbor",
        name: "남쪽 항구",
        unlocked: false,
        rank: 0,
        standingPoints: 0,
        nextRankAt: 6_000,
        capacity: 2_000,
        preferred: [
          { id: "farm:egg", name: "달걀" },
          { id: "material:v2_iron_ore", name: "철광석" },
        ],
        dispatch: null,
      },
    ],
    cargo: [
      { id: "material:v2_iron_ore", group: "ore", name: "철광석", points: 2, held: 5_000 },
      { id: "farm:milk", group: "ranch", name: "우유", points: 40, held: 20 },
    ],
    shop: [
      { id: "master_alloy", name: "명장 합금", tokenCost: 30, weeklyLimit: 5, purchased: 4, unlock: null, locked: false,
        nextLimit: { weeklyLimit: 10, at: { kind: "total_rank", rank: 15 } } },
      { id: "compound_feed", name: "배합 사료 10개", tokenCost: 10, weeklyLimit: null, purchased: 0, unlock: null, locked: false, nextLimit: null },
      {
        id: "cut_gem_flawless",
        name: "완벽한 보석",
        tokenCost: 400,
        weeklyLimit: 3,
        purchased: 0,
        unlock: { routeId: "river", rank: 10 },
        locked: true,
        nextLimit: null,
      },
      {
        id: "mithril_shard",
        name: "미스릴 조각",
        tokenCost: 80,
        weeklyLimit: 2,
        purchased: 0,
        unlock: { routeId: "harbor", rank: 5 },
        locked: false,
        nextLimit: { weeklyLimit: 5, at: { kind: "route_rank", routeId: "harbor", rank: 7 } },
      },
    ],
    ...overrides,
  };
}

let posted: Record<string, unknown>[] = [];
let postResult: PeddlerPostResult;

function stubFetch(view: PeddlerViewData) {
  posted = [];
  postResult = { ok: true, view };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method === "POST") {
        posted.push(JSON.parse(String(init.body)));
        return { ok: true, json: async () => postResult };
      }
      return { ok: true, json: async () => ({ ok: true, ...view }) };
    }),
  );
}

describe("PeddlerView", () => {
  beforeEach(() => {
    vi.spyOn(Date, "now").mockReturnValue(NOW);
  });
  afterEach(() => {
    cleanup();
    localStorage.clear();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("교역로마다 교역 등급, 적재량, 우대 품목을 보여 준다", async () => {
    stubFetch(viewData());
    render(<PeddlerView onBack={() => {}} />);
    const river = await screen.findByRole("region", { name: "강나루 장터" });
    expect(within(river).getByText(/교역 3등급/)).toBeTruthy();
    expect(within(river).getByText(/적재량 2,600점/)).toBeTruthy();
    expect(within(river).getByText(/증표 \+9%/)).toBeTruthy();
    expect(within(river).getByText(/우유, 석탄/)).toBeTruthy();
    expect(within(river).getByText(/다음 등급까지 16,000점/)).toBeTruthy();
    expect(screen.getByText("120")).toBeTruthy();

    const harbor = screen.getByRole("region", { name: "남쪽 항구" });
    expect(within(harbor).getByText("교역 등급 합계 10에 열립니다.")).toBeTruthy();
    expect(within(harbor).queryByRole("button", { name: /짐 싣기/ })).toBeNull();
  });

  it("생활 레벨이 모자라면 조건을 알려 주고 교역로를 보여 주지 않는다", async () => {
    stubFetch(viewData({ unlocked: false }));
    render(<PeddlerView onBack={() => {}} />);
    expect(await screen.findByText(/Lv\.50/)).toBeTruthy();
    expect(screen.queryByRole("region", { name: "강나루 장터" })).toBeNull();
  });

  it("짐을 골라 출발하면 고른 품목과 시간을 보낸다", async () => {
    stubFetch(viewData());
    postResult = { ok: true, view: viewData(), dispatched: { routeId: "river", tokens: 21, readyAt: NOW + 12 * HOUR } };
    render(<PeddlerView onBack={() => {}} />);
    const river = await screen.findByRole("region", { name: "강나루 장터" });
    fireEvent.click(within(river).getByRole("button", { name: "짐 싣기" }));

    // 아무것도 싣지 않으면 출발할 수 없다.
    const depart = within(river).getByRole("button", { name: "출발" }) as HTMLButtonElement;
    expect(depart.disabled).toBe(true);

    fireEvent.change(within(river).getByLabelText("철광석 수량"), { target: { value: "500" } });
    fireEvent.click(within(river).getByRole("button", { name: "우유 최대" }));
    // 500×2 + 20×40 = 1,800점. 우유는 우대 품목이라 (1,800 + 400) × 14 ÷ 2,000 × 1.09(3등급) = 16.8
    expect(within(river).getByText(/1,800 \/ 2,600점/)).toBeTruthy();
    expect(within(river).getByText(/받을 증표 16개/)).toBeTruthy();

    fireEvent.click(within(river).getByRole("button", { name: "12시간" }));
    expect(within(river).getByText(/받을 증표 20개/)).toBeTruthy();
    fireEvent.click(depart);
    await waitFor(() => expect(posted).toHaveLength(1));
    expect(posted[0]).toEqual({
      action: "dispatch",
      routeId: "river",
      hours: 12,
      cargo: { "material:v2_iron_ore": 500, "farm:milk": 20 },
    });
    expect(await screen.findByText(/강나루 장터 출발/)).toBeTruthy();
  });

  it("고른 파견 시간을 기억해 다음에 열 때 그대로 쓴다", async () => {
    stubFetch(viewData());
    render(<PeddlerView onBack={() => {}} />);
    const river = await screen.findByRole("region", { name: "강나루 장터" });
    fireEvent.click(within(river).getByRole("button", { name: "짐 싣기" }));
    // 기억한 값이 없으면 8시간으로 시작한다.
    expect(within(river).getByRole("button", { name: "8시간" }).getAttribute("aria-pressed")).toBe("true");

    fireEvent.click(within(river).getByRole("button", { name: "4시간" }));
    fireEvent.click(within(river).getByRole("button", { name: "닫기" }));
    fireEvent.click(within(river).getByRole("button", { name: "짐 싣기" }));
    expect(within(river).getByRole("button", { name: "4시간" }).getAttribute("aria-pressed")).toBe("true");

    // 화면을 나갔다 들어와도 남는다.
    cleanup();
    render(<PeddlerView onBack={() => {}} />);
    const reopened = await screen.findByRole("region", { name: "강나루 장터" });
    fireEvent.click(within(reopened).getByRole("button", { name: "짐 싣기" }));
    expect(within(reopened).getByRole("button", { name: "4시간" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.change(within(reopened).getByLabelText("철광석 수량"), { target: { value: "500" } });
    fireEvent.click(within(reopened).getByRole("button", { name: "출발" }));
    await waitFor(() => expect(posted).toHaveLength(1));
    expect(posted[0]).toMatchObject({ action: "dispatch", routeId: "river", hours: 4 });
  });

  it("기억한 파견 시간이 고를 수 없는 값이면 8시간으로 시작한다", async () => {
    localStorage.setItem(PEDDLER_DISPATCH_HOURS_STORAGE_KEY, "6");
    stubFetch(viewData());
    render(<PeddlerView onBack={() => {}} />);
    const river = await screen.findByRole("region", { name: "강나루 장터" });
    fireEvent.click(within(river).getByRole("button", { name: "짐 싣기" }));
    expect(within(river).getByRole("button", { name: "8시간" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("짐 목록을 이름과 요리 품질로 좁혀도 고른 수량은 남는다", async () => {
    const data = viewData();
    data.cargo.push(
      { id: "dish:food2:rustic_bread:normal:o0:s0", group: "dish", name: "투박한 밀빵 (일반)", points: 200, held: 30 },
      { id: "dish:food2:rustic_bread:careful:o0:s0", group: "dish", name: "투박한 밀빵 (정성작)", points: 200, held: 4 },
      { id: "dish:food2:herb_soup:normal:o0:s0", group: "dish", name: "허브 수프 (일반)", points: 200, held: 2 },
    );
    stubFetch(data);
    render(<PeddlerView onBack={() => {}} />);
    const river = await screen.findByRole("region", { name: "강나루 장터" });
    fireEvent.click(within(river).getByRole("button", { name: "짐 싣기" }));
    fireEvent.change(within(river).getByLabelText("철광석 수량"), { target: { value: "100" } });

    fireEvent.change(within(river).getByLabelText("실을 품목 검색"), { target: { value: "밀빵" } });
    expect(within(river).queryByLabelText("철광석 수량")).toBeNull();
    expect(within(river).getByLabelText("투박한 밀빵 (일반) 수량")).toBeTruthy();
    expect(within(river).getByLabelText("투박한 밀빵 (정성작) 수량")).toBeTruthy();
    expect(within(river).queryByLabelText("허브 수프 (일반) 수량")).toBeNull();

    fireEvent.change(within(river).getByLabelText("요리 품질"), { target: { value: "normal" } });
    expect(within(river).queryByLabelText("투박한 밀빵 (정성작) 수량")).toBeNull();
    fireEvent.click(within(river).getByRole("button", { name: "투박한 밀빵 (일반) 최대" }));
    // 100×2 + 12×200 = 2,600점. 가려진 철광석도 적재에 그대로 들어간다.
    expect(within(river).getByText(/2,600 \/ 2,600점/)).toBeTruthy();

    fireEvent.change(within(river).getByLabelText("실을 품목 검색"), { target: { value: "없는 이름" } });
    expect(within(river).getByText("조건에 맞는 품목이 없습니다.")).toBeTruthy();
  });

  // 건의 #952 — 품질이 높은 요리는 적재 점수는 같고 증표를 더 받는다.
  it("정성작 이상 요리 줄에 증표 추가 비율을 적고 받을 증표에 반영한다", async () => {
    const data = viewData();
    data.cargo.push(
      { id: "dish:food2:rustic_bread:normal:o0:s0", group: "dish", name: "투박한 밀빵 (일반)", points: 200, held: 30 },
      { id: "dish:food2:rustic_bread:masterpiece:o0:s0", group: "dish", name: "투박한 밀빵 (걸작)", points: 200, held: 30 },
    );
    stubFetch(data);
    render(<PeddlerView onBack={() => {}} />);
    const river = await screen.findByRole("region", { name: "강나루 장터" });
    fireEvent.click(within(river).getByRole("button", { name: "짐 싣기" }));

    const row = (name: string) => within(river).getByLabelText(`${name} 수량`).closest("li")!;
    expect(row("투박한 밀빵 (걸작)").textContent).toContain("증표 +20%");
    expect(row("투박한 밀빵 (일반)").textContent).not.toContain("증표 +");
    expect(row("철광석").textContent).not.toContain("증표 +");

    // 200×10 = 2,000점, 8시간 14 × 1.09(3등급) = 15.3개. 걸작이면 그 1.2배인 18.3개.
    fireEvent.change(within(river).getByLabelText("투박한 밀빵 (일반) 수량"), { target: { value: "10" } });
    expect(within(river).getByText("받을 증표 15개")).toBeTruthy();
    fireEvent.change(within(river).getByLabelText("투박한 밀빵 (일반) 수량"), { target: { value: "0" } });
    fireEvent.change(within(river).getByLabelText("투박한 밀빵 (걸작) 수량"), { target: { value: "10" } });
    expect(within(river).getByText("받을 증표 18개")).toBeTruthy();
  });

  // 건의 #920 — 자주 싣는 품목을 별표로 목록 맨 위에 모은다.
  it("즐겨찾기한 품목을 목록 맨 위로 올리고 기기에 기억한다", async () => {
    localStorage.clear();
    const data = viewData();
    data.cargo.push(
      { id: "dish:food2:herb_soup:normal:o0:s0", group: "dish", name: "허브 수프 (일반)", points: 200, held: 2 },
    );
    stubFetch(data);
    render(<PeddlerView onBack={() => {}} />);
    const river = await screen.findByRole("region", { name: "강나루 장터" });
    fireEvent.click(within(river).getByRole("button", { name: "짐 싣기" }));
    const quantityLabels = () =>
      within(river)
        .getAllByRole("spinbutton")
        .map((input) => input.getAttribute("aria-label"));
    expect(quantityLabels().at(-1)).toBe("허브 수프 (일반) 수량");

    const star = within(river).getByRole("button", { name: "허브 수프 (일반) 즐겨찾기" });
    expect(star.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(star);

    expect(quantityLabels()[0]).toBe("허브 수프 (일반) 수량");
    expect(
      within(river).getByRole("button", { name: "허브 수프 (일반) 즐겨찾기" }).getAttribute("aria-pressed"),
    ).toBe("true");
    expect(JSON.parse(localStorage.getItem(PEDDLER_CARGO_FAVORITES_KEY) ?? "[]")).toEqual([
      "dish:food2:herb_soup:normal:o0:s0",
    ]);
  });

  it("요리 품질이 한 가지뿐이면 품질 선택을 보여 주지 않는다", async () => {
    const data = viewData();
    data.cargo.push({ id: "dish:food2:herb_soup:normal:o0:s0", group: "dish", name: "허브 수프 (일반)", points: 200, held: 2 });
    stubFetch(data);
    render(<PeddlerView onBack={() => {}} />);
    const river = await screen.findByRole("region", { name: "강나루 장터" });
    fireEvent.click(within(river).getByRole("button", { name: "짐 싣기" }));
    expect(within(river).getByLabelText("실을 품목 검색")).toBeTruthy();
    expect(within(river).queryByLabelText("요리 품질")).toBeNull();
  });

  it("적재량을 넘기면 출발할 수 없다", async () => {
    stubFetch(viewData());
    render(<PeddlerView onBack={() => {}} />);
    const river = await screen.findByRole("region", { name: "강나루 장터" });
    fireEvent.click(within(river).getByRole("button", { name: "짐 싣기" }));
    fireEvent.change(within(river).getByLabelText("철광석 수량"), { target: { value: "1400" } });
    expect(within(river).getByText(/2,800 \/ 2,600점/)).toBeTruthy();
    expect((within(river).getByRole("button", { name: "출발" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("증표 교환 줄에 한도가 느는 등급을 적고, 잠긴 품목에는 여는 등급만 적는다(건의 #1014)", async () => {
    stubFetch(viewData());
    render(<PeddlerView onBack={() => {}} />);
    fireEvent.click(await screen.findByRole("button", { name: "증표 교환" }));
    expect(screen.getByTestId("peddler-shop-master_alloy").textContent).toContain("교역 등급 합계 15부터 주 10개");
    expect(screen.getByTestId("peddler-shop-mithril_shard").textContent).toContain("남쪽 항구 교역 7등급부터 주 5개");
    expect(screen.getByTestId("peddler-shop-cut_gem_flawless").textContent).toContain("교역 10등급에 열립니다.");
    expect(screen.getByTestId("peddler-shop-compound_feed").textContent).not.toContain("부터");
  });

  it("도착한 수레를 받는다", async () => {
    stubFetch(viewData());
    postResult = {
      ok: true,
      view: viewData(),
      claimed: { routeId: "ridge", tokens: 14, points: 2_000, rankBefore: 0, rankAfter: 1, titleNames: [] },
    };
    render(<PeddlerView onBack={() => {}} />);
    const ridge = await screen.findByRole("region", { name: "산마루 광산촌" });
    fireEvent.click(within(ridge).getByRole("button", { name: "받기" }));
    await waitFor(() => expect(posted).toEqual([{ action: "claim", routeId: "ridge" }]));
    expect(await screen.findByText(/증표 \+14 · 교역 점수 \+2,000 · 교역 1등급/)).toBeTruthy();
  });

  it("파견 중인 수레는 남은 시간과 받을 증표를 보여 준다", async () => {
    const data = viewData();
    data.routes[1].dispatch = { hours: 8, startedAt: NOW - HOUR, readyAt: NOW + 7 * HOUR, points: 2_000, tokens: 14 };
    stubFetch(data);
    render(<PeddlerView onBack={() => {}} />);
    const ridge = await screen.findByRole("region", { name: "산마루 광산촌" });
    expect(within(ridge).getByText(/7시간 0분 남음/)).toBeTruthy();
    expect(within(ridge).getByText(/증표 14개/)).toBeTruthy();
    expect(within(ridge).queryByRole("button", { name: "받기" })).toBeNull();
  });

  it("교환 탭에서 증표로 품목을 바꾼다", async () => {
    stubFetch(viewData());
    postResult = { ok: true, view: viewData({ tokens: 90 }), bought: { id: "master_alloy", name: "명장 합금", quantity: 1 } };
    render(<PeddlerView onBack={() => {}} />);
    await screen.findByRole("region", { name: "강나루 장터" });
    fireEvent.click(screen.getByRole("button", { name: "증표 교환" }));
    const alloy = screen.getByTestId("peddler-shop-master_alloy");
    expect(within(alloy).getByText(/이번 주 4 \/ 5/)).toBeTruthy();
    fireEvent.click(within(alloy).getByRole("button", { name: "교환" }));
    await waitFor(() => expect(posted).toEqual([{ action: "buy", itemId: "master_alloy", quantity: 1 }]));
    expect(await screen.findByText("명장 합금 교환 완료")).toBeTruthy();

    const feed = screen.getByTestId("peddler-shop-compound_feed");
    fireEvent.change(within(feed).getByLabelText("배합 사료 10개 수량"), { target: { value: "3" } });
    fireEvent.click(within(feed).getByRole("button", { name: "교환" }));
    await waitFor(() => expect(posted[1]).toEqual({ action: "buy", itemId: "compound_feed", quantity: 3 }));
  });

  it("교역로 등급에 묶인 품목은 교역로별로 묶고, 등급이 모자라면 조건을 보여 주며 막는다(건의 #983)", async () => {
    stubFetch(viewData({ tokens: 1_000 }));
    render(<PeddlerView onBack={() => {}} />);
    await screen.findByRole("region", { name: "강나루 장터" });
    fireEvent.click(screen.getByRole("button", { name: "증표 교환" }));

    const river = screen.getByRole("group", { name: "강나루 장터" });
    expect(within(river).getByText("교역 3등급")).toBeTruthy();
    const flawless = within(river).getByTestId("peddler-shop-cut_gem_flawless");
    expect(within(flawless).getByText(/교역 10등급에 열립니다/)).toBeTruthy();
    expect((within(flawless).getByRole("button", { name: "교환" }) as HTMLButtonElement).disabled).toBe(true);

    const harbor = screen.getByRole("group", { name: "남쪽 항구" });
    const mithril = within(harbor).getByTestId("peddler-shop-mithril_shard");
    expect(within(mithril).queryByText(/열립니다/)).toBeNull();
    expect((within(mithril).getByRole("button", { name: "교환" }) as HTMLButtonElement).disabled).toBe(false);

    expect(screen.queryByRole("group", { name: "산마루 광산촌" })).toBeNull();
    expect(within(river).queryByTestId("peddler-shop-master_alloy")).toBeNull();
  });

  it("요청이 실패하면 이유를 보여 준다", async () => {
    stubFetch(viewData());
    postResult = { ok: false, error: "not_ready" };
    render(<PeddlerView onBack={() => {}} />);
    const ridge = await screen.findByRole("region", { name: "산마루 광산촌" });
    fireEvent.click(within(ridge).getByRole("button", { name: "받기" }));
    expect(await screen.findByText("수레가 아직 돌아오지 않았습니다.")).toBeTruthy();
  });
});
