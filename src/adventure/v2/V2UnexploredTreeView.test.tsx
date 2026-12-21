// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { V2UnexploredTreeView } from "./V2UnexploredTreeView";
import type { SkillSecretsView } from "./skillSecrets/skillSecretViewModel";
import { secretBranchProgress } from "@/adventure/data/v2/skillSecretBranch";
import { emptySkillSecretSave } from "@/adventure/data/v2/skillSecretSave";
import type { UnexploredClientSnapshot } from "./unexploredTreeModel";
import { SUMMON_SCROLL_MATERIAL_ID } from "@/adventure/data/v2/coopBosses";
import { UNEXPLORED_NODES, shortestUnexploredPath } from "@/adventure/data/v2/unexploredTree";
import { UNEXPLORED_FINAL_BOSS_SUMMON_STONE } from "@/adventure/data/v2/unexploredFinalBoss";
import {
  UNEXPLORED_BOSS_CORE_MATERIAL,
  UNEXPLORED_BOSS_IDS,
  UNEXPLORED_BOSSES,
  UNEXPLORED_SUMMON_STONE_GOLD_COST,
  UNEXPLORED_SUMMON_STONE_SCROLL_COST,
} from "@/adventure/data/v2/unexploredBosses";

const mocks = vi.hoisted(() => ({
  notifySystem: vi.fn(),
  applyResourcePatch: vi.fn(),
  confirmGameAction: vi.fn(async () => true),
}));

vi.mock("./GameResourceContext", () => ({
  useGameResourceState: () => ({ applyResourcePatch: mocks.applyResourcePatch }),
}));

