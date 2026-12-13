// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  seasonPassSeasonById,
  seasonPassView,
  type SeasonPassProgress,
  type SeasonPassResponse,
} from "@/adventure/data/v2/seasonPass";

const mocks = vi.hoisted(() => ({ notify: vi.fn(), push: vi.fn() }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mocks.push }),
}));
vi.mock("./RewardToastProvider", () => ({
  useSystemToast: () => ({ notifySystem: mocks.notify }),
}));

import { SeasonPassView } from "./SeasonPassView";

const SEASON = seasonPassSeasonById("s1")!;
// 시즌 1의 20일째 낮. 남은 날은 37일이다.
const NOW = SEASON.startsAt + 19 * 86_400_000 + 12 * 3_600_000;

function progress(patch: Partial<SeasonPassProgress> = {}): SeasonPassProgress {
  return {
    seasonId: "s1",
    xp: 1260,
    premium: false,
    newbie: false,
    claimed: { basic: 10, premium: 0, newbie: 0 },
    credited: { daily: null, weekly: null },
    ...patch,
  };
}

function response(patch: Partial<SeasonPassProgress> = {}, coins = 3450): SeasonPassResponse {
  return { ok: true, coins, ...seasonPassView({ seasons: [progress(patch)] }, NOW) };
}

type Call = { url: string; method: string };
const calls: Call[] = [];
let queue: { status: number; body: unknown }[] = [];
const reply = (body: unknown, status = 200) => queue.push({ status, body });

