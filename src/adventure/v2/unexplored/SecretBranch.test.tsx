// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor, within } from "@testing-library/react";
import { secretBranchNodeId, secretBranchProgress } from "@/adventure/data/v2/skillSecretBranch";
import { skillSecretSlotStatus } from "@/adventure/data/v2/skillSecretLoadout";
import { emptySkillSecretSave, type SkillSecretSave } from "@/adventure/data/v2/skillSecretSave";
import { skillSecretTargetsForPool } from "@/adventure/data/v2/skillSecretTargets";
import type { SkillSecretsView } from "../skillSecrets/skillSecretViewModel";
import { SecretBranchDetail } from "./SecretBranchDetail";
import { SecretBranchLayer } from "./SecretBranchLayer";
import { SecretMasteryBar } from "./SecretMasteryBar";
import { SecretTargetDialog } from "./SecretTargetDialog";
import { buildSecretBranchModel } from "./secretBranchModel";
import { useSecretBranch, type SecretBranchController } from "./useSecretBranch";

const mocks = vi.hoisted(() => ({ confirmGameAction: vi.fn() }));
vi.mock("@/components/ui/gameDialog", () => ({ confirmGameAction: mocks.confirmGameAction }));

const VENOM = "venom_colony";
const node = (kind: Parameters<typeof secretBranchNodeId>[1]) => secretBranchNodeId(VENOM, kind);
/** patch.branch는 프리셋 1의 가지다. */
const viewOf = (
  { branch, ...patch }: Partial<SkillSecretSave> & { branch?: string[] } = {},
  equippedSkillIds: string[] = [],
  gold = 5_000_000,
): SkillSecretsView => {
  const save = { ...emptySkillSecretSave(), ...patch, ...(branch ? { branchPresets: [branch, [], [], [], []] } : {}) };
  return {
    save,
    branch: { ...secretBranchProgress(save, 0), refundGoldCost: 500_000 },
    slotStatus: skillSecretSlotStatus(save, equippedSkillIds as never),
    equippedSkillIds: equippedSkillIds as never,
    wallet: { gold, bankedGold: 0 },
    poolMaterials: {},
  };
};
const controllerOf = (view: SkillSecretsView, extra: Partial<SecretBranchController> = {}): SecretBranchController => ({
  view,
  presetIndex: 0,
  loadError: "",
  reload: vi.fn(),
  busy: false,
  notice: null,
  allocate: vi.fn(async () => undefined),
  refund: vi.fn(async () => undefined),
  setTarget: vi.fn(async () => undefined),
  ...extra,
});

afterEach(() => { cleanup(); mocks.confirmGameAction.mockReset(); });

describe("지도 위 룬 가지", () => {
  it("무리마다 네 칸을 그리고 상태를 이름에 싣는다", () => {
    const onSelect = vi.fn();
    const model = buildSecretBranchModel({ ...emptySkillSecretSave(), branchPresets: [[node("search")]] }, 0);
    const { container } = render(<svg><SecretBranchLayer model={model} selectedId={null} onSelect={onSelect} search="" /></svg>);
    expect(container.querySelectorAll("[data-secret-branch-node]")).toHaveLength(48);
    expect(screen.getByRole("button", { name: "룬 가지 선택: 맹독 군락 · 룬 탐색 · 찍음" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "룬 가지 선택: 맹독 군락 · 표적 지정 · 찍을 수 있음" })).toBeTruthy();
    const locked = screen.getByRole("button", { name: "룬 가지 선택: 철갑 군단 · 정련 · 잠김" });
    // 잠긴 칸은 색으로 알리고 전체를 흐리게 하지 않는다.
    expect(locked.getAttribute("opacity")).toBeNull();
    expect(locked.getAttribute("data-secret-branch-state")).toBe("locked");
    fireEvent.click(locked);
    expect(onSelect).toHaveBeenCalledWith("secret-iron_legion-refine");
  });

  it("노드를 찾는 중에는 맞지 않는 칸을 흐리게 한다", () => {
    const model = buildSecretBranchModel(emptySkillSecretSave(), 0);
    const { container } = render(<svg><SecretBranchLayer model={model} selectedId={null} onSelect={vi.fn()} search="정련" /></svg>);
    expect(container.querySelector(`[data-secret-branch-node="${node("refine")}"]`)?.getAttribute("opacity")).toBeNull();
    expect(container.querySelector(`[data-secret-branch-node="${node("search")}"]`)?.getAttribute("opacity")).toBe("0.3");
  });
});

