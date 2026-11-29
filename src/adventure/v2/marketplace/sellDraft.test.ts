import { describe, expect, it, vi } from "vitest";
import { afterStackListing } from "./sellDraft";

type Draft = Record<string, string>;

function setter(initial: Draft) {
  const box = { value: initial };
  const set = vi.fn((next: Draft | ((current: Draft) => Draft)) => {
    box.value = typeof next === "function" ? next(box.value) : next;
  });
  return { box, set };
}

describe("묶음 일부를 등록한 뒤의 가격·수량 칸", () => {
  it("남은 수량이 방금 올린 수량을 채우면 값을 그대로 둔다", async () => {
    // Break caught: 같은 수량·가격으로 여러 번 나눠 올리는 판매자가 매번 값을 다시 적어야 한다.
    const prices = setter({ v2_timber: "100", other: "5" });
    const qtys = setter({ v2_timber: "4" });
    const reload = vi.fn(async () => {});

    await afterStackListing("v2_timber", 10, 4, [prices.set, qtys.set], reload)();

    expect(prices.box.value).toEqual({ v2_timber: "100", other: "5" });
    expect(qtys.box.value).toEqual({ v2_timber: "4" });
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("남은 수량이 모자라면 그 물건의 값만 비운다", async () => {
    // Break caught: 6개 중 4개를 올린 뒤에도 수량 칸에 4가 남아, 2개뿐인데 4개를 올리려다 거절당한다.
    const prices = setter({ v2_timber: "100", other: "5" });
    const qtys = setter({ v2_timber: "4", other: "1" });
    const reload = vi.fn(async () => {});

    await afterStackListing("v2_timber", 6, 4, [prices.set, qtys.set], reload)();

    expect(prices.box.value).toEqual({ other: "5" });
    expect(qtys.box.value).toEqual({ other: "1" });
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("전부 올려 남은 것이 없으면 값을 비운다", async () => {
    // Break caught: 나중에 같은 재료를 다시 얻었을 때 예전 수량과 가격이 칸에 되살아난다.
    const prices = setter({ v2_timber: "100" });
    const qtys = setter({ v2_timber: "10" });

    await afterStackListing("v2_timber", 10, 10, [prices.set, qtys.set], async () => {})();

    expect(prices.box.value).toEqual({});
    expect(qtys.box.value).toEqual({});
  });
});
