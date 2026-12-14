// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { emptySkillSecretSave, type SkillSecretItem, type SkillSecretSave } from "@/adventure/data/v2/skillSecretSave";
import { secretBranchProgress } from "@/adventure/data/v2/skillSecretBranch";
import { skillSecretSlotStatus } from "@/adventure/data/v2/skillSecretLoadout";
import { SKILL_SECRET_WORDING_NOTE } from "@/adventure/data/v2/skillSecrets";
import type { SkillSecretsView } from "./skillSecrets/skillSecretViewModel";
import { V2SkillSecretsView } from "./V2SkillSecretsView";
import { V2CharacterMenu } from "./V2CharacterMenu";

const mocks = vi.hoisted(() => ({ confirmGameAction: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/components/ui/gameDialog", () => ({ confirmGameAction: mocks.confirmGameAction }));

const fetchMock = vi.fn();
/** 사연 룬의 대상 스킬. 룬이 끼어 있으면 가진 룬 목록이 장착한 스킬의 룬부터 보여 줘서 함께 장착해 둔다. */
const BREATH = ["v2c_celestialdragon_breath"];
const item = (iid: string, extra: Partial<SkillSecretItem> = {}): SkillSecretItem => ({
  iid, kindId: "sayeon", grade: "low", value: 24, bound: false, locked: false, obtainedAt: "2026-12-10T00:00:00.000Z", seen: true, ...extra,
});
function viewOf(parts: Pick<SkillSecretSave, "items" | "fragments" | "slots">, equippedSkillIds: string[] = []): SkillSecretsView {
  const save = { ...emptySkillSecretSave(), ...parts };
  return {
    save,
    branch: { ...secretBranchProgress(save, 0), refundGoldCost: 500_000 },
    slotStatus: skillSecretSlotStatus(save, equippedSkillIds),
    equippedSkillIds: equippedSkillIds as never,
    wallet: { gold: 50_000_000, bankedGold: 0 },
    poolMaterials: { red_berserkers: 40, venom_colony: 40 },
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

describe("룬 화면", () => {
  it("룬이 없으면 얻는 법을 알리고, 룬 목록에서 무리별 종류를 볼 수 있다", async () => {
    respondWith(viewOf({ items: [], fragments: 0, slots: [null, null, null] as SkillSecretSave["slots"] }));
    render(<V2SkillSecretsView />);
    expect(await screen.findByText("아직 룬이 없습니다")).toBeTruthy();
    expect(screen.getByText(/룬 탐색을 찍고 그 무리의 특화 몬스터를 이기면 얻습니다/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "탐사망 열기" }).getAttribute("href")).toBe("/character/unexplored");
    fireEvent.click(screen.getByRole("tab", { name: "룬 목록" }));
    const catalog = screen.getByRole("region", { name: "룬 목록" });
    expect(catalog.textContent).toContain("얻은 종류 0 / 260");
  });

  it("처음에는 장착한 스킬의 룬만 보이고, 전체로 바꾸면 모두 보인다", async () => {
    const save = { items: [item("a"), item("p", { kindId: "samchim", value: 27 })], fragments: 0, slots: [null, null, null] as SkillSecretSave["slots"] };
    respondWith(viewOf(save, ["v2c_celestialdragon_breath"]));
    render(<V2SkillSecretsView />);
    const list = await screen.findByRole("region", { name: "가진 룬" });
    expect(within(list).getByRole("button", { name: /사연 룬/ })).toBeTruthy();
    expect(within(list).queryByRole("button", { name: /삼침 룬/ })).toBeNull();
    fireEvent.click(within(list).getByRole("button", { name: "전체" }));
    expect(within(list).getByRole("button", { name: /삼침 룬/ })).toBeTruthy();
    // 무리 이름으로 묶여 있다.
    expect(within(list).getByRole("heading", { name: /맹독 군락/ })).toBeTruthy();
  });

  it("찾기는 스킬 이름과 룬 이름에 걸리고, 없으면 알린다", async () => {
    const save = { items: [item("a"), item("p", { kindId: "samchim", value: 27 })], fragments: 0, slots: [null, null, null] as SkillSecretSave["slots"] };
    respondWith(viewOf(save));
    render(<V2SkillSecretsView />);
    const list = await screen.findByRole("region", { name: "가진 룬" });
    const search = within(list).getByRole("searchbox", { name: "룬 찾기" });
    fireEvent.change(search, { target: { value: "독침" } });
    expect(within(list).queryByRole("button", { name: /사연 룬/ })).toBeNull();
    expect(within(list).getByRole("button", { name: /삼침 룬/ })).toBeTruthy();
    fireEvent.change(search, { target: { value: "없는 이름" } });
    expect(within(list).getByText("조건에 맞는 룬이 없습니다.")).toBeTruthy();
  });

  it("룬 목록은 무리의 종류와 규칙 문장을 보이고 얻은 종류를 표시한다", async () => {
    const save = { ...emptySkillSecretSave(), items: [item("a")], discovered: ["sayeon" as const, "samchim" as const] };
    fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ ok: true, ...viewOf(save), save }) });
    render(<V2SkillSecretsView />);
    fireEvent.click(await screen.findByRole("tab", { name: "룬 목록" }));
    const catalog = screen.getByRole("region", { name: "룬 목록" });
    expect(catalog.textContent).toContain("얻은 종류 2 / 260");
    fireEvent.change(within(catalog).getByRole("combobox", { name: "무리" }), { target: { value: "venom_colony" } });
    const poison = within(catalog).getByRole("listitem", { name: "독침" });
    expect(poison.textContent).toContain("독침이 맞으면 25~100% 확률로 중독을 1중첩 더 겁니다.");
    expect(within(poison).getAllByText("얻음")).toHaveLength(1);
    expect(poison.textContent).toContain("전환형");
    expect(poison.textContent).toContain("강화형");
  });

  it("룬 목록·제작·도움말에 \"늘어납니다\"와 \"가 됩니다\"의 뜻을 적는다", async () => {
    respondWith(viewOf({ items: [], fragments: 9999, slots: [null, null, null] as SkillSecretSave["slots"] }));
    render(<V2SkillSecretsView />);
    fireEvent.click(await screen.findByRole("tab", { name: "룬 목록" }));
    expect(screen.getByRole("region", { name: "룬 목록" }).textContent).toContain(SKILL_SECRET_WORDING_NOTE);

    fireEvent.click(screen.getByRole("tab", { name: "제작" }));
    const panel = screen.getByRole("region", { name: "제작" });
    fireEvent.change(within(panel).getByRole("combobox", { name: "무리" }), { target: { value: "runaway_machines" } });
    fireEvent.change(within(panel).getByRole("combobox", { name: "대상 스킬" }), { target: { value: "v2c_runeknight_inscription" } });
    fireEvent.click(within(panel).getByRole("button", { name: /전환형/ }));
    fireEvent.click(within(panel).getByRole("button", { name: "상급" }));
    expect(panel.textContent).toContain("룬 각인의 힘·지능 증가가 둘 가운데 더 많이 기른 쪽에만 걸리고 21~23%가 됩니다.");
    expect(panel.textContent).toContain(SKILL_SECRET_WORDING_NOTE);

    fireEvent.click(screen.getByRole("button", { name: "도움말" }));
    expect(screen.getByRole("region", { name: "도움말" }).textContent).toContain(SKILL_SECRET_WORDING_NOTE);
  });

  it("제작은 무리, 대상 스킬, 전환형·강화형, 등급 순서로 고른다", async () => {
    respondWith(viewOf({ items: [], fragments: 9999, slots: [null, null, null] as SkillSecretSave["slots"] }));
    render(<V2SkillSecretsView />);
    fireEvent.click(await screen.findByRole("tab", { name: "제작" }));
    const panel = screen.getByRole("region", { name: "제작" });
    fireEvent.change(within(panel).getByRole("combobox", { name: "무리" }), { target: { value: "venom_colony" } });
    fireEvent.change(within(panel).getByRole("combobox", { name: "대상 스킬" }), { target: { value: "v2c_rogue_poison" } });
    fireEvent.click(within(panel).getByRole("button", { name: /강화형/ }));
    fireEvent.click(within(panel).getByRole("button", { name: "하급" }));
    expect(panel.textContent).toContain("독침이 맞으면 25~30% 확률로 중독을 1중첩 더 겁니다.");
    respondWith(viewOf({ items: [item("made", { kindId: "samchim", value: 27 })], fragments: 9959, slots: [null, null, null] as SkillSecretSave["slots"] }), { item: item("made", { kindId: "samchim", value: 27 }) });
    fireEvent.click(within(panel).getByRole("button", { name: "제작" }));
    await screen.findByText("삼침 룬(하급)을 만들었습니다.");
    expect(postBodies().find((body) => body.action === "craft")).toEqual({ action: "craft", kindId: "samchim", grade: "low" });
  });

  it("낀 룬의 대상 스킬을 장착하지 않았으면 효과 없음 이유를 적는다", async () => {
    const save = { items: [item("a", { bound: true })], fragments: 0, slots: ["a", null, null] as SkillSecretSave["slots"] };
    respondWith(viewOf(save));
    render(<V2SkillSecretsView />);
    const slots = await screen.findByRole("region", { name: "끼운 룬" });
    expect(slots.textContent).toContain("천룡의 호흡을 장착해야 효과가 있습니다");
    cleanup();
    respondWith(viewOf(save, ["v2c_celestialdragon_breath"]));
    render(<V2SkillSecretsView />);
    expect((await screen.findByRole("region", { name: "끼운 룬" })).textContent).not.toContain("장착해야 효과가 있습니다");
  });

  it("끼운 룬 카드는 칸 번호 없이 룬과 빈 자리만 보인다", async () => {
    respondWith(viewOf({ items: [item("a", { bound: true })], fragments: 0, slots: [null, "a", null] as SkillSecretSave["slots"] }));
    render(<V2SkillSecretsView />);
    const slots = await screen.findByRole("region", { name: "끼운 룬" });
    expect(slots.textContent).toContain("1 / 3");
    expect(slots.textContent).toContain("사연 룬");
    expect(within(slots).getAllByText("빈 자리")).toHaveLength(2);
    expect(slots.textContent).not.toMatch(/칸 ?\d/);
    const list = screen.getByRole("region", { name: "가진 룬" });
    expect(list.textContent).toContain("끼어 있음");
    expect(list.textContent).not.toMatch(/칸 ?\d/);
  });

  it("빈 자리가 있으면 끼기 하나로 첫 빈 자리에 낀다", async () => {
    const other = item("b", { kindId: "samchim", bound: true });
    respondWith(viewOf({ items: [item("a", { bound: true }), other], fragments: 0, slots: ["b", null, null] as SkillSecretSave["slots"] }, BREATH));
    render(<V2SkillSecretsView />);
    const list = await screen.findByRole("region", { name: "가진 룬" });
    fireEvent.click(within(list).getByRole("button", { name: /사연 룬/ }));
    expect(screen.queryAllByRole("button", { name: /바꾸기/ })).toEqual([]);
    respondWith(viewOf({ items: [item("a", { bound: true }), other], fragments: 0, slots: ["b", "a", null] as SkillSecretSave["slots"] }, BREATH));
    fireEvent.click(screen.getAllByRole("button", { name: "끼기" })[0]);
    await screen.findAllByText("사연 룬(하급)을 끼었습니다.");
    expect(postBodies().filter((body) => body.action === "equip")).toEqual([{ action: "equip", slot: 1, iid: "a" }]);
  });

  it("세 자리가 모두 차면 끼어 있는 룬마다 바꾸기를 보인다", async () => {
    const full = [item("b", { kindId: "samchim", bound: true }), item("c", { kindId: "manjeon", bound: true }), item("d", { kindId: "bangeuk", bound: true })];
    respondWith(viewOf({ items: [item("a", { bound: true }), ...full], fragments: 0, slots: ["b", "c", "d"] as SkillSecretSave["slots"] }, BREATH));
    render(<V2SkillSecretsView />);
    const list = await screen.findByRole("region", { name: "가진 룬" });
    fireEvent.click(within(list).getByRole("button", { name: /사연 룬/ }));
    expect(screen.queryAllByRole("button", { name: "끼기" })).toEqual([]);
    expect(screen.getAllByRole("button", { name: "만전 룬과 바꾸기" }).length).toBeGreaterThan(0);
    respondWith(viewOf({ items: [item("a", { bound: true }), ...full], fragments: 0, slots: ["b", "a", "d"] as SkillSecretSave["slots"] }, BREATH));
    fireEvent.click(screen.getAllByRole("button", { name: "만전 룬과 바꾸기" })[0]);
    await screen.findAllByText("사연 룬(하급)을 끼었습니다.");
    expect(postBodies().filter((body) => body.action === "equip")).toEqual([{ action: "equip", slot: 1, iid: "a" }]);
  });

  it("같은 스킬의 룬이 끼어 있으면 빈 자리가 있어도 그 룬과만 바꾼다", async () => {
    const same = item("b", { kindId: "josik", bound: true });
    respondWith(viewOf({ items: [item("a", { bound: true }), same], fragments: 0, slots: [null, null, "b"] as SkillSecretSave["slots"] }, BREATH));
    render(<V2SkillSecretsView />);
    const list = await screen.findByRole("region", { name: "가진 룬" });
    fireEvent.click(within(list).getByRole("button", { name: /사연 룬/ }));
    expect(screen.queryAllByRole("button", { name: "끼기" })).toEqual([]);
    expect(screen.getAllByText("같은 스킬의 룬은 하나만 낄 수 있습니다.").length).toBeGreaterThan(0);
    respondWith(viewOf({ items: [item("a", { bound: true }), same], fragments: 0, slots: [null, null, "a"] as SkillSecretSave["slots"] }, BREATH));
    fireEvent.click(screen.getAllByRole("button", { name: "조식 룬과 바꾸기" })[0]);
    await screen.findAllByText("사연 룬(하급)을 끼었습니다.");
    expect(postBodies().filter((body) => body.action === "equip")).toEqual([{ action: "equip", slot: 2, iid: "a" }]);
  });

  it("낀 룬은 빼기로 빼고 이름으로 알린다", async () => {
    respondWith(viewOf({ items: [item("a", { bound: true })], fragments: 0, slots: [null, "a", null] as SkillSecretSave["slots"] }));
    render(<V2SkillSecretsView />);
    const list = await screen.findByRole("region", { name: "가진 룬" });
    fireEvent.click(within(list).getByRole("button", { name: /사연 룬/ }));
    respondWith(viewOf({ items: [item("a", { bound: true })], fragments: 0, slots: [null, null, null] as SkillSecretSave["slots"] }));
    fireEvent.click(screen.getAllByRole("button", { name: "빼기" })[0]);
    await screen.findAllByText("사연 룬(하급)을 뺐습니다.");
    expect(postBodies().filter((body) => body.action === "unequip")).toEqual([{ action: "unequip", slot: 1 }]);
  });

  it("묶이지 않은 룬을 처음 낄 때 묶인다는 확인을 받고, 거절하면 끼지 않는다", async () => {
    const save = { items: [item("a")], fragments: 0, slots: [null, null, null] as SkillSecretSave["slots"] };
    respondWith(viewOf(save));
    render(<V2SkillSecretsView />);
    const list = await screen.findByRole("region", { name: "가진 룬" });
    fireEvent.click(within(list).getByRole("button", { name: /사연 룬/ }));
    mocks.confirmGameAction.mockResolvedValueOnce(false);
    fireEvent.click(screen.getAllByRole("button", { name: "끼기" })[0]);
    await waitFor(() => expect(mocks.confirmGameAction).toHaveBeenCalledTimes(1));
    expect(mocks.confirmGameAction.mock.calls[0][0].message).toContain("계정에 묶여 거래할 수 없습니다");
    expect(postBodies().filter((body) => body.action === "equip")).toEqual([]);

    respondWith(viewOf({ ...save, items: [item("a", { bound: true })], slots: ["a", null, null] as SkillSecretSave["slots"] }));
    fireEvent.click(screen.getAllByRole("button", { name: "끼기" })[0]);
    await screen.findAllByText("사연 룬(하급)을 끼었습니다.");
    expect(postBodies().filter((body) => body.action === "equip")).toEqual([{ action: "equip", slot: 0, iid: "a" }]);
  });

  it("이미 묶인 룬은 확인 없이 낀다", async () => {
    respondWith(viewOf({ items: [item("a", { bound: true })], fragments: 0, slots: [null, null, null] as SkillSecretSave["slots"] }));
    render(<V2SkillSecretsView />);
    const list = await screen.findByRole("region", { name: "가진 룬" });
    fireEvent.click(within(list).getByRole("button", { name: /사연 룬/ }));
    respondWith(viewOf({ items: [item("a", { bound: true })], fragments: 0, slots: ["a", null, null] as SkillSecretSave["slots"] }));
    fireEvent.click(screen.getAllByRole("button", { name: "끼기" })[0]);
    await screen.findAllByText("사연 룬(하급)을 끼었습니다.");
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

describe("캐릭터 메뉴의 룬", () => {
  it("룬 타일을 누르면 룬 화면으로 간다", () => {
    const onAction = vi.fn();
    render(<V2CharacterMenu onAction={onAction} unexploredEnabled />);
    fireEvent.click(screen.getByRole("button", { name: /룬/ }));
    expect(onAction).toHaveBeenCalledWith({ kind: "open-skill-secrets" });
  });
});