describe("탐색 숙련 막대", () => {
  it("다음 포인트까지의 숙련과 남은 탐색 포인트를 보인다", () => {
    render(<SecretMasteryBar progress={secretBranchProgress({ mastery: 7, branchPresets: [[node("search")]] }, 0)} />);
    const bar = screen.getByRole("region", { name: "탐색 숙련" });
    expect(bar.textContent).toContain("다음 포인트까지 2 / 8");
    expect(bar.textContent).toContain("남은 탐색 포인트 2 / 3");
    expect(within(bar).getByRole("progressbar").getAttribute("aria-valuenow")).toBe("2");
  });

  it("포인트를 모두 얻으면 그렇게 적는다", () => {
    render(<SecretMasteryBar progress={secretBranchProgress({ mastery: 99_999, branchPresets: [[]] }, 0)} />);
    expect(screen.getByRole("region", { name: "탐색 숙련" }).textContent).toContain("탐색 포인트를 모두 얻었습니다");
  });
});

describe("가지 노드 상세", () => {
  it("찍을 수 있는 칸: 효과와 필요한 포인트, 그 무리의 대상 스킬을 보이고 찍는다", () => {
    const controller = controllerOf(viewOf({}, ["v2c_rogue_poison"]));
    render(<SecretBranchDetail controller={controller} nodeId={node("search")} />);
    const detail = screen.getByRole("region", { name: "룬 가지 상세" });
    expect(detail.textContent).toContain("1/1,500");
    expect(detail.textContent).toContain("남은 탐색 포인트 2");
    const targets = within(detail).getByRole("list", { name: "맹독 군락 대상 스킬" });
    expect(within(targets).getAllByRole("listitem")).toHaveLength(skillSecretTargetsForPool(VENOM).length);
    expect(within(targets).getAllByRole("listitem")[0].textContent).toContain("독침");
    expect(within(targets).getAllByRole("listitem")[0].textContent).toContain("장착 중");
    fireEvent.click(within(detail).getByRole("button", { name: "찍기 · 탐색 포인트 1" }));
    expect(controller.allocate).toHaveBeenCalledWith(node("search"));
  });

  it("잠긴 칸은 이유를 적고 찍기를 막는다", () => {
    render(<SecretBranchDetail controller={controllerOf(viewOf())} nodeId={node("refine")} />);
    const detail = screen.getByRole("region", { name: "룬 가지 상세" });
    expect(detail.textContent).toContain("룬 탐색을 먼저 찍어야 합니다.");
    expect((within(detail).getByRole("button", { name: "찍기 · 탐색 포인트 1" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("되돌리기는 골드를 확인받고, 탐색은 딸린 칸까지 칸 수만큼의 골드로 함께 되돌린다", async () => {
    const controller = controllerOf(viewOf({ branch: [node("search"), node("target")] }));
    const { rerender } = render(<SecretBranchDetail controller={controller} nodeId={node("target")} />);
    mocks.confirmGameAction.mockResolvedValueOnce(true);
    fireEvent.click(screen.getByRole("button", { name: "되돌리기 · 골드 500,000" }));
    await waitFor(() => expect(controller.refund).toHaveBeenCalledWith(node("target")));
    expect(mocks.confirmGameAction.mock.calls[0][0].message).toContain("탐색 포인트 1을 돌려받습니다");
    rerender(<SecretBranchDetail controller={controller} nodeId={node("search")} />);
    mocks.confirmGameAction.mockResolvedValueOnce(true);
    fireEvent.click(screen.getByRole("button", { name: "2칸 되돌리기 · 골드 1,000,000" }));
    await waitFor(() => expect(controller.refund).toHaveBeenCalledWith(node("search")));
    expect(mocks.confirmGameAction.mock.calls[1][0].message).toContain("탐색 포인트 2를 돌려받습니다");
  });

  it("골드가 모자라면 되돌리기를 막고 알린다", () => {
    render(<SecretBranchDetail controller={controllerOf(viewOf({ branch: [node("search")] }, [], 499_999))} nodeId={node("search")} />);
    expect((screen.getByRole("button", { name: "되돌리기 · 골드 500,000" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByRole("region", { name: "룬 가지 상세" }).textContent).toContain("골드가 모자랍니다");
  });

  it("표적 지정을 찍었으면 표적을 보이고 표적 창을 연다", async () => {
    const controller = controllerOf(viewOf({ branch: [node("search"), node("target")], targets: { [VENOM]: "v2c_rogue_poison" } }));
    render(<SecretBranchDetail controller={controller} nodeId={node("target")} />);
    expect(screen.getByRole("region", { name: "룬 가지 상세" }).textContent).toContain("표적: 독침");
    fireEvent.click(screen.getByRole("button", { name: "표적 고르기" }));
    const dialog = screen.getByRole("dialog", { name: "맹독 군락 표적 고르기" });
    fireEvent.click(within(dialog).getByRole("button", { name: /만독개화/ }));
    await waitFor(() => expect(controller.setTarget).toHaveBeenCalledWith(VENOM, "v2c_myriadvenom_mutation"));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });
});

describe("표적 창", () => {
  it("장착한 스킬이 위에 오고, 지금 표적을 표시하고, 표적을 비울 수 있다", () => {
    const targets = skillSecretTargetsForPool(VENOM);
    const last = targets.at(-1)!;
    const onPick = vi.fn();
    render(<SecretTargetDialog poolId={VENOM} equippedSkillIds={[last.skillIds[0]]} currentTargetId={targets[0].id} busy={false} onPick={onPick} onClose={vi.fn()} />);
    const dialog = screen.getByRole("dialog", { name: "맹독 군락 표적 고르기" });
    const choices = within(dialog).getAllByRole("button", { pressed: false }).concat(within(dialog).getAllByRole("button", { pressed: true }));
    expect(choices.length).toBeGreaterThanOrEqual(targets.length);
    const names = within(dialog).getAllByRole("button").map((button) => button.textContent ?? "");
    const firstTarget = names.findIndex((name) => name.includes(last.name));
    const second = names.findIndex((name) => name.includes(targets[0].name));
    expect(firstTarget).toBeGreaterThanOrEqual(0);
    expect(firstTarget).toBeLessThan(second);
    expect(names[firstTarget]).toContain("장착 중");
    expect(within(dialog).getByRole("button", { pressed: true }).textContent).toContain(targets[0].name);
    fireEvent.click(within(dialog).getByRole("button", { name: "표적 없음" }));
    expect(onPick).toHaveBeenCalledWith(null);
  });
});

describe("가지 요청", () => {
  it("찍기·되돌리기·표적 요청에 켜진 탐사망 프리셋 번호를 싣는다", async () => {
    const view = viewOf();
    const fetchMock = vi.fn(async () => Response.json({ ok: true, ...view }));
    vi.stubGlobal("fetch", fetchMock);
    const { result } = renderHook(() => useSecretBranch({ initial: view, fetchOnMount: false, presetIndex: 3 }));
    expect(result.current.presetIndex).toBe(3);
    await act(() => result.current.allocate(node("search")));
    await act(() => result.current.refund(node("search")));
    await act(() => result.current.setTarget(VENOM, null));
    const bodies = fetchMock.mock.calls.map((call) => JSON.parse((call as unknown as [string, RequestInit])[1].body as string));
    expect(bodies).toEqual([
      { action: "branch_allocate", nodeId: node("search"), presetIndex: 3 },
      { action: "branch_refund", nodeId: node("search"), presetIndex: 3 },
      { action: "set_target", poolId: VENOM, targetId: null, presetIndex: 3 },
    ]);
    vi.unstubAllGlobals();
  });
});
