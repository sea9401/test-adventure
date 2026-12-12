// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { emptySkillSecretSave, type SkillSecretItem, type SkillSecretSave } from "@/adventure/data/v2/skillSecretSave";
import { skillSecretSlotStatus } from "@/adventure/data/v2/skillSecretLoadout";
import type { SkillSecretsView } from "./skillSecrets/skillSecretViewModel";
import { V2SkillSecretsView } from "./V2SkillSecretsView";
import { V2CharacterMenu } from "./V2CharacterMenu";

const mocks = vi.hoisted(() => ({ confirmGameAction: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/components/ui/gameDialog", () => ({ confirmGameAction: mocks.confirmGameAction }));

const fetchMock = vi.fn();
const item = (iid: string, extra: Partial<SkillSecretItem> = {}): SkillSecretItem => ({
  iid, kindId: "sayeon", grade: "low", value: 24, bound: false, locked: false, obtainedAt: "2026-12-10T00:00:00.000Z", seen: true, ...extra,
});
function viewOf(parts: Pick<SkillSecretSave, "items" | "fragments" | "slots">, equippedSkillIds: string[] = []): SkillSecretsView {
  const save = { ...emptySkillSecretSave(), ...parts };
  return {
    save,
    slotStatus: skillSecretSlotStatus(save, equippedSkillIds),
    equippedSkillIds: equippedSkillIds as never,
    wallet: { gold: 50_000_000, bankedGold: 0 },
    poolMaterials: { red_berserkers: 40 },
  };
}
function respondWith(view: SkillSecretsView, result?: Record<string, unknown>) {
  fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ ok: true, ...view, result }) });
}
const postBodies = () =>
  fetchMock.mock.calls.filter(([, init]) => init?.method === "POST").map(([, init]) => JSON.parse(init.body));

beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockResolvedValue({ ok: true, json: async () => ({ ok: true }) });
  vi.stubGlobal("fetch", fetchMock);
  mocks.confirmGameAction.mockReset().mockResolvedValue(true);
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("비결 화면", () => {
  it("비결이 없으면 얻는 법과 무리별 종류를 보여 준다", async () => {
    respondWith(viewOf({ items: [], fragments: 0, slots: [null, null, null] as SkillSecretSave["slots"] }));
    render(<V2SkillSecretsView />);
    expect(await screen.findByText("아직 비결이 없습니다")).toBeTruthy();
    expect(screen.getByRole("link", { name: "탐사망 열기" }).getAttribute("href")).toBe("/character/unexplored");
    const kinds = screen.getByRole("region", { name: "무리별 비결 종류" });
    expect(kinds.textContent).toContain("사연(천룡의 호흡)");
  });

  it("칸에 낀 비결의 대상 스킬을 장착하지 않았으면 효과 없음 이유를 칸에 적는다", async () => {
    const save = { items: [item("a", { bound: true })], fragments: 0, slots: ["a", null, null] as SkillSecretSave["slots"] };
    respondWith(viewOf(save));
    render(<V2SkillSecretsView />);
    const slots = await screen.findByRole("region", { name: "비결 칸" });
    expect(slots.textContent).toContain("천룡의 호흡을 장착해야 효과가 있습니다");
    cleanup();
    respondWith(viewOf(save, ["v2c_celestialdragon_breath"]));
    render(<V2SkillSecretsView />);
    expect((await screen.findByRole("region", { name: "비결 칸" })).textContent).not.toContain("장착해야 효과가 있습니다");
  });

  it("묶이지 않은 비결을 처음 낄 때 묶인다는 확인을 받고, 거절하면 끼지 않는다", async () => {
    const save = { items: [item("a")], fragments: 0, slots: [null, null, null] as SkillSecretSave["slots"] };
    respondWith(viewOf(save));
    render(<V2SkillSecretsView />);
    const list = await screen.findByRole("region", { name: "가진 비결" });
    fireEvent.click(within(list).getByRole("button", { name: /사연 비결/ }));
    mocks.confirmGameAction.mockResolvedValueOnce(false);
    fireEvent.click(screen.getAllByRole("button", { name: "칸 1에 끼기" })[0]);
    await waitFor(() => expect(mocks.confirmGameAction).toHaveBeenCalledTimes(1));
    expect(mocks.confirmGameAction.mock.calls[0][0].message).toContain("계정에 묶여 거래할 수 없습니다");
    expect(postBodies().filter((body) => body.action === "equip")).toEqual([]);

    respondWith(viewOf({ ...save, items: [item("a", { bound: true })], slots: ["a", null, null] as SkillSecretSave["slots"] }));
    fireEvent.click(screen.getAllByRole("button", { name: "칸 1에 끼기" })[0]);
    await screen.findAllByText("칸 1에 끼었습니다.");
    expect(postBodies().filter((body) => body.action === "equip")).toEqual([{ action: "equip", slot: 0, iid: "a" }]);
  });

  it("이미 묶인 비결은 확인 없이 낀다", async () => {
    respondWith(viewOf({ items: [item("a", { bound: true })], fragments: 0, slots: [null, null, null] as SkillSecretSave["slots"] }));
    render(<V2SkillSecretsView />);
    const list = await screen.findByRole("region", { name: "가진 비결" });
    fireEvent.click(within(list).getByRole("button", { name: /사연 비결/ }));
    respondWith(viewOf({ items: [item("a", { bound: true })], fragments: 0, slots: ["a", null, null] as SkillSecretSave["slots"] }));
    fireEvent.click(screen.getAllByRole("button", { name: "칸 1에 끼기" })[0]);
    await screen.findAllByText("칸 1에 끼었습니다.");
    expect(mocks.confirmGameAction).not.toHaveBeenCalled();
  });

  it("합성은 성공 확률과 실패 시 잃는 것을 확인받은 뒤 보낸다", async () => {
    const save = { items: [item("a"), item("b", { value: 25 }), item("c")], fragments: 0, slots: [null, null, null] as SkillSecretSave["slots"] };
    respondWith(viewOf(save));
    render(<V2SkillSecretsView />);
    fireEvent.click(await screen.findByRole("tab", { name: "합성" }));
    const panel = screen.getByRole("region", { name: "합성" });
    fireEvent.click(within(panel).getByRole("button", { name: "자동 채우기" }));
    respondWith(viewOf({ ...save, items: [] }), { success: false });
    fireEvent.click(within(panel).getByRole("button", { name: "합성" }));
    await screen.findByText("실패했습니다. 재료와 비용이 사라졌습니다.");
    const message = mocks.confirmGameAction.mock.calls[0][0].message as string;
    expect(message).toContain("중급 성공 확률은 20%");
    expect(message).toContain("실패하면 재료 3개와 비용이 사라집니다");
    expect(postBodies().find((body) => body.action === "merge")?.iids).toHaveLength(3);
  });
});

describe("캐릭터 메뉴의 비결", () => {
  it("비결 타일을 누르면 비결 화면으로 간다", () => {
    const onAction = vi.fn();
    render(<V2CharacterMenu onAction={onAction} unexploredEnabled />);
    fireEvent.click(screen.getByRole("button", { name: /비결/ }));
    expect(onAction).toHaveBeenCalledWith({ kind: "open-skill-secrets" });
  });
});
