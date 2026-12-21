// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { EmblemState } from "@/adventure/data/v2/emblems";
import { V2EmblemView } from "./V2EmblemView";
import { V2CharacterMenu } from "./V2CharacterMenu";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
const confirmGameAction = vi.hoisted(() => vi.fn(async (_input: unknown) => true));
vi.mock("@/components/ui/gameDialog", () => ({ confirmGameAction }));
const fetchMock = vi.fn();

const sample: EmblemState = {
  owned: [
    { iid: "str-2", kind: "str", grade: 2 },
    { iid: "hp-3", kind: "hp", grade: 3 },
    { iid: "dex-a", kind: "dex", grade: 1 },
    { iid: "dex-b", kind: "dex", grade: 1 },
    { iid: "dex-c", kind: "dex", grade: 1 },
  ],
  slots: ["str-2", "hp-3", null, null],
  revision: 7,
};

function respondWith(emblems: EmblemState, extra: Record<string, unknown> = {}) {
  fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ ok: true, emblems, ...extra }) });
}
function lastBody() {
  return JSON.parse(fetchMock.mock.calls.at(-1)![1].body);
}

beforeEach(() => {
  fetchMock.mockReset();
  confirmGameAction.mockReset().mockResolvedValue(true);
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("문장 화면", () => {
  it("장착 칸 아래에 장착한 문장으로 레벨업마다 얻는 능력치 합계를 보여 주고 규칙은 접어 둔다", async () => {
    respondWith(sample);
    render(<V2EmblemView />);

    const summary = await screen.findByRole("region", { name: "레벨업 성장 요약" });
    expect(screen.getByRole("region", { name: "장착 칸" }).contains(summary)).toBe(true);
    expect(summary.textContent).toContain("HP +0~20");
    expect(summary.textContent).toContain("힘 +0~2");
    const rules = summary.querySelector("details");
    expect(rules?.hasAttribute("open")).toBe(false);
    expect(rules?.textContent).toContain("이미 얻은 능력치는 해제해도 유지");
  });

  it("빈 칸을 누르면 그 칸에 넣을 문장을 고르고 현재 리비전과 함께 장착한다", async () => {
    respondWith(sample);
    render(<V2EmblemView />);

    fireEvent.click(await screen.findByRole("button", { name: "칸 3: 비어 있음" }));
    const picker = screen.getByRole("group", { name: "칸 3에 넣을 문장" });
    respondWith({ ...sample, slots: ["str-2", "hp-3", "dex-a", null], revision: 8 });
    fireEvent.click(within(picker).getByRole("button", { name: "민첩 1등급 장착" }));

    await screen.findByText(/문장을 장착했습니다/);
    expect(lastBody()).toEqual({ action: "equip", iid: "dex-a", slot: 2, expectedRevision: 7 });
    expect(screen.getByRole("button", { name: "칸 3: 민첩 1등급" })).toBeTruthy();
  });

  it("장착된 칸을 누르면 해제할 수 있다", async () => {
    respondWith(sample);
    render(<V2EmblemView />);

    fireEvent.click(await screen.findByRole("button", { name: "칸 1: 힘 2등급" }));
    respondWith({ ...sample, slots: [null, "hp-3", null, null], revision: 8 });
    fireEvent.click(screen.getByRole("button", { name: "칸 1 해제" }));

    await screen.findByText(/문장을 해제했습니다/);
    expect(lastBody()).toEqual({ action: "unequip", slot: 0, expectedRevision: 7 });
  });

  it("보유 문장은 같은 종류·등급을 개수로 묶고 합성 가능 여부를 표시한다", async () => {
    respondWith(sample);
    render(<V2EmblemView />);

    const inventory = await screen.findByRole("region", { name: "보유 문장" });
    const groups = within(inventory).getAllByRole("button", { name: /등급/ }).map((button) => button.textContent);
    expect(groups).toHaveLength(3);
    expect(within(inventory).getByRole("button", { name: /민첩 1등급.*3개/ }).textContent).toContain("합성 가능");
    expect(within(inventory).getByRole("button", { name: /HP 3등급.*1개/ }).textContent).toContain("장착");
  });

  it("문장마다 종류 그림을 보여 주고 등급 색 안내를 한 줄 붙인다", async () => {
    respondWith(sample);
    render(<V2EmblemView />);

    const inventory = await screen.findByRole("region", { name: "보유 문장" });
    const dex = within(inventory).getByRole("button", { name: /민첩 1등급.*3개/ });
    expect(dex.querySelector("img")?.getAttribute("src")).toContain("emblem%2Fdex.webp");
    expect(dex.textContent).toContain("×3");
    const hp = within(inventory).getByRole("button", { name: /HP 3등급.*1개/ });
    expect(hp.querySelector("img")?.getAttribute("src")).toContain("emblem%2Fhp.webp");
    expect(hp.textContent).not.toContain("×");
    const legend = within(inventory).getByRole("list", { name: "등급 색" });
    expect(within(legend).getAllByRole("listitem").map((item) => item.textContent)).toEqual(["1등급", "2등급", "3등급", "4등급", "5등급"]);

    const slot = screen.getByRole("button", { name: "칸 1: 힘 2등급" });
    expect(slot.querySelector("img")?.getAttribute("src")).toContain("emblem%2Fstr.webp");
    expect(slot.textContent).toContain("+0~2");
  });

  it("묶음을 열면 성공률과 재료 소모를 보여 주고, 합성하기를 눌러야 합성한다", async () => {
    respondWith(sample);
    render(<V2EmblemView />);

    fireEvent.click(await screen.findByRole("button", { name: /민첩 1등급.*3개/ }));
    const detail = screen.getByRole("group", { name: "민첩 문장 1등급" });
    expect(detail.textContent).toContain("성공률 35%");
    expect(detail.textContent).toContain("실패해도 재료 문장 1개는 소모");
    expect(fetchMock).toHaveBeenCalledTimes(1);

    respondWith({ ...sample, owned: sample.owned.filter((item) => item.iid !== "dex-b") }, { success: false });
    fireEvent.click(within(detail).getByRole("button", { name: "합성하기" }));

    const inventory = screen.getByRole("region", { name: "보유 문장" });
    expect((await within(inventory).findByText(/합성에 실패했습니다/)).textContent).toContain("재료만 소모");
    expect(lastBody()).toEqual({ action: "fuse", iid: "dex-a", materialIid: "dex-b", expectedRevision: 7 });
  });

  it("모두 합성은 확인을 받은 뒤 요청 한 번으로 묶음을 합성하고 시도·성공 횟수를 알려 준다", async () => {
    respondWith(sample);
    render(<V2EmblemView />);
    fireEvent.click(await screen.findByRole("button", { name: /민첩 1등급.*3개/ }));
    const detail = screen.getByRole("group", { name: "민첩 문장 1등급" });

    respondWith(
      { ...sample, owned: [...sample.owned.filter((item) => item.kind !== "dex"), { iid: "dex-a", kind: "dex", grade: 2 }], revision: 8 },
      { batch: { attempts: 2, successes: 1 } },
    );
    fireEvent.click(within(detail).getByRole("button", { name: "모두 합성" }));

    const inventory = screen.getByRole("region", { name: "보유 문장" });
    expect((await within(inventory).findByRole("status")).textContent).toBe("2번 합성해 1번 성공했습니다. 민첩 2등급 문장이 1개 늘었습니다.");
    expect(confirmGameAction.mock.calls[0][0]).toMatchObject({ message: expect.stringContaining("민첩 1등급 문장을 재료가 남지 않을 때까지") });
    expect(lastBody()).toEqual({ action: "fuse_all", kind: "dex", grade: 1, expectedRevision: 7 });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("모두 합성을 확인하지 않으면 아무 요청도 보내지 않는다", async () => {
    confirmGameAction.mockResolvedValue(false);
    respondWith(sample);
    render(<V2EmblemView />);
    fireEvent.click(await screen.findByRole("button", { name: /민첩 1등급.*3개/ }));
    fireEvent.click(within(screen.getByRole("group", { name: "민첩 문장 1등급" })).getByRole("button", { name: "모두 합성" }));
    await waitFor(() => expect(confirmGameAction).toHaveBeenCalledTimes(1));
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("모두 합성해도 등급이 오른 문장이 없으면 그렇게 알려 준다", async () => {
    respondWith(sample);
    render(<V2EmblemView />);
    fireEvent.click(await screen.findByRole("button", { name: /민첩 1등급.*3개/ }));
    respondWith({ ...sample, owned: sample.owned.filter((item) => item.iid !== "dex-b" && item.iid !== "dex-c"), revision: 8 }, { batch: { attempts: 2, successes: 0 } });
    fireEvent.click(within(screen.getByRole("group", { name: "민첩 문장 1등급" })).getByRole("button", { name: "모두 합성" }));
    const inventory = screen.getByRole("region", { name: "보유 문장" });
    expect((await within(inventory).findByRole("status")).textContent).toBe("2번 합성했지만 등급이 오른 문장은 없습니다.");
  });

  it("합성을 한 번만 할 수 있는 묶음에는 모두 합성을 보여 주지 않는다", async () => {
    const pairOnly: EmblemState = { ...sample, owned: sample.owned.filter((item) => item.iid !== "dex-c") };
    respondWith(pairOnly);
    render(<V2EmblemView />);
    fireEvent.click(await screen.findByRole("button", { name: /민첩 1등급.*2개/ }));
    const detail = screen.getByRole("group", { name: "민첩 문장 1등급" });
    expect(within(detail).getByRole("button", { name: "합성하기" })).toBeTruthy();
    expect(within(detail).queryByRole("button", { name: "모두 합성" })).toBeNull();
  });

  const leftovers: EmblemState = {
    owned: [
      { iid: "str-2", kind: "str", grade: 2 },
      { iid: "hp-3", kind: "hp", grade: 3 },
      { iid: "dex-1", kind: "dex", grade: 1 },
      { iid: "luk-1", kind: "luk", grade: 1 },
      { iid: "mp-1", kind: "mp", grade: 1 },
      { iid: "vit-5", kind: "vit", grade: 5 },
    ],
    slots: ["str-2", "hp-3", null, null],
    revision: 7,
  };

  it("다른 종류와 합성은 상대를 고른 뒤 눌러야 실행하고, 받은 문장을 알려 주며 그 문장을 연다", async () => {
    respondWith(leftovers);
    render(<V2EmblemView />);

    fireEvent.click(await screen.findByRole("button", { name: /민첩 1등급.*1개/ }));
    const mixed = within(screen.getByRole("group", { name: "민첩 문장 1등급" })).getByRole("group", { name: "다른 종류와 합성" });
    expect(mixed.textContent).toContain("두 문장을 모두 소모");
    expect(mixed.textContent).toContain("성공률 17.5%");
    expect(within(mixed).getAllByRole("button").map((button) => button.getAttribute("aria-label"))).toEqual(["MP 1등급 고르기", "행운 1등급 고르기"]);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    fireEvent.click(within(mixed).getByRole("button", { name: "행운 1등급 고르기" }));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const result = { iid: "new", kind: "int", grade: 1 } as const;
    respondWith(
      { ...leftovers, owned: [...leftovers.owned.filter((item) => item.iid !== "dex-1" && item.iid !== "luk-1"), result], revision: 8 },
      { success: false, result },
    );
    fireEvent.click(within(mixed).getByRole("button", { name: "행운 1등급과 합성하기" }));

    const inventory = screen.getByRole("region", { name: "보유 문장" });
    expect((await within(inventory).findByText(/등급은 오르지 않았습니다/)).textContent).toContain("지능 1등급 문장을 얻었습니다");
    expect(lastBody()).toEqual({ action: "fuse_mixed", iid: "dex-1", materialIid: "luk-1", expectedRevision: 7 });
    expect(screen.getByRole("group", { name: "지능 문장 1등급" })).toBeTruthy();
  });

  it("다른 종류와 합성에 성공하면 오른 등급의 문장을 알려 준다", async () => {
    respondWith(leftovers);
    render(<V2EmblemView />);

    fireEvent.click(await screen.findByRole("button", { name: /MP 1등급.*1개/ }));
    fireEvent.click(screen.getByRole("button", { name: "민첩 1등급 고르기" }));
    const result = { iid: "new", kind: "spi", grade: 2 } as const;
    respondWith(
      { ...leftovers, owned: [...leftovers.owned.filter((item) => item.iid !== "dex-1" && item.iid !== "mp-1"), result], revision: 8 },
      { success: true, result },
    );
    fireEvent.click(screen.getByRole("button", { name: "민첩 1등급과 합성하기" }));

    expect((await screen.findByText(/합성에 성공했습니다/)).textContent).toContain("정신 2등급 문장을 얻었습니다");
  });

  it("장착 중인 문장만 있거나 같은 등급의 다른 문장이 없으면 다른 종류와 합성할 수 없는 이유를 보여 준다", async () => {
    respondWith(leftovers);
    render(<V2EmblemView />);

    fireEvent.click(await screen.findByRole("button", { name: /HP 3등급.*1개/ }));
    const equipped = within(screen.getByRole("group", { name: "HP 문장 3등급" })).getByRole("group", { name: "다른 종류와 합성" });
    expect(equipped.textContent).toContain("장착 중인 문장은 재료로 쓸 수 없습니다");
    expect(within(equipped).queryAllByRole("button")).toEqual([]);

    fireEvent.click(screen.getByRole("button", { name: /활력 5등급.*1개/ }));
    const max = screen.getByRole("group", { name: "활력 문장 5등급" });
    expect(max.textContent).toContain("최대 등급입니다");
    expect(within(max).queryByRole("group", { name: "다른 종류와 합성" })).toBeNull();
  });

  it("묶음에서 원하는 칸을 골라 바로 장착할 수 있다", async () => {
    respondWith(sample);
    render(<V2EmblemView />);

    fireEvent.click(await screen.findByRole("button", { name: /민첩 1등급.*3개/ }));
    respondWith({ ...sample, slots: ["dex-a", "hp-3", null, null], revision: 8 });
    fireEvent.click(screen.getByRole("button", { name: "칸 1에 장착 (지금: 힘 2등급)" }));

    await screen.findByText(/문장을 장착했습니다/);
    expect(lastBody()).toEqual({ action: "equip", iid: "dex-a", slot: 0, expectedRevision: 7 });
  });

  it("칸 고르기와 묶음 상세는 한 번에 하나만 열린다", async () => {
    respondWith(sample);
    render(<V2EmblemView />);

    fireEvent.click(await screen.findByRole("button", { name: "칸 3: 비어 있음" }));
    fireEvent.click(screen.getByRole("button", { name: /민첩 1등급.*3개/ }));
    expect(screen.queryByRole("group", { name: "칸 3에 넣을 문장" })).toBeNull();
    expect(screen.getByRole("group", { name: "민첩 문장 1등급" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "칸 4: 비어 있음" }));
    expect(screen.queryByRole("group", { name: "민첩 문장 1등급" })).toBeNull();
    expect(screen.getByRole("group", { name: "칸 4에 넣을 문장" })).toBeTruthy();
  });

  it("불러오지 못하면 빈 목록 대신 다시 불러오기를 보여 준다", async () => {
    fetchMock.mockResolvedValueOnce({ ok: false, json: async () => ({ ok: false, error: "rate_limited" }) });
    render(<V2EmblemView />);

    expect((await screen.findByRole("alert")).textContent).toContain("요청이 많습니다");
    respondWith(sample);
    fireEvent.click(screen.getByRole("button", { name: "다시 불러오기" }));
    await screen.findByRole("region", { name: "보유 문장" });
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
  });

  it("캐릭터 메뉴에서 문장 화면으로 이동한다", () => {
    const onAction = vi.fn();
    render(<V2CharacterMenu onAction={onAction} />);
    fireEvent.click(screen.getByRole("button", { name: /문장/ }));
    expect(onAction).toHaveBeenCalledWith({ kind: "open-emblems" });
  });
});
