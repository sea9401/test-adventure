// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { COMBINE_GOLD_COST } from "@/adventure/data/v2/v2EquipVariance";
import { huntStageName } from "@/adventure/data/v2/dungeon";
import {
  RareMapCombineButton,
  RareMapCombinePanel,
  canCombineRareMaps,
  combinedRareMapsText,
} from "./RareMapCombine";
import type { RareMapInstance } from "@/adventure/data/v2/rareMaps";

const fetchMock = vi.fn();

function json(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function map(iid: string, kind: RareMapInstance["kind"]): RareMapInstance {
  return { iid, kind, depth: 10, runsLeft: 30, foundAt: 1_000 };
}

const panelProps = {
  fragments: 47,
  spendableGold: COMBINE_GOLD_COST * 100,
  capacity: 5,
  frontierDepth: 12,
  defaultDepth: 10,
  onCombined: vi.fn(),
};

beforeEach(() => {
  vi.clearAllMocks();
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("사냥 화면 지도 조합", () => {
  it("사냥형 지도가 없고 조각과 빈자리가 있을 때만 조합할 수 있다", () => {
    expect(canCombineRareMaps({ fragments: 10, heldMaps: [] })).toBe(true);
    expect(canCombineRareMaps({ fragments: 9, heldMaps: [] })).toBe(false);
    // 들어갈 지도가 있으면 같은 자리에 희귀 탐사 단추가 나온다.
    expect(
      canCombineRareMaps({ fragments: 100, heldMaps: [map("a", "worn_map")] }),
    ).toBe(false);
    // 비밀 상점 지도는 사냥터로 들어가는 지도가 아니라 조합을 막지 않는다. 보유 한도는 차지한다.
    const shops = (count: number) =>
      Array.from({ length: count }, (_, i) => map(`s${i}`, "secret_shop_map"));
    expect(canCombineRareMaps({ fragments: 100, heldMaps: shops(1) })).toBe(true);
    expect(canCombineRareMaps({ fragments: 100, heldMaps: shops(5) })).toBe(false);
  });

  it("단추는 가진 조각 수를 알리고 조합 칸을 여닫는다", () => {
    const onToggle = vi.fn();
    render(
      <RareMapCombineButton fragments={4478} open={false} disabled={false} onToggle={onToggle} />,
    );
    const button = screen.getByRole("button", {
      name: "지도 조합, 찢어진 지도 조각 4,478개",
    });
    expect(button.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(button);
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it("처음에는 만들 수 있는 최대 장수와 지금 사냥터 단계가 골라져 있고, 그대로 조합을 요청한다", async () => {
    // Break caught: 다섯 장을 만들 때마다 수량과 단계를 다시 골라야 한다.
    const rareMaps = [map("a", "worn_map"), map("b", "sage_map")];
    fetchMock.mockResolvedValueOnce(
      json({ ok: true, rareMaps, materialLeft: 7, goldCost: 1_200_000 }),
    );
    const onCombined = vi.fn();
    render(<RareMapCombinePanel {...panelProps} onCombined={onCombined} />);

    expect((screen.getByLabelText("지도 단계") as HTMLSelectElement).value).toBe("10");
    const submit = screen.getByRole("button", { name: /^4장 조합/ });
    expect(submit.textContent).toContain("1,200,000 G");
    fireEvent.click(submit);

    await waitFor(() => expect(onCombined).toHaveBeenCalledTimes(1));
    expect(onCombined).toHaveBeenCalledWith({
      rareMaps,
      fragmentsLeft: 7,
      goldCost: 1_200_000,
    });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("/api/v2/me/scavenged-crafting");
    expect(JSON.parse(init.body)).toEqual({ recipe: "rare_map", quantity: 4, depth: 10 });
  });

  it("수량과 단계를 바꿔 조합할 수 있고, 수량은 1장과 최대 장수 사이에 머문다", async () => {
    fetchMock.mockResolvedValueOnce(
      json({ ok: true, rareMaps: [map("a", "worn_map")], materialLeft: 37, goldCost: 300_000 }),
    );
    render(<RareMapCombinePanel {...panelProps} />);
    const less = screen.getByRole("button", { name: "조합 수량 줄이기" }) as HTMLButtonElement;
    const more = screen.getByRole("button", { name: "조합 수량 늘리기" }) as HTMLButtonElement;
    expect(more.disabled).toBe(true);
    for (let i = 0; i < 3; i += 1) fireEvent.click(less);
    expect(less.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("지도 단계"), { target: { value: "6" } });
    fireEvent.click(screen.getByRole("button", { name: /^1장 조합/ }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(JSON.parse(fetchMock.mock.calls[0]![1].body)).toEqual({
      recipe: "rare_map",
      quantity: 1,
      depth: 6,
    });
  });

  it("정복하지 않은 사냥터에서는 정복한 단계만 고를 수 있다", () => {
    // Break caught: 도전 중인 단계로 조합을 요청해 서버가 거절한다.
    render(<RareMapCombinePanel {...panelProps} frontierDepth={6} defaultDepth={4} />);
    expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual([
      huntStageName(6),
      huntStageName(4),
      huntStageName(2),
    ]);
  });

  it("골드가 모자라면 조합을 막고 이유를 적는다", () => {
    render(<RareMapCombinePanel {...panelProps} spendableGold={COMBINE_GOLD_COST - 1} />);
    expect(
      (screen.getByRole("button", { name: /^1장 조합/ }) as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(screen.getByText(/골드가 부족합니다/)).toBeDefined();
  });

  it("서버가 거절하면 이유를 보여 주고 조합 칸을 그대로 둔다", async () => {
    fetchMock.mockResolvedValueOnce(json({ ok: false, error: "rare_map_full" }, 400));
    const onCombined = vi.fn();
    render(<RareMapCombinePanel {...panelProps} onCombined={onCombined} />);
    fireEvent.click(screen.getByRole("button", { name: /^4장 조합/ }));
    expect((await screen.findByRole("alert")).textContent).toContain("5장");
    expect(onCombined).not.toHaveBeenCalled();
    expect(
      (screen.getByRole("button", { name: /^4장 조합/ }) as HTMLButtonElement).disabled,
    ).toBe(false);
  });

  it("응답을 읽지 못해도 다시 시도할 수 있다", async () => {
    // Break caught: 배포 점검 화면(HTML)을 받으면 조합 중 상태로 굳는다.
    fetchMock.mockResolvedValueOnce(new Response("<html></html>", { status: 503 }));
    render(<RareMapCombinePanel {...panelProps} />);
    fireEvent.click(screen.getByRole("button", { name: /^4장 조합/ }));
    expect((await screen.findByRole("alert")).textContent).toContain("다시 시도");
  });

  it("나온 지도를 종류별로 묶어 알린다", () => {
    // Break caught: 무작위로 나온 비밀 상점 지도를 모른 채 30분이 지나간다.
    expect(
      combinedRareMapsText([
        map("a", "worn_map"),
        map("b", "secret_shop_map"),
        map("c", "worn_map"),
      ]),
    ).toBe("낡은 탐사로 2장, 비밀 상점 지도 1장");
  });
});