vi.mock("@/adventure/v2/RewardToastProvider", () => ({
  useSystemToast: () => ({ notifySystem: mocks.notifySystem }),
}));
vi.mock("@/components/ui/gameDialog", () => ({
  confirmGameAction: mocks.confirmGameAction,
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  mocks.notifySystem.mockClear();
  mocks.applyResourcePatch.mockClear();
  mocks.confirmGameAction.mockReset().mockResolvedValue(true);
});

const SNAPSHOT: UnexploredClientSnapshot = {
  level: 100,
  eligible: true,
  earnedPoints: 3,
  spentPoints: 2,
  explorationXp: 10,
  xpPoints: 3,
  nextPointCost: 100,
  nextPointRemaining: 90,
  explorationGrade: 0,
  gradeXp: 0,
  gradeXpCost: 15_000,
  gradeBonusPoints: 0,
  nextGradePointGrade: 5,
  presetSlotCount: 3,
  presetUnlockGrades: [0, 0, 0, 10, 40],
  traceCap: 2_500,
  selectedNodeIds: ["start", "inner-0-0"],
  activePresetIndex: 0,
  nodePresets: [["start", "inner-0-0"], [], []],
  difficulty: 95,
  difficultyIncrease: 0,
  difficultyCap: 130,
  encounterShares: [{ kind: "base", share: 100 }],
  rewardSummary: {
    gold: 0,
    baseMaterial: 0,
    equipment: 0,
    quality: 0,
    specialMaterial: 0,
    rare: 0,
    rareCopyChancePct: 0,
    traceExtraChancePct: 0,
    basePoolRewardPct: 0,
    conversion: null,
  },
  effects: { traceEnabled: false },
  traces: {},
  gold: 0,
  bankedGold: 0,
  materials: {},
  achievementIds: [],
  refundGoldCost: 500_000,
  summonStoneCraftCost: {
    baseGoldCost: UNEXPLORED_SUMMON_STONE_GOLD_COST,
    goldCost: UNEXPLORED_SUMMON_STONE_GOLD_COST,
    liberationDiscountPct: 0,
  },
};

function openUnexploredTab(
  name: "탐사망" | "탐사 업적" | "흔적 보관함" | "우두머리 핵 제작소",
) {
  fireEvent.click(screen.getByRole("tab", { name }));
}

describe("V2UnexploredTreeView", () => {
  it("30포인트를 채운 계정에는 탐사 등급과 다음 등급·다음 추가 포인트를 보여 준다", () => {
    render(
      <V2UnexploredTreeView
        initialSnapshot={{
          ...SNAPSHOT,
          xpPoints: 30,
          explorationXp: 301_234,
          nextPointCost: 0,
          nextPointRemaining: 0,
          explorationGrade: 20,
          gradeXp: 1_234,
          gradeBonusPoints: 2,
          nextGradePointGrade: 30,
          presetSlotCount: 4,
          traceCap: 3_500,
        }}
        onBack={vi.fn()}
      />,
    );

    expect(screen.getByText("탐사 등급")).toBeTruthy();
    expect(screen.getByText("20등급")).toBeTruthy();
    expect(screen.getByText("다음 등급까지 1,234 / 15,000")).toBeTruthy();
    expect(screen.getByText("탐사 포인트 +1: 30등급")).toBeTruthy();
    expect(screen.queryByText("탐사 경험치")).toBeNull();

    openUnexploredTab("흔적 보관함");
    expect(screen.getByText(/군마다 3,500개까지 보관합니다/)).toBeTruthy();
  });

  it("30포인트 전에는 다음 포인트까지의 탐사 경험치를 보여 준다", () => {
    render(<V2UnexploredTreeView initialSnapshot={SNAPSHOT} onBack={vi.fn()} />);

    expect(screen.getByText("탐사 경험치")).toBeTruthy();
    expect(screen.getByText("10 / 100")).toBeTruthy();
    expect(screen.queryByText("탐사 등급")).toBeNull();
  });

  it("잠긴 프리셋 칸은 필요한 탐사 등급을 적고 누를 수 없다", () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    render(
      <V2UnexploredTreeView
        initialSnapshot={{ ...SNAPSHOT, explorationGrade: 12, presetSlotCount: 4 }}
        onBack={vi.fn()}
      />,
    );
    const presets = screen.getByRole("group", { name: "개척 노드 프리셋" });

    const fourth = within(presets).getByRole("button", { name: "프리셋 4" }) as HTMLButtonElement;
    expect(fourth.disabled).toBe(false);
    const fifth = within(presets).getByRole("button", {
      name: "프리셋 5, 탐사 40등급 필요",
    }) as HTMLButtonElement;
    expect(fifth.disabled).toBe(true);
    expect(within(fifth).getByText("탐사 40등급")).toBeTruthy();
    fireEvent.click(fifth);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("shows three independent presets and applies the server's switched allocation", async () => {
    const fetchMock = vi.fn(async () => Response.json({ ok: true, snapshot: {
      ...SNAPSHOT, activePresetIndex: 1, spentPoints: 0, selectedNodeIds: [],
    } }));
    vi.stubGlobal("fetch", fetchMock);
    render(<V2UnexploredTreeView initialSnapshot={SNAPSHOT} onBack={vi.fn()} />);
    const presets = screen.getByRole("group", { name: "개척 노드 프리셋" });
    expect(within(presets).getAllByRole("button")).toHaveLength(5);
    expect(
      within(presets).getAllByRole("button").filter((button) => !(button as HTMLButtonElement).disabled),
    ).toHaveLength(3);
    expect(within(presets).getByRole("button", { name: "프리셋 1" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(within(presets).getByRole("button", { name: "프리셋 1" }));
    expect(fetchMock).not.toHaveBeenCalled();

    fireEvent.click(within(presets).getByRole("button", { name: "프리셋 2" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "프리셋 2" }).getAttribute("aria-pressed")).toBe("true"));
    expect(screen.getByText("0 / 3")).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledWith("/api/v2/unexplored", expect.objectContaining({
      method: "POST", body: JSON.stringify({ action: "switch_preset", presetIndex: 1, expectedPresetIndex: 0 }),
    }));
    expect(mocks.confirmGameAction).not.toHaveBeenCalled();
  });

  it("keeps the active allocation on a failed switch and unlocks its controls", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ error: "preset_changed" }, { status: 409 })));
    render(<V2UnexploredTreeView initialSnapshot={SNAPSHOT} onBack={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "프리셋 2" }));
    await waitFor(() => expect(mocks.notifySystem).toHaveBeenCalledWith(expect.stringContaining("새로고침"), "error"));
    expect(screen.getByRole("button", { name: "프리셋 1" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByText("2 / 3")).toBeTruthy();
    expect((screen.getByRole("button", { name: "프리셋 2" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("locks switching and resetting while the previous mutation is pending", async () => {
    let resolve!: (response: Response) => void;
    const fetchMock = vi.fn(() => new Promise<Response>((done) => { resolve = done; }));
    vi.stubGlobal("fetch", fetchMock);
    render(<V2UnexploredTreeView initialSnapshot={SNAPSHOT} onBack={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "프리셋 2" }));
    fireEvent.click(screen.getByRole("button", { name: "프리셋 3" }));
    fireEvent.click(screen.getByRole("button", { name: "초기화" }));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(mocks.confirmGameAction).not.toHaveBeenCalled();
    expect((screen.getByRole("button", { name: "프리셋 3" }) as HTMLButtonElement).disabled).toBe(true);
    resolve(Response.json({ ok: true, snapshot: { ...SNAPSHOT, activePresetIndex: 1, selectedNodeIds: [], spentPoints: 0 } }));
    await waitFor(() => expect((screen.getByRole("button", { name: "프리셋 3" }) as HTMLButtonElement).disabled).toBe(false));
  });

  it("names the active preset in reset confirmation and prevents switching before confirmation completes", async () => {
    let resolve!: (confirmed: boolean) => void;
    mocks.confirmGameAction.mockImplementationOnce(() => new Promise<boolean>((done) => { resolve = done; }));
    const fetchMock = vi.fn(async () => Response.json({ ok: true, snapshot: {
      ...SNAPSHOT, activePresetIndex: 2, selectedNodeIds: ["start"], spentPoints: 1,
    } }));
    vi.stubGlobal("fetch", fetchMock);
    render(<V2UnexploredTreeView initialSnapshot={{ ...SNAPSHOT, activePresetIndex: 2 }} onBack={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "초기화" }));
    expect(mocks.confirmGameAction).toHaveBeenCalledWith(expect.objectContaining({ title: "프리셋 3 초기화" }));
    fireEvent.click(screen.getByRole("button", { name: "프리셋 2" }));
    expect(fetchMock).not.toHaveBeenCalled();
    resolve(true);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith("/api/v2/unexplored", expect.objectContaining({
      body: JSON.stringify({ action: "reset", expectedPresetIndex: 2 }),
    })));
  });

  it("blocks preset switching below the required level", () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    render(<V2UnexploredTreeView initialSnapshot={{ ...SNAPSHOT, eligible: false, level: 99 }} onBack={vi.fn()} />);
    const button = screen.getByRole("button", { name: "프리셋 2" });
    expect((button as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(button);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("초기화 비용과 보유 골드를 확인하고 취소하면 요청하지 않는다", async () => {
    mocks.confirmGameAction.mockResolvedValueOnce(false);
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    render(
      <V2UnexploredTreeView
        initialSnapshot={{
          ...SNAPSHOT,
          gold: 1_000_000,
          bankedGold: 500_000,
          spentPoints: 3,
          selectedNodeIds: ["start", "inner-0-0", "inner-1-0"],
        }}
        onBack={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "초기화" }));

    await waitFor(() => expect(mocks.confirmGameAction).toHaveBeenCalledWith({
      title: "프리셋 1 초기화",
      message: [
        "활성 노드 2개를 반환합니다.",
        "초기화 비용 1,000,000G",
        "현재 보유 골드 1,500,000G",
        "",
        "초기화한 노드 구성은 되돌릴 수 없습니다.",
      ].join("\n"),
      confirmLabel: "1,000,000G 사용 · 초기화",
      tone: "danger",
    }));
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    { gold: 0, bankedGold: 125_000 },
    { gold: 125_000, bankedGold: 0 },
  ])("초기화 후 서버의 보유·은행 잔액을 공용 상태에 반영한다: %j", async (wallet) => {
    const nextSnapshot = {
      ...SNAPSHOT,
      ...wallet,
      spentPoints: 1,
      selectedNodeIds: ["start"],
    };
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ ok: true, snapshot: nextSnapshot })));
    render(
      <V2UnexploredTreeView
        initialSnapshot={{ ...SNAPSHOT, gold: 125_000, bankedGold: 500_000 }}
        onBack={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "초기화" }));

    await waitFor(() => expect(screen.getByText("1 / 3")).toBeTruthy());
    expect(mocks.applyResourcePatch).toHaveBeenCalledWith(wallet);
  });

  it("초기화가 거절되면 공용 잔액을 변경하지 않는다", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json(
      { ok: false, error: "insufficient_gold" }, { status: 409 },
    )));
    render(<V2UnexploredTreeView initialSnapshot={SNAPSHOT} onBack={vi.fn()} />);

    fireEvent.click(screen.getByRole("button", { name: "초기화" }));

    await waitFor(() => expect(mocks.notifySystem).toHaveBeenCalledWith(
      "✗ 노드 반환에 필요한 골드가 부족합니다.", "error",
    ));
    expect(mocks.applyResourcePatch).not.toHaveBeenCalled();
    expect(screen.getByText("2 / 3")).toBeTruthy();
  });

  it.each([[2, 0, 7], [3, 1, 6]])("shows shortest route point shortage with earned=%s without allowing activation", (earnedPoints, available, shortfall) => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const { container } = render(<V2UnexploredTreeView initialSnapshot={{ ...SNAPSHOT, earnedPoints }} onBack={vi.fn()} />);
    fireEvent.click(container.querySelector('[data-unexplored-node="pool-iron_legion"]')!);
    expect(screen.getByText("최단 경로 · 탐사 포인트 7개 필요")).toBeTruthy();
    expect(screen.getByText(`사용 가능 ${available}개 · ${shortfall}개 부족`)).toBeTruthy();
    const button = screen.getByRole("button", { name: /활성화 불가/ });
    expect((button as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(button);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("포인트가 모자라도 예상 경로의 노드와 선을 지도에 표시한다 (건의 #951)", () => {
    const { container } = render(
      <V2UnexploredTreeView initialSnapshot={{ ...SNAPSHOT, earnedPoints: 2 }} onBack={vi.fn()} />,
    );
    fireEvent.click(container.querySelector('[data-unexplored-node="pool-iron_legion"]')!);

    expect(container.querySelectorAll('[data-unexplored-plan="route"]')).toHaveLength(7);
    expect(container.querySelectorAll('[data-unexplored-plan="activate"]')).toHaveLength(0);
    expect(
      container.querySelectorAll('[data-unexplored-edge][data-unexplored-edge-state="preview"]'),
    ).toHaveLength(7);
    expect(
      container
        .querySelector('[data-unexplored-node="inner-3-0"]')
        ?.getAttribute("aria-label"),
    ).toContain("예상 경로");
    expect((screen.getByRole("button", { name: /활성화 불가/ }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("포인트가 모자라도 경로를 찍은 뒤의 난이도와 상승분을 미리 알려 준다 (건의 #951)", () => {
    const difficultyNodes = UNEXPLORED_NODES.filter((node) =>
      node.effects.some((effect) => effect.kind === "difficulty_reward"),
    );
    const target = difficultyNodes.find((node) =>
      shortestUnexploredPath(node.id).filter((id) =>
        difficultyNodes.some((candidate) => candidate.id === id),
      ).length >= 2,
    )!;
    const onRoute = shortestUnexploredPath(target.id).flatMap((id) => {
      const node = difficultyNodes.find((candidate) => candidate.id === id);
      const effect = node?.effects.find((candidate) => candidate.kind === "difficulty_reward");
      return node && effect?.kind === "difficulty_reward"
        ? [{ name: node.name, difficulty: effect.difficulty }]
        : [];
    });
    const increase = onRoute.reduce((sum, node) => sum + node.difficulty, 0);
    const { container } = render(
      <V2UnexploredTreeView
        initialSnapshot={{ ...SNAPSHOT, earnedPoints: 1, spentPoints: 1, selectedNodeIds: ["start"] }}
        onBack={vi.fn()}
      />,
    );
    fireEvent.click(container.querySelector(`[data-unexplored-node="${target.id}"]`)!);

    const difficulty = screen.getByText("난이도", { selector: "p" }).parentElement!;
    expect(difficulty.textContent).toContain(`95 → ${95 + increase} (+${increase})`);
    expect(difficulty.textContent).toContain(
      `경로에서 난이도를 올리는 노드: ${onRoute
        .map((node) => `${node.name} +${node.difficulty}`)
        .join(" · ")}`,
    );
  });

  it("난이도가 그대로인 경로에는 상승분과 노드 목록을 붙이지 않는다", () => {
    const { container } = render(
      <V2UnexploredTreeView initialSnapshot={{ ...SNAPSHOT, earnedPoints: 9 }} onBack={vi.fn()} />,
    );
    fireEvent.click(container.querySelector('[data-unexplored-node="pool-iron_legion"]')!);

    const difficulty = screen.getByText("난이도", { selector: "p" }).parentElement!;
    expect(difficulty.textContent).toContain("95 → 95");
    expect(difficulty.textContent).not.toContain("(");
    expect(difficulty.textContent).not.toContain("경로에서 난이도를 올리는 노드");
  });

  it("shows affordable route cost and clears it when an active node is selected", () => {
    const { container } = render(<V2UnexploredTreeView initialSnapshot={{ ...SNAPSHOT, earnedPoints: 9 }} onBack={vi.fn()} />);
    fireEvent.click(container.querySelector('[data-unexplored-node="pool-iron_legion"]')!);
    expect(screen.getByText("최단 경로 · 탐사 포인트 7개 필요")).toBeTruthy();
    expect(screen.getByText("사용 가능 7개")).toBeTruthy();
    expect((screen.getByRole("button", { name: /7개 활성화/ }) as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(container.querySelector('[data-unexplored-node="inner-0-0"]')!);
    expect(screen.queryByText(/최단 경로 · 탐사 포인트/)).toBeNull();
  });

  it("검색어가 들어간 노드를 강조하고 나머지는 흐리게 표시한다", () => {
    const { container } = render(<V2UnexploredTreeView initialSnapshot={SNAPSHOT} onBack={vi.fn()} />);
    const nodeSearchState = (name: string) =>
      container
        .querySelector(`[data-unexplored-node="${UNEXPLORED_NODES.find((node) => node.name === name)!.id}"]`)!
        .getAttribute("data-unexplored-search");
    expect(nodeSearchState("골드 탐색")).toBeNull();

    fireEvent.change(screen.getByRole("searchbox", { name: "탐사 노드 검색" }), {
      target: { value: "골드" },
    });
    const goldCount = UNEXPLORED_NODES.filter(
      (node) => node.name.includes("골드") || node.description.includes("골드"),
    ).length;
    expect(container.querySelectorAll('[data-unexplored-search="match"]')).toHaveLength(goldCount);
    expect(nodeSearchState("골드 탐색")).toBe("match");
    expect(nodeSearchState("탐사 수익")).toBe("match");
    expect(nodeSearchState("재료 탐색")).toBe("dim");
    expect(screen.getByText(`검색 결과 ${goldCount}개`)).toBeTruthy();

    fireEvent.change(screen.getByRole("searchbox", { name: "탐사 노드 검색" }), {
      target: { value: "없는효과" },
    });
    expect(screen.getByText("일치하는 노드가 없습니다.")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "탐사 노드 검색 초기화" }));
    expect(nodeSearchState("재료 탐색")).toBeNull();
    expect(screen.queryByText(/검색 결과/)).toBeNull();
  });

  it("130단을 넘겨 찍은 난이도 노드를 점선으로 표시하고 보상 미적용을 안내한다", () => {
    const difficultyIds = UNEXPLORED_NODES.filter((node) =>
      node.effects.some((effect) => effect.kind === "difficulty_reward"),
    ).map((node) => node.id);
    const selectedNodeIds = [
      ...new Set([
        ...shortestUnexploredPath("deep-contract"),
        ...difficultyIds.flatMap((id) => shortestUnexploredPath(id)),
      ]),
    ];
    const lastId = difficultyIds.at(-1)!;
    const { container } = render(
      <V2UnexploredTreeView
        initialSnapshot={{
          ...SNAPSHOT,
          earnedPoints: 160,
          spentPoints: selectedNodeIds.length,
          selectedNodeIds,
        }}
        onBack={vi.fn()}
      />,
    );

    const lastNode = container.querySelector(`[data-unexplored-node="${lastId}"]`)!;
    expect(lastNode.getAttribute("data-unexplored-capped")).toBe("true");
    expect(lastNode.querySelector("circle")?.getAttribute("stroke-dasharray")).toBe("8 6");
    expect(
      container.querySelector(`[data-unexplored-node="${difficultyIds[0]}"]`)!
        .getAttribute("data-unexplored-capped"),
    ).toBeNull();
    expect(screen.getByText(/130단을 넘겨 보상이 덜 반영된 난이도 노드/)).toBeTruthy();

    fireEvent.click(lastNode);
    expect(screen.getByText(/130단을 넘겨 찍은 노드라 난이도와 보상이 적용되지 않고/)).toBeTruthy();
  });

  it("상한에 걸린 난이도 노드에서 먼저 반영을 누르면 반영 순서 변경을 요청한다", async () => {
    const difficultyIds = UNEXPLORED_NODES.filter((node) =>
      node.effects.some((effect) => effect.kind === "difficulty_reward"),
    ).map((node) => node.id);
    const selectedNodeIds = [
      ...new Set([
        ...shortestUnexploredPath("deep-contract"),
        ...difficultyIds.flatMap((id) => shortestUnexploredPath(id)),
      ]),
    ];
    const lastId = difficultyIds.at(-1)!;
    const initialSnapshot = {
      ...SNAPSHOT,
      earnedPoints: 160,
      spentPoints: selectedNodeIds.length,
      selectedNodeIds,
    };
    const fetchMock = vi.fn(async () => Response.json({ ok: true, snapshot: initialSnapshot }));
    vi.stubGlobal("fetch", fetchMock);
    const { container } = render(
      <V2UnexploredTreeView initialSnapshot={initialSnapshot} onBack={vi.fn()} />,
    );

    fireEvent.click(container.querySelector(`[data-unexplored-node="${difficultyIds[0]}"]`)!);
    expect(screen.getByRole("button", { name: "후순위로 미루기" })).toBeTruthy();

    fireEvent.click(container.querySelector(`[data-unexplored-node="${lastId}"]`)!);
    fireEvent.click(screen.getByRole("button", { name: "먼저 반영" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith("/api/v2/unexplored", expect.objectContaining({
      body: JSON.stringify({
        action: "difficulty_order",
        nodeId: lastId,
        placement: "first",
        expectedPresetIndex: 0,
      }),
    })));
  });

  it("최대 난이도를 고르면 변경을 요청하고 안내 문구가 고른 단수를 따른다", async () => {
    const difficultyIds = UNEXPLORED_NODES.filter((node) =>
      node.effects.some((effect) => effect.kind === "difficulty_reward"),
    ).map((node) => node.id);
    const selectedNodeIds = [
      ...new Set(difficultyIds.flatMap((id) => shortestUnexploredPath(id))),
    ];
    const initialSnapshot = {
      ...SNAPSHOT,
      earnedPoints: 160,
      spentPoints: selectedNodeIds.length,
      selectedNodeIds,
      difficulty: 130,
      difficultyIncrease: 35,
    };
    const fetchMock = vi.fn(async () => Response.json({
      ok: true,
      snapshot: { ...initialSnapshot, difficulty: 120, difficultyIncrease: 25, difficultyCap: 120 },
    }));
    vi.stubGlobal("fetch", fetchMock);
    const { container } = render(
      <V2UnexploredTreeView initialSnapshot={initialSnapshot} onBack={vi.fn()} />,
    );

    const select = screen.getByRole("combobox", { name: "최대 난이도" }) as HTMLSelectElement;
    expect(select.value).toBe("130");
    expect([...select.options].map((option) => option.value)).toEqual(
      ["120", "121", "122", "123", "124", "125", "126", "127", "128", "129", "130"],
    );
    expect(screen.queryByText(/보상이 덜 반영된 난이도 노드/)).toBeNull();

    fireEvent.change(select, { target: { value: "120" } });
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith("/api/v2/unexplored", expect.objectContaining({
      body: JSON.stringify({
        action: "difficulty_cap",
        cap: 120,
        expectedPresetIndex: 0,
      }),
    })));
    await waitFor(() => expect(select.value).toBe("120"));
    expect(screen.getByText(/120단을 넘겨 보상이 덜 반영된 난이도 노드/)).toBeTruthy();

    fireEvent.click(container.querySelector(`[data-unexplored-node="${difficultyIds.at(-1)!}"]`)!);
    expect(screen.getByText(/120단을 넘겨 찍은 노드라 난이도와 보상이 적용되지 않고/)).toBeTruthy();
  });

  it("특화 노드를 선택하면 연결 몬스터와 획득 가능한 전용 아이템을 표시한다", () => {
    const { container } = render(
      <V2UnexploredTreeView initialSnapshot={SNAPSHOT} onBack={vi.fn()} />,
    );

    fireEvent.click(
      container.querySelector('[data-unexplored-node="pool-iron_legion"]')!,
    );

    const rewards = screen.getByRole("region", {
      name: "철갑 군단 획득 가능 아이템",
    });
    expect(
      within(rewards).getByText(
        "대상 몬스터 · 철갑 방패병 · 철갑 창병 · 철갑 파쇄병",
      ),
    ).toBeTruthy();
    expect(within(rewards).getByText("강화 철편")).toBeTruthy();
    expect(within(rewards).getByText("기본 1% · 집중 1.5%")).toBeTruthy();
    expect(within(rewards).getByText("철성 파쇄검")).toBeTruthy();
    expect(within(rewards).getByText("기본 0.1% · 집중 0.2%")).toBeTruthy();
    expect(within(rewards).getByText("철갑 전열갑")).toBeTruthy();
    expect(within(rewards).getByText("철갑 방패병 처치 시 · 기본 0.4% · 집중 0.6%")).toBeTruthy();
  });

  it("룬 가지를 지도에 그리고, 칸을 고르면 가지 상세를 보인다", () => {
    const save = { ...emptySkillSecretSave(), branchPresets: [["secret-red_berserkers-search"], [], [], [], []] };
    const secretView: SkillSecretsView = {
      save,
      branch: { ...secretBranchProgress(save, 0), refundGoldCost: 500_000 },
      slotStatus: [],
      equippedSkillIds: [],
      wallet: { gold: 0, bankedGold: 0 },
      poolMaterials: {},
    };
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const { container } = render(
      <V2UnexploredTreeView initialSnapshot={SNAPSHOT} initialSecretView={secretView} onBack={vi.fn()} />,
    );

    expect(container.querySelectorAll("[data-unexplored-node]")).toHaveLength(160);
    expect(container.querySelectorAll("[data-secret-branch-node]")).toHaveLength(48);
    expect(screen.getByRole("region", { name: "탐색 숙련" }).textContent).toContain("남은 탐색 포인트 1 / 2");
    expect(screen.queryByRole("region", { name: "룬 가지 상세" })).toBeNull();

    fireEvent.click(container.querySelector('[data-secret-branch-node="secret-red_berserkers-target"]')!);
    const detail = screen.getByRole("region", { name: "룬 가지 상세" });
    expect(detail.textContent).toContain("붉은 광전대 · 표적 지정");
    expect(within(detail).getByRole("button", { name: "찍기 · 탐색 포인트 1" })).toBeTruthy();

    // 탐사망 노드를 고르면 가지 상세가 닫히고 노드 상세로 돌아온다.
    fireEvent.click(container.querySelector('[data-unexplored-node="pool-runaway_machines"]')!);
    expect(screen.queryByRole("region", { name: "룬 가지 상세" })).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("룬 가지는 켜진 탐사망 프리셋의 것을 그린다", () => {
    const save = { ...emptySkillSecretSave(), branchPresets: [[], [], ["secret-red_berserkers-search"], [], []] };
    const secretView: SkillSecretsView = {
      save,
      branch: { ...secretBranchProgress(save, 2), refundGoldCost: 500_000 },
      slotStatus: [],
      equippedSkillIds: [],
      wallet: { gold: 0, bankedGold: 0 },
      poolMaterials: {},
    };
    vi.stubGlobal("fetch", vi.fn());
    const { container } = render(
      <V2UnexploredTreeView initialSnapshot={{ ...SNAPSHOT, activePresetIndex: 2 }} initialSecretView={secretView} onBack={vi.fn()} />,
    );
    const stateOf = () =>
      container.querySelector('[data-secret-branch-node="secret-red_berserkers-search"]')?.getAttribute("data-secret-branch-state");
    expect(stateOf()).toBe("active");
    expect(screen.getByRole("region", { name: "탐색 숙련" }).textContent).toContain("남은 탐색 포인트 1 / 2");
    cleanup();
    const other = render(
      <V2UnexploredTreeView initialSnapshot={{ ...SNAPSHOT, activePresetIndex: 0 }} initialSecretView={secretView} onBack={vi.fn()} />,
    );
    expect(
      other.container.querySelector('[data-secret-branch-node="secret-red_berserkers-search"]')?.getAttribute("data-secret-branch-state"),
    ).toBe("available");
    expect(screen.getByRole("region", { name: "탐색 숙련" }).textContent).toContain("남은 탐색 포인트 2 / 2");
  });

  it("룬 저장을 받지 못했으면 가지를 그리지 않는다", () => {
    const { container } = render(<V2UnexploredTreeView initialSnapshot={SNAPSHOT} onBack={vi.fn()} />);
    expect(container.querySelectorAll("[data-secret-branch-node]")).toHaveLength(0);
    expect(screen.queryByRole("region", { name: "탐색 숙련" })).toBeNull();
  });

  it("보스 연결 몬스터군도 재료와 특화 세트 장비를 표시한다", () => {
    const { container } = render(
      <V2UnexploredTreeView initialSnapshot={SNAPSHOT} onBack={vi.fn()} />,
    );

    fireEvent.click(
      container.querySelector('[data-unexplored-node="pool-runaway_machines"]')!,
    );

    const rewards = screen.getByRole("region", {
      name: "폭주 기계 획득 가능 아이템",
    });
    expect(within(rewards).getByText("과열 동력핵")).toBeTruthy();
    expect(within(rewards).queryByText("철성 파쇄검")).toBeNull();
    expect(within(rewards).getByText("과열 추진화")).toBeTruthy();
    expect(within(rewards).getByText("연격 구동완갑")).toBeTruthy();
    expect(within(rewards).getByText("폭주 동력환")).toBeTruthy();
  });

  it("흔적 보관함에서 획득 해금 조건과 대상 몬스터를 안내한다", () => {
    const html = renderToStaticMarkup(
      <V2UnexploredTreeView initialSnapshot={SNAPSHOT} onBack={vi.fn()} />,
    );

    expect(html).toContain("우두머리의 흔적 노드를 활성화한 뒤");
    expect(html).toContain("모든 특화 몬스터를 처치하면 획득합니다.");
  });

  it("개인 소환 보스의 확정 보상과 독립 장비 확률을 소환 전에 안내한다", () => {
    const html = renderToStaticMarkup(
      <V2UnexploredTreeView initialSnapshot={SNAPSHOT} onBack={vi.fn()} />,
    );

    expect(html).toContain("기여 등급 없음");
    expect(html).toContain("우두머리 핵 1개 확정");
    expect(html).toContain("협동 주화 15개 확정");
    expect(html).toContain("30% · 10% · 0.5%");
    expect(html).toContain("각 장비 독립 판정");
  });

  it("renders the 160-node graph, point progress and opaque panels", () => {
    const html = renderToStaticMarkup(
      <V2UnexploredTreeView initialSnapshot={SNAPSHOT} onBack={vi.fn()} />,
    );

    expect(html.match(/data-unexplored-node=/g)).toHaveLength(160);
    expect(html).toContain("탐사 포인트");
    expect(html).toContain("2 / 3");
    expect(html).toContain("난이도 95");
    expect(html).toContain("bg-white");
    expect(html).toContain("bg-zinc-50");
    expect(html).not.toMatch(/bg-[^&quot;\s]*\/(40|70)/);
    const bareOpacityClasses = [...html.matchAll(/class="([^"]*)"/g)]
      .flatMap((match) => match[1].split(/\s+/))
      .filter((className) => className.startsWith("opacity-"));
    expect(bareOpacityClasses).toEqual([]);
  });

  it("renders misleading straight crossings as routed SVG paths", () => {
    const { container } = render(
      <V2UnexploredTreeView initialSnapshot={SNAPSHOT} onBack={vi.fn()} />,
    );

    const routed = container.querySelector(
      '[data-unexplored-edge="deep-tracking|deep-boss"]',
    );
    expect(routed?.tagName.toLowerCase()).toBe("path");
    expect(routed?.getAttribute("d")).toContain(" Q ");
  });

  it("uses a high-contrast color for node names in dark mode", () => {
    const html = renderToStaticMarkup(
      <V2UnexploredTreeView initialSnapshot={SNAPSHOT} onBack={vi.fn()} />,
    );

    expect(html).toContain("fill-zinc-700 dark:fill-zinc-200");
    expect(html).not.toContain('fill="#3f3f46"');
  });

  it("탐사망·탐사 업적·흔적 보관함·우두머리 핵 제작소를 독립 탭으로 표시한다", () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    render(<V2UnexploredTreeView initialSnapshot={SNAPSHOT} onBack={vi.fn()} />);

    expect(screen.getAllByRole("tab").map((tab) => tab.textContent)).toEqual([
      "탐사망",
      "탐사 업적",
      "흔적 보관함",
      "우두머리 핵 제작소",
    ]);
    expect(
      screen.getByRole("tab", { name: "탐사망" }).getAttribute("aria-selected"),
    ).toBe("true");
    expect(screen.getByRole("tabpanel", { name: "탐사망" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "초기화" })).toBeTruthy();

    openUnexploredTab("탐사 업적");

    expect(screen.getByRole("tabpanel", { name: "탐사 업적" })).toBeTruthy();
    expect(document.getElementById("unexplored-panel-tree")?.hidden).toBe(true);
    expect(screen.queryByRole("button", { name: "초기화" })).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("keeps progress visible but disables editing below level 100", () => {
    const html = renderToStaticMarkup(
      <V2UnexploredTreeView
        initialSnapshot={{ ...SNAPSHOT, level: 42, eligible: false }}
        onBack={vi.fn()}
      />,
    );

    expect(html).toContain("100레벨 달성 후 다시 입장할 수 있습니다");
    expect(html).toContain("2 / 3");
  });

  it("활성 공용 풀 카드에 공유 재료와 개척자 무기의 일반·집중 드랍률을 표시한다", () => {
    const html = renderToStaticMarkup(
      <V2UnexploredTreeView
        initialSnapshot={{
          ...SNAPSHOT,
          encounterShares: [
            { kind: "base", share: 70 },
            { kind: "pool", poolId: "iron_legion", share: 30 },
          ],
        }}
        onBack={vi.fn()}
      />,
    );

    expect(html).toContain("강화 철편");
    expect(html).toContain("재료 1% (집중 시 1.5%)");
    expect(html).toContain("철성 파쇄검");
    expect(html).toContain("무기 0.1% (집중 시 0.2%)");
  });

  it("활성 특화 풀 카드에 기본 몬스터 비중을, 보상 보정에 기본 몬스터 보상 감소를 표시한다", () => {
    const html = renderToStaticMarkup(
      <V2UnexploredTreeView
        initialSnapshot={{
          ...SNAPSHOT,
          encounterShares: [
            { kind: "base", share: 40 },
            { kind: "pool", poolId: "iron_legion", share: 30 },
            { kind: "pool", poolId: "mana_barrier", share: 30 },
          ],
          rewardSummary: { ...SNAPSHOT.rewardSummary, basePoolRewardPct: -25 },
        }}
        onBack={vi.fn()}
      />,
    );

    expect(html).toMatch(/기본 몬스터<\/span><strong>40%/);
    expect(html).toMatch(/기본 몬스터 보상<\/span><strong[^>]*>-25%/);
  });

  it("무기를 주지 않는 특화 풀에는 무기 없음을, 모두 그렇다면 무기를 주는 군을 표시한다", () => {
    const html = renderToStaticMarkup(
      <V2UnexploredTreeView
        initialSnapshot={{
          ...SNAPSHOT,
          encounterShares: [
            { kind: "base", share: 40 },
            { kind: "pool", poolId: "venom_colony", share: 30 },
            { kind: "pool", poolId: "bloodstained_dead", share: 30 },
          ],
        }}
        onBack={vi.fn()}
      />,
    );

    expect(html.match(/무기 없음/g)).toHaveLength(2);
    expect(html).toContain(
      "무기는 철갑 군단·마력 방벽체·재생 군체·붉은 광전대·수정 포격대·정밀 사냥단에서 나옵니다.",
    );
  });

  it("기본 몬스터 보상 감소가 없으면 그 줄을 숨긴다", () => {
    const html = renderToStaticMarkup(
      <V2UnexploredTreeView initialSnapshot={SNAPSHOT} onBack={vi.fn()} />,
    );

    expect(html).not.toContain("기본 몬스터 보상");
  });

  it("shows all thirteen exploration achievements with their completion state and reward", () => {
    render(
      <V2UnexploredTreeView
        initialSnapshot={{
          ...SNAPSHOT,
          achievementIds: ["first_personal_boss"],
        }}
        onBack={vi.fn()}
      />,
    );

    openUnexploredTab("탐사 업적");

    const list = screen.getByRole("list", { name: "탐사 업적" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(13);
    expect(
      within(list).getByRole("listitem", {
        name: "미개척지 보스 첫 처치 완료",
      }),
    ).toBeTruthy();
    expect(
      within(list).getByRole("listitem", {
        name: "추적 병기 처치 미완료",
      }),
    ).toBeTruthy();
    expect(within(list).getAllByText("탐사 포인트 +1")).toHaveLength(13);
  });

  it("replaces the full snapshot with the server response after activation", async () => {
    const nextSnapshot: UnexploredClientSnapshot = {
      ...SNAPSHOT,
      spentPoints: 3,
      selectedNodeIds: [...SNAPSHOT.selectedNodeIds, "inner-0-1"],
    };
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ ok: true, snapshot: nextSnapshot }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const { container } = render(
      <V2UnexploredTreeView initialSnapshot={SNAPSHOT} onBack={vi.fn()} />,
    );

    fireEvent.click(
      container.querySelector('[data-unexplored-node="inner-0-1"]')!,
    );
    fireEvent.click(
      screen.getByRole("button", {
        name: "탐사 포인트 1 사용 · 1개 활성화",
      }),
    );

    await waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/v2/unexplored",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ action: "activate_path", nodeId: "inner-0-1", expectedPresetIndex: 0 }),
      }),
    );
    await waitFor(() => expect(screen.getByText("3 / 3")).toBeTruthy());
    expect(mocks.notifySystem).toHaveBeenCalledWith(
      "✓ 탐사 노드 1개를 활성화했습니다.",
      "success",
    );
  });

  it("selects and activates every missing node on a distant shortest route", async () => {
    const selectedNodeIds = shortestUnexploredPath("pool-iron_legion");
    const ready = {
      ...SNAPSHOT,
      earnedPoints: 9,
    } satisfies UnexploredClientSnapshot;
    const nextSnapshot = {
      ...ready,
      spentPoints: selectedNodeIds.length,
      selectedNodeIds,
    } satisfies UnexploredClientSnapshot;
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ ok: true, snapshot: nextSnapshot }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const { container } = render(
      <V2UnexploredTreeView initialSnapshot={ready} onBack={vi.fn()} />,
    );

    fireEvent.click(
      container.querySelector('[data-unexplored-node="pool-iron_legion"]')!,
    );

    expect(
      container.querySelectorAll('[data-unexplored-plan="activate"]'),
    ).toHaveLength(7);
    fireEvent.click(
      screen.getByRole("button", {
        name: "탐사 포인트 7 사용 · 7개 활성화",
      }),
    );

    await waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/v2/unexplored",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({
          action: "activate_path",
          nodeId: "pool-iron_legion",
          expectedPresetIndex: 0,
        }),
      }),
    );
    await waitFor(() => expect(screen.getByText("9 / 9")).toBeTruthy());
  });

  it("selects and refunds the minimum disconnected active route in one request", async () => {
    const selectedNodeIds = shortestUnexploredPath("route-b-0");
    const ready = {
      ...SNAPSHOT,
      earnedPoints: 30,
      spentPoints: selectedNodeIds.length,
      selectedNodeIds,
      gold: 1_000_000,
    } satisfies UnexploredClientSnapshot;
    const nextSnapshot = {
      ...ready,
      spentPoints: selectedNodeIds.length - 2,
      selectedNodeIds: selectedNodeIds.slice(0, -2),
      gold: 0,
    } satisfies UnexploredClientSnapshot;
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ ok: true, snapshot: nextSnapshot }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const { container } = render(
      <V2UnexploredTreeView initialSnapshot={ready} onBack={vi.fn()} />,
    );

    fireEvent.click(
      container.querySelector('[data-unexplored-node="route-a-0"]')!,
    );

    expect(
      container.querySelectorAll('[data-unexplored-plan="refund"]'),
    ).toHaveLength(2);
    fireEvent.click(
      screen.getByRole("button", { name: "1,000,000G로 2개 반환" }),
    );

    await waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/v2/unexplored",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({
          action: "refund_path",
          nodeId: "route-a-0",
          expectedPresetIndex: 0,
        }),
      }),
    );
    await waitFor(() => expect(screen.getByText("9 / 30")).toBeTruthy());
    expect(mocks.applyResourcePatch).toHaveBeenCalledWith({ gold: 0, bankedGold: 0 });
  });

  it("흔적 보관함 상단에 보유 골드를 한 번 표시하고 제작식에는 실제 골드 비용만 표시한다", () => {
    const tracking = UNEXPLORED_BOSSES.tracking_weapon;
    render(
      <V2UnexploredTreeView
        initialSnapshot={{
          ...SNAPSHOT,
          selectedNodeIds: ["start", "deep-boss"],
          effects: { traceEnabled: true },
          gold: 1_000_000,
          bankedGold: 999_460_143_838,
          traces: { runaway_machines: 500, shadow_stalkers: 500 },
          materials: {
            v2_unexplored_runaway_machines_material: 10,
            v2_unexplored_shadow_stalkers_material: 10,
            [SUMMON_SCROLL_MATERIAL_ID]: UNEXPLORED_SUMMON_STONE_SCROLL_COST,
            [tracking.summonMaterialId]: 1,
          },
          summonStoneCraftCost: {
            baseGoldCost: UNEXPLORED_SUMMON_STONE_GOLD_COST,
            goldCost: 4_650_000,
            liberationDiscountPct: 7,
          },
        }}
        onBack={vi.fn()}
      />,
    );
    openUnexploredTab("흔적 보관함");

    const panel = screen.getByRole("tabpanel", { name: "흔적 보관함" });
    expect(within(panel).getByText("추적 병기 소환석")).toBeTruthy();
    expect(within(panel).getByText("폭주 기계 흔적")).toBeTruthy();
    expect(within(panel).getByText("그림자 추적자 흔적")).toBeTruthy();
    expect(within(panel).getAllByText("500 / 500").length).toBeGreaterThan(0);
    expect(within(panel).getAllByText("10 / 10").length).toBeGreaterThan(0);
    expect(within(panel).getAllByText("30 / 30").length).toBeGreaterThan(0);
    expect(within(panel).getByText("보유 골드").parentElement?.textContent).toContain(
      "999,461,143,838G",
    );
    expect(within(panel).getAllByText("4,650,000G")).toHaveLength(
      UNEXPLORED_BOSS_IDS.length,
    );
    expect(within(panel).queryByText("사용 가능 골드")).toBeNull();
    expect(within(panel).queryByText(/해방 할인/)).toBeNull();
    expect(within(panel).queryByText(/기본 .*실제/)).toBeNull();
  });

  it("큰 골드 잔액도 흔적 보관함 상단에만 표시한다", () => {
    render(
      <V2UnexploredTreeView
        initialSnapshot={{
          ...SNAPSHOT,
          gold: 1_001_901_043_838,
        }}
        onBack={vi.fn()}
      />,
    );
    openUnexploredTab("흔적 보관함");

    const panel = screen.getByRole("tabpanel", { name: "흔적 보관함" });
    const goldLabel = within(panel).getByText("보유 골드");
    const goldRow = goldLabel.parentElement;

    expect(goldRow?.textContent).toContain("1,001,901,043,838");
    expect(goldRow?.textContent).not.toContain("폭주 기계 흔적");
    expect(within(panel).getAllByText("보유 골드")).toHaveLength(1);
  });

  it("소환석 제작 비용은 서버가 계산한 할인 후 금액만 표시한다", () => {
    render(
      <V2UnexploredTreeView
        initialSnapshot={{
          ...SNAPSHOT,
          summonStoneCraftCost: {
            baseGoldCost: UNEXPLORED_SUMMON_STONE_GOLD_COST,
            goldCost: UNEXPLORED_SUMMON_STONE_GOLD_COST * 0.9,
            liberationDiscountPct: 10,
          },
        }}
        onBack={vi.fn()}
      />,
    );
    openUnexploredTab("흔적 보관함");

    const panel = screen.getByRole("tabpanel", { name: "흔적 보관함" });
    expect(
      within(panel).getAllByText(
        `${(UNEXPLORED_SUMMON_STONE_GOLD_COST * 0.9).toLocaleString()}G`,
      ),
    ).toHaveLength(UNEXPLORED_BOSS_IDS.length);
    expect(within(panel).queryByText(/해방 할인/)).toBeNull();
    expect(within(panel).queryByText(/기본 .*실제/)).toBeNull();
  });

  it("네트워크 오류 뒤 제작 재시도에 같은 requestId를 사용한다", async () => {
    const tracking = UNEXPLORED_BOSSES.tracking_weapon;
    const ready = {
      ...SNAPSHOT,
      selectedNodeIds: ["start", "deep-boss"],
      effects: { traceEnabled: true },
      gold: UNEXPLORED_SUMMON_STONE_GOLD_COST,
      traces: { runaway_machines: 500, shadow_stalkers: 500 },
      materials: {
        v2_unexplored_runaway_machines_material: 10,
        v2_unexplored_shadow_stalkers_material: 10,
        [SUMMON_SCROLL_MATERIAL_ID]: UNEXPLORED_SUMMON_STONE_SCROLL_COST,
      },
    } satisfies UnexploredClientSnapshot;
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            ok: true,
            idempotent: false,
            gold: 0,
            bankedGold: 0,
            materials: { [tracking.summonMaterialId]: 1 },
            traces: {},
            achievementIds: ["first_summon_stone_craft"],
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
      );
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal("crypto", { randomUUID: vi.fn(() => "craft-request-1") });
    render(<V2UnexploredTreeView initialSnapshot={ready} onBack={vi.fn()} />);

    openUnexploredTab("흔적 보관함");

    const craftButton = screen.getByRole("button", {
      name: "추적 병기 소환석 제작",
    });
    fireEvent.click(craftButton);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(craftButton.hasAttribute("disabled")).toBe(false));
    expect(mocks.applyResourcePatch).not.toHaveBeenCalled();
    fireEvent.click(craftButton);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));

    const bodies = fetchMock.mock.calls.map((call) =>
      JSON.parse((call[1] as RequestInit).body as string),
    );
    expect(bodies).toEqual([
      { bossId: "tracking_weapon", requestId: "craft-request-1" },
      { bossId: "tracking_weapon", requestId: "craft-request-1" },
    ]);
    await waitFor(() =>
      expect(mocks.applyResourcePatch).toHaveBeenCalledWith({ gold: 0, bankedGold: 0 }),
    );
  });

  it("잠긴 제작 버튼을 누르면 노드 활성화 안내를 표시하고 제작 요청은 보내지 않는다", async () => {
    const tracking = UNEXPLORED_BOSSES.tracking_weapon;
    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify({
          ok: true,
          sessionId: "personal-session",
          summonStonesLeft: 0,
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);
    render(
      <V2UnexploredTreeView
        initialSnapshot={{
          ...SNAPSHOT,
          level: 1,
          eligible: false,
          effects: { traceEnabled: false },
          materials: { [tracking.summonMaterialId]: 1 },
        }}
        onBack={vi.fn()}
      />,
    );

    openUnexploredTab("흔적 보관함");

    const craftButton = screen.getByRole("button", {
      name: "추적 병기 소환석 제작",
    });
    const summonButton = screen.getByRole("button", { name: "추적 병기 소환" });
    expect(craftButton.hasAttribute("disabled")).toBe(false);
    expect(craftButton.getAttribute("aria-disabled")).toBe("true");
    expect(summonButton.hasAttribute("disabled")).toBe(false);
    expect(
      screen.queryByText("우두머리의 흔적 노드를 활성화하면 제작할 수 있습니다."),
    ).toBeNull();
    fireEvent.click(craftButton);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(mocks.notifySystem).toHaveBeenCalledWith(
      "✗ 우두머리의 흔적 노드를 활성화하면 제작할 수 있습니다.",
      "error",
    );
    fireEvent.click(summonButton);
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/v2/unexplored/summon",
        expect.objectContaining({ method: "POST" }),
      ),
    );
  });

  it("처치한 적이 있는 보스는 위험도를 골라 소환하고, 고른 위험도의 변화와 보상을 보여 준다", async () => {
    const tracking = UNEXPLORED_BOSSES.tracking_weapon;
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) =>
      new Response(JSON.stringify({ ok: true, sessionId: "risky", summonStonesLeft: 0, riskTier: 4 }), {
        status: 200, headers: { "content-type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    render(
      <V2UnexploredTreeView
        initialSnapshot={{
          ...SNAPSHOT,
          materials: { [tracking.summonMaterialId]: 1 },
          achievementIds: ["defeat_tracking_weapon"],
          bossRisk: { tracking_weapon: 3 },
        }}
        onBack={vi.fn()}
      />,
    );

    openUnexploredTab("흔적 보관함");
    const panel = screen.getByRole("tabpanel", { name: "흔적 보관함" });
    const select = within(panel).getByRole("combobox", { name: "추적 병기 위험도" }) as HTMLSelectElement;
    expect([...select.options].map((option) => option.textContent)).toEqual([
      "위험도 0", "위험도 1", "위험도 2", "위험도 3", "위험도 4",
    ]);
    const card = select.closest("article") as HTMLElement;
    expect(within(card).getByText("최고 처치 위험도 3")).toBeTruthy();
    // 처치한 적이 없는 보스에는 위험도 선택이 없다.
    expect(within(panel).queryByRole("combobox", { name: "빙하 거수 위험도" })).toBeNull();

    fireEvent.change(select, { target: { value: "4" } });
    expect(within(card).getByText("체력 3배 · 공격·방어 1.32배")).toBeTruthy();
    expect(within(card).getByText("우두머리 핵 5개 · 고유 장비 품질 20% 이상 · 가장 드문 고유 0.9%")).toBeTruthy();

    fireEvent.click(within(panel).getByRole("button", { name: "추적 병기 소환" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toEqual({ bossId: "tracking_weapon", riskTier: 4 });
    await waitFor(() =>
      expect(mocks.notifySystem).toHaveBeenCalledWith("✓ 추적 병기(위험도 4)을 소환했습니다.", "success"),
    );
  });

  it("흔적 보관함 끝에 미답의 왕 카드를 두고, 여섯 우두머리를 다 잡기 전에는 소환을 잠근다", () => {
    render(
      <V2UnexploredTreeView
        initialSnapshot={{
          ...SNAPSHOT,
          achievementIds: ["defeat_tracking_weapon", "defeat_toxic_blood_lord"],
          materials: { [UNEXPLORED_BOSS_CORE_MATERIAL.id]: 12 },
          summonStoneCraftCost: { ...SNAPSHOT.summonStoneCraftCost, liberationDiscountPct: 7 },
        }}
        onBack={vi.fn()}
      />,
    );

    openUnexploredTab("흔적 보관함");
    const panel = screen.getByRole("tabpanel", { name: "흔적 보관함" });
    const card = within(panel).getByRole("article", { name: "미답의 왕" });
    expect(within(card).getByText("여섯 우두머리를 모두 처치하면 열립니다 (2/6)")).toBeTruthy();
    expect(within(card).getByText("12 / 30")).toBeTruthy();
    // 장비 해방 할인(7%)이 제작 골드에 반영된다.
    expect(within(card).getByText("9,300,000G")).toBeTruthy();
    expect(within(card).getByRole("button", { name: "미답의 왕 소환" }).hasAttribute("disabled")).toBe(true);
  });

  it("미답의 왕 소환석을 제작해도 여섯 우두머리 소환석의 제작 골드 표시는 바뀌지 않는다", async () => {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) =>
      new Response(
        JSON.stringify({
          ok: true,
          gold: 5,
          bankedGold: 0,
          materials: { [UNEXPLORED_FINAL_BOSS_SUMMON_STONE.id]: 1 },
          traces: SNAPSHOT.traces,
          achievementIds: ["first_summon_stone_craft"],
          baseGoldCost: 10_000_000,
          goldCost: 10_000_000,
          liberationDiscountPct: 0,
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);
    render(
      <V2UnexploredTreeView
        initialSnapshot={{
          ...SNAPSHOT,
          gold: 10_000_005,
          materials: { [UNEXPLORED_BOSS_CORE_MATERIAL.id]: 30 },
        }}
        onBack={vi.fn()}
      />,
    );

    openUnexploredTab("흔적 보관함");
    const panel = screen.getByRole("tabpanel", { name: "흔적 보관함" });
    const card = within(panel).getByRole("article", { name: "미답의 왕" });
    fireEvent.click(within(card).getByRole("button", { name: "미답의 왕 소환석 제작" }));

    await within(card).findByText("보유 1개 · 나만 전투");
    expect(fetchMock.mock.calls[0][0]).toBe("/api/v2/unexplored/craft");
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toMatchObject({ bossId: "unreached_king" });
    expect(mocks.notifySystem).toHaveBeenCalledWith("✓ 미답의 왕 소환석을 제작했습니다.", "success");
    const trackingCard = within(panel)
      .getByRole("button", { name: "추적 병기 소환석 제작" })
      .closest("article") as HTMLElement;
    expect(within(trackingCard).getByText(`${UNEXPLORED_SUMMON_STONE_GOLD_COST.toLocaleString()}G`)).toBeTruthy();
    expect(within(trackingCard).queryByText("10,000,000G")).toBeNull();
  });

  it("여섯 우두머리를 모두 처치했으면 미답의 왕을 위험도와 함께 소환한다", async () => {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) =>
      new Response(JSON.stringify({ ok: true, sessionId: "king", summonStonesLeft: 0, riskTier: 1 }), {
        status: 200, headers: { "content-type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    render(
      <V2UnexploredTreeView
        initialSnapshot={{
          ...SNAPSHOT,
          achievementIds: UNEXPLORED_BOSS_IDS.map((id) => `defeat_${id}` as const),
          materials: { [UNEXPLORED_FINAL_BOSS_SUMMON_STONE.id]: 1 },
          finalBoss: { defeated: true, bestRisk: 0, fruitPity: 4 },
        }}
        onBack={vi.fn()}
      />,
    );

    openUnexploredTab("흔적 보관함");
    const panel = screen.getByRole("tabpanel", { name: "흔적 보관함" });
    const card = within(panel).getByRole("article", { name: "미답의 왕" });
    expect(within(card).getByText("연속으로 못 얻은 처치 4/25")).toBeTruthy();
    fireEvent.change(within(card).getByRole("combobox", { name: "미답의 왕 위험도" }), { target: { value: "1" } });
    fireEvent.click(within(card).getByRole("button", { name: "미답의 왕 소환" }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
    expect(fetchMock.mock.calls[0][0]).toBe("/api/v2/unexplored/summon");
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toEqual({ bossId: "unreached_king", riskTier: 1 });
    await within(card).findByText("보유 0개 · 나만 전투");
    expect(mocks.notifySystem).toHaveBeenCalledWith("✓ 미답의 왕(위험도 1)을 소환했습니다.", "success");
  });

  it("소환 후 흔적 보관함에 머물러 남은 소환석을 이어서 소환한다", async () => {
    const tracking = UNEXPLORED_BOSSES.tracking_weapon;
    const onOpenCoopBosses = vi.fn();
    const fetchMock = vi
      .fn()
      .mockImplementationOnce(async () =>
        new Response(
          JSON.stringify({ ok: true, sessionId: "first", summonStonesLeft: 1 }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
      )
      .mockImplementationOnce(async () =>
        new Response(
          JSON.stringify({ ok: true, sessionId: "second", summonStonesLeft: 0 }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
      );
    vi.stubGlobal("fetch", fetchMock);
    render(
      <V2UnexploredTreeView
        initialSnapshot={{
          ...SNAPSHOT,
          materials: { [tracking.summonMaterialId]: 2 },
        }}
        onBack={vi.fn()}
        onOpenCoopBosses={onOpenCoopBosses}
      />,
    );

    openUnexploredTab("흔적 보관함");
    const panel = screen.getByRole("tabpanel", { name: "흔적 보관함" });
    const summonButton = within(panel).getByRole("button", {
      name: "추적 병기 소환",
    });
    const bossCard = summonButton.closest("article") as HTMLElement;

    fireEvent.click(summonButton);
    await within(bossCard).findByText("보유 1개 · 나만 전투");
    await waitFor(() => expect(summonButton.hasAttribute("disabled")).toBe(false));
    expect(onOpenCoopBosses).not.toHaveBeenCalled();
    expect(mocks.notifySystem).toHaveBeenCalledWith(
      "✓ 추적 병기을 소환했습니다.",
      "success",
    );

    fireEvent.click(summonButton);
    await within(bossCard).findByText("보유 0개 · 나만 전투");
    await waitFor(() => expect(summonButton.hasAttribute("disabled")).toBe(true));
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(onOpenCoopBosses).not.toHaveBeenCalled();

    fireEvent.click(
      within(panel).getByRole("button", { name: "협동 보스 목록" }),
    );
    expect(onOpenCoopBosses).toHaveBeenCalledTimes(1);
  });

  it("우두머리 핵 제작소는 일반 고유 8종과 드롭 전용 초희귀 4종을 구분한다", () => {
    const html = renderToStaticMarkup(
      <V2UnexploredTreeView
        initialSnapshot={{
          ...SNAPSHOT,
          materials: {
            [UNEXPLORED_BOSS_CORE_MATERIAL.id]: 25,
            v2_unexplored_runaway_machines_material: 75,
            v2_unexplored_shadow_stalkers_material: 75,
            v2_unexplored_iron_legion_material: 75,
            v2_unexplored_mana_barrier_material: 75,
          },
        }}
        onBack={vi.fn()}
      />,
    );

    expect(html).toContain("우두머리 핵 제작소");
    expect(html).toContain("보유 우두머리 핵 25개");
    for (const name of [
      "추적날 단검",
      "허상 가속화",
      "독혈 발톱",
      "응고독 반지",
      "빙하 파쇄망치",
      "얼어붙은 거갑",
      "마철 수호완갑",
      "봉인 결계환",
      "분광 사격완갑",
      "별궤 조준환",
      "불사왕의 대검",
      "맥동 광전완갑",
    ]) {
      expect(html).toContain(name);
    }
    for (const name of [
      "무한궤도 심장",
      "부패하지 않는 심장",
      "절대영도의 핵",
      "불괴의 성채갑",
      "무한초점 수정안",
      "영겁의 생명핵",
    ]) {
      expect(html).toContain(name);
    }
    expect(html.match(/0\.5% · 토벌 드롭 전용/g)).toHaveLength(6);
    expect(html.match(/aria-label="[^"]+ 확정 제작"/g)).toHaveLength(12);
    expect(html).toContain("25 / 8");
    expect(html).toContain("25 / 25");
    expect(html).toContain("75 / 25");
    expect(html).toContain("75 / 75");
  });

  it.each([
    ["핵", { v2_unexplored_runaway_machines_material: 25, v2_unexplored_shadow_stalkers_material: 25 }],
    ["첫 연결 재료", { [UNEXPLORED_BOSS_CORE_MATERIAL.id]: 8, v2_unexplored_shadow_stalkers_material: 25 }],
    ["둘째 연결 재료", { [UNEXPLORED_BOSS_CORE_MATERIAL.id]: 8, v2_unexplored_runaway_machines_material: 25 }],
  ])("%s 부족이면 일반 고유 확정 제작을 비활성화한다", (_label, materials) => {
    render(
      <V2UnexploredTreeView
        initialSnapshot={{ ...SNAPSHOT, materials }}
        onBack={vi.fn()}
      />,
    );

    openUnexploredTab("우두머리 핵 제작소");

    expect(
      screen.getByRole("button", { name: "추적날 단검 확정 제작" })
        .hasAttribute("disabled"),
    ).toBe(true);
  });

  it("확인을 취소하면 장비 제작 요청을 보내지 않는다", async () => {
    mocks.confirmGameAction.mockResolvedValueOnce(false);
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    render(
      <V2UnexploredTreeView
        initialSnapshot={{
          ...SNAPSHOT,
          materials: {
            [UNEXPLORED_BOSS_CORE_MATERIAL.id]: 8,
            v2_unexplored_runaway_machines_material: 25,
            v2_unexplored_shadow_stalkers_material: 25,
          },
        }}
        onBack={vi.fn()}
      />,
    );

    openUnexploredTab("우두머리 핵 제작소");

    fireEvent.click(
      screen.getByRole("button", { name: "추적날 단검 확정 제작" }),
    );

    await waitFor(() => expect(mocks.confirmGameAction).toHaveBeenCalledOnce());
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("확인한 장비를 제작하고 서버 재료 스냅샷과 획득 알림을 반영한다", async () => {
    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify({
          ok: true,
          idempotent: false,
          equipmentId: "v2_unexplored_tracking_blade_dagger",
          equipmentIid: "crafted-equipment-iid",
          materials: {},
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      )
    );
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal("crypto", {
      randomUUID: vi.fn(() => "equipment-craft-request-1"),
    });
    render(
      <V2UnexploredTreeView
        initialSnapshot={{
          ...SNAPSHOT,
          materials: {
            [UNEXPLORED_BOSS_CORE_MATERIAL.id]: 8,
            v2_unexplored_runaway_machines_material: 25,
            v2_unexplored_shadow_stalkers_material: 25,
          },
        }}
        onBack={vi.fn()}
      />,
    );

    openUnexploredTab("우두머리 핵 제작소");

    fireEvent.click(
      screen.getByRole("button", { name: "추적날 단검 확정 제작" }),
    );

    await waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
    expect(mocks.confirmGameAction).toHaveBeenCalledWith({
      title: "추적날 단검 확정 제작",
      message: "우두머리 핵 8개\n과열 동력핵 25개\n그림자 피막 25개",
      confirmLabel: "확정 제작",
      tone: "warning",
    });
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/v2/unexplored/equipment-craft",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({
          equipmentId: "v2_unexplored_tracking_blade_dagger",
          requestId: "equipment-craft-request-1",
        }),
      }),
    );
    await waitFor(() =>
      expect(screen.getByText("보유 우두머리 핵 0개")).toBeTruthy()
    );
    expect(mocks.notifySystem).toHaveBeenCalledWith(
      "✓ 추적날 단검을 제작했습니다.",
      "success",
    );
  });

  it("네트워크 오류 뒤 장비 제작 재시도에 같은 requestId를 사용한다", async () => {
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            ok: true,
            idempotent: true,
            equipmentId: "v2_unexplored_tracking_blade_dagger",
            equipmentIid: "crafted-equipment-iid",
            materials: {},
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
      );
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal("crypto", {
      randomUUID: vi.fn(() => "equipment-retry-request"),
    });
    render(
      <V2UnexploredTreeView
        initialSnapshot={{
          ...SNAPSHOT,
          materials: {
            [UNEXPLORED_BOSS_CORE_MATERIAL.id]: 8,
            v2_unexplored_runaway_machines_material: 25,
            v2_unexplored_shadow_stalkers_material: 25,
          },
        }}
        onBack={vi.fn()}
      />,
    );

    openUnexploredTab("우두머리 핵 제작소");

    const button = screen.getByRole("button", {
      name: "추적날 단검 확정 제작",
    });
    fireEvent.click(button);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(button.hasAttribute("disabled")).toBe(false));
    fireEvent.click(button);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));

    expect(
      fetchMock.mock.calls.map((call) =>
        JSON.parse((call[1] as RequestInit).body as string)
      ),
    ).toEqual([
      {
        equipmentId: "v2_unexplored_tracking_blade_dagger",
        requestId: "equipment-retry-request",
      },
      {
        equipmentId: "v2_unexplored_tracking_blade_dagger",
        requestId: "equipment-retry-request",
      },
    ]);
  });

  it("서버가 거절한 장비 제작은 다음 시도에 새 requestId를 사용한다", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ ok: false, error: "insufficient_boss_cores" }),
          { status: 409, headers: { "content-type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            ok: true,
            idempotent: false,
            equipmentId: "v2_unexplored_tracking_blade_dagger",
            equipmentIid: "crafted-equipment-iid",
            materials: {},
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
      );
    const randomUUID = vi
      .fn()
      .mockReturnValueOnce("rejected-equipment-request")
      .mockReturnValueOnce("replacement-equipment-request");
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal("crypto", { randomUUID });
    render(
      <V2UnexploredTreeView
        initialSnapshot={{
          ...SNAPSHOT,
          materials: {
            [UNEXPLORED_BOSS_CORE_MATERIAL.id]: 8,
            v2_unexplored_runaway_machines_material: 25,
            v2_unexplored_shadow_stalkers_material: 25,
          },
        }}
        onBack={vi.fn()}
      />,
    );

    openUnexploredTab("우두머리 핵 제작소");

    const button = screen.getByRole("button", {
      name: "추적날 단검 확정 제작",
    });
    fireEvent.click(button);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(button.hasAttribute("disabled")).toBe(false));
    fireEvent.click(button);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));

    expect(
      fetchMock.mock.calls.map((call) =>
        JSON.parse((call[1] as RequestInit).body as string).requestId
      ),
    ).toEqual([
      "rejected-equipment-request",
      "replacement-equipment-request",
    ]);
  });

  it("보상 전환 노드 충돌을 잠금 이유로 안내한다", () => {
    const selectedNodeIds = [
      ...new Set([
        ...shortestUnexploredPath("deep-gold"),
        ...shortestUnexploredPath("deep-collector").slice(0, -1),
      ]),
    ];
    const { container } = render(
      <V2UnexploredTreeView
        initialSnapshot={{
          ...SNAPSHOT,
          earnedPoints: 160,
          spentPoints: selectedNodeIds.length,
          selectedNodeIds,
        }}
        onBack={vi.fn()}
      />,
    );

    fireEvent.click(
      container.querySelector('[data-unexplored-node="deep-collector"]')!,
    );
    expect(
      screen.getByText("보상 전환 노드는 하나만 선택할 수 있습니다."),
    ).toBeTruthy();
  });
});