const levelRow = (level: number) =>
  screen.getByRole("rowheader", { name: `${level}단계` }).closest("tr") as HTMLTableRowElement;

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  calls.length = 0;
  queue = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url, method: init?.method ?? "GET" });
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
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("시즌 패스 화면", () => {
  it("단계와 다음 단계까지 경험치, 남은 날을 보여 준다", async () => {
    reply(response());
    render(<SeasonPassView />);

    expect(await screen.findByText("12단계")).toBeTruthy();
    expect(screen.getByText("시즌 1 · 종료까지 44일")).toBeTruthy();
    // 경험치를 얻는 법은 도움말에만 둔다.
    expect(screen.getByText("경험치 60 / 100")).toBeTruthy();
    expect(
      screen.getByRole("progressbar", { name: "다음 단계까지 경험치" }).getAttribute("aria-valuenow"),
    ).toBe("60");
    expect(calls[0]).toEqual({ url: "/api/v2/season-pass", method: "GET" });
  });

  it("받을 것이 있으면 모두 받기가 켜지고 개수를 알려 준다", async () => {
    reply(response());
    render(<SeasonPassView />);

    const button = (await screen.findByRole("button", { name: "모두 받기 2" })) as HTMLButtonElement;
    expect(button.disabled).toBe(false);
  });

  it("받을 것이 없으면 모두 받기가 꺼진다", async () => {
    reply(response({ claimed: { basic: 12, premium: 0, newbie: 0 } }));
    render(<SeasonPassView />);

    const button = (await screen.findByRole("button", { name: "모두 받기" })) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
  });

  it("프리미엄이 없으면 코인 상점으로 가는 길을 보여 준다", async () => {
    reply(response());
    render(<SeasonPassView />);

    fireEvent.click(await screen.findByRole("button", { name: "프리미엄 패스 2,500코인" }));

    expect(mocks.push).toHaveBeenCalledWith("/settings/coin-shop");
    expect(screen.queryByText("프리미엄 패스 이용 중")).toBeNull();
  });

  it("프리미엄이 있으면 구매 길 대신 이용 중이라고 알린다", async () => {
    reply(response({ premium: true }));
    render(<SeasonPassView />);

    expect(await screen.findByText("프리미엄 패스 이용 중")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /프리미엄 패스/ })).toBeNull();
    // 기본 2단계 + 프리미엄 12단계
    expect(screen.getByRole("button", { name: "모두 받기 14" })).toBeTruthy();
  });

  it("단계마다 기본 줄과 프리미엄 줄의 아이템을 한 줄씩 적고, 받은 것과 받을 것을 구분한다", async () => {
    reply(response());
    render(<SeasonPassView />);
    await screen.findByText("12단계");

    // 지금 단계가 있는 구간(1~25)을 먼저 연다.
    expect(screen.getAllByRole("rowheader")).toHaveLength(25);
    // 주화는 단계마다 같으니 열 머리에 한 번만 적는다.
    const heads = screen.getAllByRole("columnheader").map((head) => head.textContent);
    expect(heads).toEqual(["단계", "기본단계마다 주화 20", "프리미엄단계마다 주화 50"]);

    const first = within(levelRow(1)).getAllByRole("cell");
    expect(first[0].textContent).toBe("✓ 마법부여서 1장");
    expect(first[0].getAttribute("data-state")).toBe("claimed");
    expect(first[1].textContent).toBe("마법부여서 1장월간 모험 지원 7일");
    expect(first[1].getAttribute("data-state")).toBe("locked");
    // 패스 보상은 모두 귀속이라 표에서는 이름만 적는다.
    expect(within(levelRow(2)).getAllByRole("cell")[0].textContent).toBe("✓ 스태미나 회복약 3개");

    expect(within(levelRow(11)).getAllByRole("cell")[0].getAttribute("data-state")).toBe("claimable");
    expect(within(levelRow(13)).getAllByRole("cell")[0].getAttribute("data-state")).toBe("upcoming");
    expect(within(levelRow(25)).getAllByRole("cell")[1].textContent).toBe("품질 재굴림권 1장");
  });

  it("주화만 주는 구간은 단계를 늘어놓지 않고 줄마다 한 줄로 요약한다", async () => {
    reply(response({ xp: 5360, premium: true, claimed: { basic: 51, premium: 50, newbie: 0 } }));
    render(<SeasonPassView />);
    await screen.findByText("53단계");

    // 지금 단계가 있는 구간(51~75)이 먼저 열린다.
    expect(screen.queryByRole("table")).toBeNull();
    const basic = screen.getByText("기본").closest("li")!;
    expect(basic.textContent).toContain("단계마다 주화 40");
    expect(basic.textContent).toContain("1 / 25단계 받음");
    expect(basic.textContent).toContain("2단계 받을 수 있음");
    const premium = screen.getByText("프리미엄").closest("li")!;
    expect(premium.textContent).toContain("단계마다 주화 100");
    expect(premium.textContent).toContain("0 / 25단계 받음");
    expect(premium.textContent).toContain("3단계 받을 수 있음");
  });

  it("구간을 바꾸면 그 구간의 단계를 보여 준다", async () => {
    reply(response());
    render(<SeasonPassView />);
    await screen.findByText("12단계");

    fireEvent.click(screen.getByRole("button", { name: "26~50" }));

    expect(screen.getAllByRole("rowheader")).toHaveLength(25);
    expect(within(levelRow(26)).getAllByRole("cell")[1].textContent).toBe(
      "마법부여서 1장월간 모험 지원 7일",
    );

    fireEvent.click(screen.getByRole("button", { name: "51~75" }));

    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.getByText("기본").closest("li")!.textContent).toContain("0 / 25단계 받음");
  });

  it("모두 받기를 누르면 받은 것을 알리고 화면을 바꾼다", async () => {
    reply(response());
    render(<SeasonPassView />);
    const button = await screen.findByRole("button", { name: "모두 받기 2" });
    reply({
      ...response({ claimed: { basic: 12, premium: 0, newbie: 0 } }, 3550),
      granted: {
        coins: 40,
        items: [
          { kind: "cash_item", itemId: "enchant_scroll", count: 1 },
          { kind: "bound_stamina_potion", count: 3 },
        ],
      },
    });

    fireEvent.click(button);

    expect(
      ((await screen.findByRole("button", { name: "모두 받기" })) as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(calls[1]).toEqual({ url: "/api/v2/season-pass/claim", method: "POST" });
    expect(mocks.notify).toHaveBeenCalledWith(
      "✓ 주화 40, 마법부여서 1장, 귀속 스태미나 회복약 3개 받음",
    );
    expect(within(levelRow(12)).getAllByRole("cell")[0].getAttribute("data-state")).toBe("claimed");
  });

  it("신규 모험가 줄이 있는 계정에는 그 줄의 보상과 받은 단계를 따로 보여 준다", async () => {
    reply(response({ newbie: true, claimed: { basic: 10, premium: 0, newbie: 10 } }));
    render(<SeasonPassView />);

    const card = (await screen.findByRole("heading", { name: "신규 모험가 보상" })).closest("section")!;
    expect(card.textContent).toContain("귀속 스태미나 회복약 2개");
    expect(card.textContent).toContain("숙련 증서 500개");
    expect(card.textContent).toContain("10 / 50단계 받음");
    // 기본 2단계 + 신규 2단계
    expect(screen.getByRole("button", { name: "모두 받기 4" })).toBeTruthy();
  });

  it("신규 모험가 줄이 없는 계정에는 그 칸을 그리지 않는다", async () => {
    reply(response());
    render(<SeasonPassView />);
    await screen.findByText("12단계");

    expect(screen.queryByRole("heading", { name: "신규 모험가 보상" })).toBeNull();
  });

  it("지난 시즌에 받을 것이 남았으면 기한을 알린다", async () => {
    const s2 = seasonPassSeasonById("s2")!;
    const now = s2.startsAt + 2 * 86_400_000;
    vi.setSystemTime(now);
    reply({
      ok: true,
      coins: 0,
      ...seasonPassView(
        {
          seasons: [
            progress({ claimed: { basic: 10, premium: 0, newbie: 0 } }),
            progress({ seasonId: "s2", xp: 0, claimed: { basic: 0, premium: 0, newbie: 0 } }),
          ],
        },
        now,
      ),
    });
    render(<SeasonPassView />);

    expect(
      await screen.findByText("시즌 1 보상 2개가 남아 있습니다. 5일 안에 받아 주세요."),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "모두 받기 2" })).toBeTruthy();
  });

  it("첫 시즌 전에는 시작하는 날을 알린다", async () => {
    const before = SEASON.startsAt - 5 * 86_400_000;
    vi.setSystemTime(before);
    reply({ ok: true, coins: 0, ...seasonPassView({ seasons: [] }, before) });
    render(<SeasonPassView />);

    expect(await screen.findByText("첫 시즌은 2026년 12월 14일에 시작합니다")).toBeTruthy();
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("불러오지 못하면 다시 시도할 수 있다", async () => {
    reply(null, 500);
    render(<SeasonPassView />);

    const retry = await screen.findByRole("button", { name: "다시 시도" });
    reply(response());
    fireEvent.click(retry);

    expect(await screen.findByText("12단계")).toBeTruthy();
  });
});
