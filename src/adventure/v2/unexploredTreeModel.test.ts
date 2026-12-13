import { describe, expect, it } from "vitest";
import {
  UNEXPLORED_NODES,
  shortestUnexploredPath,
} from "@/adventure/data/v2/unexploredTree";
import {
  buildUnexploredTreeModel,
  unexploredDifficultyCapNotice,
  unexploredNodeMatchesSearch,
  type UnexploredClientSnapshot,
} from "./unexploredTreeModel";

function snapshot(
  overrides: Partial<UnexploredClientSnapshot> = {},
): UnexploredClientSnapshot {
  return {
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
    refundGoldCost: 1_000_000,
    ...overrides,
    summonStoneCraftCost: overrides.summonStoneCraftCost ?? {
      baseGoldCost: 1_000_000,
      goldCost: 1_000_000,
      liberationDiscountPct: 0,
    },
  };
}

describe("unexplored tree model", () => {
  it.each([
    [2, 0, 7], [3, 1, 6], [9, 7, 0], [12, 10, 0],
  ])("previews full route cost with earned=%s despite insufficient points", (earnedPoints, available, shortfall) => {
    const model = buildUnexploredTreeModel(snapshot({ earnedPoints }), "pool-iron_legion");
    expect(model.routePointPreview).toEqual({ required: 7, available, shortfall });
    expect(model.plan?.error).toBe(shortfall > 0 ? "point_limit" : null);
  });

  it("counts only the missing adjacent node from the active frontier", () => {
    const model = buildUnexploredTreeModel(snapshot({
      earnedPoints: 3, spentPoints: 3,
      selectedNodeIds: ["start", "inner-0-0", "inner-1-0"],
    }), "inner-1-1");
    expect(model.routePointPreview).toEqual({ required: 1, available: 0, shortfall: 1 });
  });

  it.each([null, "missing-node", "start", "inner-0-0"])("does not show activation cost for %s", (id) => {
    expect(buildUnexploredTreeModel(snapshot(), id).routePointPreview).toBeNull();
  });

  it("includes an inactive start node in the point cost", () => {
    const model = buildUnexploredTreeModel(snapshot({ selectedNodeIds: [], earnedPoints: 0, spentPoints: 0 }), "start");
    expect(model.routePointPreview).toEqual({ required: 1, available: 0, shortfall: 1 });
  });

  it("maps all 160 nodes to active, available or locked states", () => {
    const model = buildUnexploredTreeModel(snapshot(), "inner-0-1");
    expect(model.nodes).toHaveLength(160);
    expect(model.nodes.filter((node) => node.state === "active")).toHaveLength(2);
    expect(model.nodes.some((node) => node.state === "available")).toBe(true);
    expect(model.nodes.some((node) => node.state === "locked")).toBe(true);
    expect(model.edges.length).toBeGreaterThan(0);
  });

  it("previews difficulty and the shortest comparison route for an available node", () => {
    const difficultyNode = UNEXPLORED_NODES.find((node) =>
      node.effects.some((effect) => effect.kind === "difficulty_reward"),
    )!;
    const selectedNodeIds = shortestUnexploredPath(difficultyNode.id).slice(
      0,
      -1,
    );
    const model = buildUnexploredTreeModel(
      snapshot({
        earnedPoints: 40,
        spentPoints: selectedNodeIds.length,
        selectedNodeIds,
      }),
      difficultyNode.id,
    );

    expect(model.selected?.id).toBe(difficultyNode.id);
    expect(model.selected?.state).toBe("available");
    expect(model.previewDifficulty).toBeGreaterThan(model.currentDifficulty);
    expect(model.previewPath).toEqual([
      selectedNodeIds.at(-1),
      difficultyNode.id,
    ]);
  });

  it("plans every missing node when a distant inactive target is selected", () => {
    const model = buildUnexploredTreeModel(
      snapshot({ earnedPoints: 9 }),
      "pool-iron_legion",
    );

    expect(model.plan).toEqual({
      action: "activate",
      nodeIds: [
        "inner-1-0",
        "inner-2-0",
        "inner-3-0",
        "inner-4-0",
        "inner-5-0",
        "inner-6-0",
        "pool-iron_legion",
      ],
      error: null,
    });
    expect(
      model.nodes
        .filter((node) => node.planState === "activate")
        .map((node) => node.id),
    ).toEqual([
      "inner-1-0",
      "inner-2-0",
      "inner-3-0",
      "inner-4-0",
      "inner-5-0",
      "inner-6-0",
      "pool-iron_legion",
    ]);
    expect(model.previewDifficulty).toBe(95);
  });

  it("previews an adjacent node from the active frontier instead of start", () => {
    const model = buildUnexploredTreeModel(
      snapshot({
        earnedPoints: 4,
        spentPoints: 3,
        selectedNodeIds: ["start", "inner-0-0", "inner-1-0"],
      }),
      "inner-1-1",
    );

    expect(model.plan).toEqual({
      action: "activate",
      nodeIds: ["inner-1-1"],
      error: null,
    });
    expect(model.previewPath).toEqual(["inner-1-0", "inner-1-1"]);
  });

  it("marks the minimum disconnected closure for a distant batch refund", () => {
    const selectedNodeIds = shortestUnexploredPath("route-b-0");
    const model = buildUnexploredTreeModel(
      snapshot({
        earnedPoints: 30,
        spentPoints: selectedNodeIds.length,
        selectedNodeIds,
      }),
      "route-a-0",
    );

    expect(model.plan).toEqual({
      action: "refund",
      nodeIds: ["route-b-0", "route-a-0"],
      error: null,
    });
    expect(
      model.nodes
        .filter((node) => node.planState === "refund")
        .map((node) => node.id),
    ).toEqual(["route-a-0", "route-b-0"]);
    expect(model.edges.some((edge) => edge.state === "refund")).toBe(true);
  });

  it("exposes the first path constraint without leaving partial planned nodes", () => {
    const model = buildUnexploredTreeModel(
      snapshot({ earnedPoints: 3 }),
      "pool-iron_legion",
    );

    expect(model.plan).toEqual({
      action: "activate",
      nodeIds: [],
      error: "point_limit",
    });
    expect(model.nodes.some((node) => node.planState === "activate")).toBe(false);
  });

  // 건의 #951: 포인트가 모자라도 어디로 이어지는지와 찍은 뒤 난이도를 미리 본다.
  describe("포인트가 모자란 경로 미리보기", () => {
    const ROUTE = [
      "inner-1-0",
      "inner-2-0",
      "inner-3-0",
      "inner-4-0",
      "inner-5-0",
      "inner-6-0",
      "pool-iron_legion",
    ];

    it("활성화는 막되 경로의 노드와 선을 끝까지 표시한다", () => {
      const model = buildUnexploredTreeModel(
        snapshot({ earnedPoints: 3 }),
        "pool-iron_legion",
      );

      expect(model.plan?.error).toBe("point_limit");
      expect(model.previewKind).toBe("route");
      expect(
        model.nodes
          .filter((node) => node.planState === "route")
          .map((node) => node.id)
          .sort(),
      ).toEqual([...ROUTE].sort());
      expect(
        model.edges
          .filter((edge) => edge.state === "preview")
          .map((edge) => [edge.left, edge.right].sort().join("|"))
          .sort(),
      ).toEqual(
        ["inner-0-0", ...ROUTE]
          .slice(0, -1)
          .map((id, index) => [id, ROUTE[index]].sort().join("|"))
          .sort(),
      );
    });

    it("포인트가 충분하면 예전처럼 활성화 대기로 표시한다", () => {
      const model = buildUnexploredTreeModel(
        snapshot({ earnedPoints: 9 }),
        "pool-iron_legion",
      );

      expect(model.previewKind).toBe("plan");
      expect(model.nodes.some((node) => node.planState === "route")).toBe(false);
      expect(model.edges.filter((edge) => edge.state === "preview")).toHaveLength(7);
    });

    it("경로를 다 찍은 뒤의 난이도와 난이도를 올리는 노드를 알려 준다", () => {
      const difficultyNodes = UNEXPLORED_NODES.filter((node) =>
        node.effects.some((effect) => effect.kind === "difficulty_reward"),
      );
      // 시작 노드에서 가는 길에 난이도 노드를 둘 이상 지나는 목표를 고른다.
      const target = difficultyNodes.find((node) =>
        shortestUnexploredPath(node.id).filter((id) =>
          difficultyNodes.some((candidate) => candidate.id === id),
        ).length >= 2,
      )!;
      const path = shortestUnexploredPath(target.id);
      const expected = path.flatMap((id) => {
        const node = difficultyNodes.find((candidate) => candidate.id === id);
        const effect = node?.effects.find(
          (candidate) => candidate.kind === "difficulty_reward",
        );
        return node && effect?.kind === "difficulty_reward"
          ? [{ id, name: node.name, applied: effect.difficulty, total: effect.difficulty }]
          : [];
      });
      const model = buildUnexploredTreeModel(
        snapshot({ earnedPoints: 1, spentPoints: 1, selectedNodeIds: ["start"] }),
        target.id,
      );

      expect(model.plan?.error).toBe("point_limit");
      expect(model.routeDifficultyNodes).toEqual(expected);
      expect(model.previewDifficulty).toBe(
        95 + expected.reduce((sum, node) => sum + node.applied, 0),
      );
    });

    it("최대 난이도에 걸려 반영되지 않는 노드는 상승 목록에서 빼고 상한 안내를 띄운다", () => {
      const difficultyIds = UNEXPLORED_NODES.filter((node) =>
        node.effects.some((effect) => effect.kind === "difficulty_reward"),
      ).map((node) => node.id);
      const finalDifficultyId = difficultyIds.at(-1)!;
      const selectedNodeIds = [
        ...new Set([
          ...shortestUnexploredPath("deep-contract"),
          ...difficultyIds
            .slice(0, -1)
            .flatMap((id) => shortestUnexploredPath(id)),
          ...shortestUnexploredPath(finalDifficultyId).slice(0, -1),
        ]),
      ];
      const model = buildUnexploredTreeModel(
        snapshot({
          earnedPoints: selectedNodeIds.length,
          spentPoints: selectedNodeIds.length,
          selectedNodeIds,
        }),
        finalDifficultyId,
      );

      expect(model.previewKind).toBe("route");
      expect(model.routeDifficultyNodes).toEqual([]);
      expect(model.previewDifficulty).toBe(130);
      expect(model.selectedDifficultyApplication).toEqual({ applied: 0, total: 4 });
    });

    it("포인트 말고 다른 이유로 못 찍는 경로는 미리 보여 주지 않는다", () => {
      const selectedNodeIds = shortestUnexploredPath("deep-gold");
      const model = buildUnexploredTreeModel(
        snapshot({
          earnedPoints: selectedNodeIds.length,
          spentPoints: selectedNodeIds.length,
          selectedNodeIds,
        }),
        "deep-collector",
      );

      expect(model.plan?.error).not.toBeNull();
      expect(model.previewKind).toBeNull();
      expect(model.nodes.some((node) => node.planState !== null)).toBe(false);
      expect(model.edges.some((edge) => edge.state === "preview")).toBe(false);
      expect(model.routeDifficultyNodes).toEqual([]);
    });

    it("탐사망을 고칠 수 없는 상태에서는 미리 보여 주지 않는다", () => {
      const model = buildUnexploredTreeModel(
        snapshot({ level: 99, eligible: false }),
        "pool-iron_legion",
      );

      expect(model.plan?.error).toBe("level_required");
      expect(model.previewKind).toBeNull();
      expect(model.edges.some((edge) => edge.state === "preview")).toBe(false);
    });

    it("반환 계획은 난이도 상승 목록을 만들지 않는다", () => {
      const model = buildUnexploredTreeModel(snapshot({ earnedPoints: 3 }), "inner-0-0");

      expect(model.plan?.action).toBe("refund");
      expect(model.routeDifficultyNodes).toEqual([]);
    });
  });

  it("summarizes only active special pools and exposes conversion nodes", () => {
    const model = buildUnexploredTreeModel(
      snapshot({
        encounterShares: [
          { kind: "base", share: 40 },
          { kind: "pool", poolId: "iron_legion", share: 30 },
          { kind: "pool", poolId: "mana_barrier", share: 30 },
        ],
      }),
      "deep-gold",
    );

    expect(model.poolSummary).toEqual([
      {
        poolId: "iron_legion",
        name: "철갑 군단",
        share: 30,
        materialName: "강화 철편",
        materialRateText: "1% (집중 시 1.5%)",
        weaponName: "철성 파쇄검",
        weaponRateText: "0.1% (집중 시 0.2%)",
      },
      {
        poolId: "mana_barrier",
        name: "마력 방벽체",
        share: 30,
        materialName: "방벽 결정",
        materialRateText: "1% (집중 시 1.5%)",
        weaponName: "결계 증폭봉",
        weaponRateText: "0.1% (집중 시 0.2%)",
      },
    ]);
    expect(model.selected?.categoryLabel).toBe("보상 전환");
  });

  it("활성 특화 풀은 집중 강화를 찍은 풀만 집중 확률로 표시한다", () => {
    const model = buildUnexploredTreeModel(
      snapshot({
        selectedNodeIds: [
          "start",
          "pool-venom_colony",
          "pool-bloodstained_dead",
          "enh-bloodstained_dead-focus",
        ],
        encounterShares: [
          { kind: "base", share: 40 },
          { kind: "pool", poolId: "venom_colony", share: 30 },
          { kind: "pool", poolId: "bloodstained_dead", share: 30 },
        ],
      }),
      null,
    );

    expect(
      model.poolSummary.map(({ poolId, materialRateText }) => [poolId, materialRateText]),
    ).toEqual([
      ["venom_colony", "1% (집중 시 1.5%)"],
      ["bloodstained_dead", "1.5% (집중 적용)"],
    ]);
  });

  it("켜 둔 특화 풀이 모두 무기를 주지 않으면 무기를 주는 군 이름을 알려 준다", () => {
    const noWeapon = buildUnexploredTreeModel(
      snapshot({
        encounterShares: [
          { kind: "base", share: 40 },
          { kind: "pool", poolId: "venom_colony", share: 30 },
          { kind: "pool", poolId: "bloodstained_dead", share: 30 },
        ],
      }),
      null,
    );
    const withWeapon = buildUnexploredTreeModel(
      snapshot({
        encounterShares: [
          { kind: "base", share: 40 },
          { kind: "pool", poolId: "venom_colony", share: 30 },
          { kind: "pool", poolId: "iron_legion", share: 30 },
        ],
      }),
      null,
    );

    expect(noWeapon.poolSummary.map((pool) => pool.weaponName)).toEqual([null, null]);
    expect(noWeapon.weaponPoolNames).toEqual([
      "철갑 군단",
      "마력 방벽체",
      "재생 군체",
      "붉은 광전대",
      "수정 포격대",
      "정밀 사냥단",
    ]);
    expect(withWeapon.weaponPoolNames).toEqual([]);
  });

  it("집중 강화를 찍은 앞쪽 풀은 개척자 무기도 집중 확률로 표시한다", () => {
    const model = buildUnexploredTreeModel(
      snapshot({
        selectedNodeIds: ["start", "pool-iron_legion", "enh-iron_legion-focus"],
        encounterShares: [
          { kind: "base", share: 70 },
          { kind: "pool", poolId: "iron_legion", share: 30 },
        ],
      }),
      null,
    );

    expect(model.poolSummary[0]).toMatchObject({
      materialRateText: "1.5% (집중 적용)",
      weaponRateText: "0.2% (집중 적용)",
    });
  });

  it("shows the selected specialty pool's monster drops on every linked node", () => {
    for (const nodeId of [
      "pool-iron_legion",
      "enh-iron_legion-frequency",
      "enh-iron_legion-material",
      "enh-iron_legion-loot",
      "enh-iron_legion-focus",
    ]) {
      const model = buildUnexploredTreeModel(snapshot(), nodeId);

      expect(model.selectedPoolRewards).toEqual({
        poolId: "iron_legion",
        poolName: "철갑 군단",
        monsterNames: ["철갑 방패병", "철갑 창병", "철갑 파쇄병"],
        items: [
          {
            id: "v2_unexplored_iron_legion_material",
            kind: "material",
            name: "강화 철편",
            rateText: "기본 1% · 집중 1.5%",
          },
          {
            id: "v2_pioneer_ironstar_greatsword",
            kind: "equipment",
            name: "철성 파쇄검",
            rateText: "기본 0.1% · 집중 0.2%",
          },
          { id: "v2_unexplored_iron_line_armor", kind: "equipment", name: "철갑 전열갑", rateText: "철갑 방패병 처치 시 · 기본 0.4% · 집중 0.6%" },
          { id: "v2_unexplored_iron_line_gloves", kind: "equipment", name: "장창 수호완갑", rateText: "철갑 창병 처치 시 · 기본 0.4% · 집중 0.6%" },
          { id: "v2_unexplored_iron_line_boots", kind: "equipment", name: "파쇄 지주화", rateText: "철갑 파쇄병 처치 시 · 기본 0.4% · 집중 0.6%" },
        ],
      });
    }
  });

  it("shows specialty drops for a boss-linked pool without adding pioneer weapons or boss gear", () => {
    const model = buildUnexploredTreeModel(snapshot(), "pool-runaway_machines");

    expect(model.selectedPoolRewards?.poolName).toBe("폭주 기계");
    expect(model.selectedPoolRewards?.items).toEqual([
      {
        id: "v2_unexplored_runaway_machines_material",
        kind: "material",
        name: "과열 동력핵",
        rateText: "기본 1% · 집중 1.5%",
      },
      { id: "v2_unexplored_chain_drive_boots", kind: "equipment", name: "과열 추진화", rateText: "질주 기계 처치 시 · 기본 0.4% · 집중 0.6%" },
      { id: "v2_unexplored_chain_drive_gloves", kind: "equipment", name: "연격 구동완갑", rateText: "연격 자동인형 처치 시 · 기본 0.4% · 집중 0.6%" },
      { id: "v2_unexplored_chain_drive_ring", kind: "equipment", name: "폭주 동력환", rateText: "과열 집행기 처치 시 · 기본 0.4% · 집중 0.6%" },
    ]);
  });

  it("does not expose specialty rewards for an unrelated node", () => {
    expect(
      buildUnexploredTreeModel(snapshot(), "inner-0-0").selectedPoolRewards,
    ).toBeNull();
  });

  it("잠긴 노드에 보상 전환 충돌 이유를 노출한다", () => {
    const selectedNodeIds = [
      ...new Set([
        ...buildUnexploredTreeModel(snapshot({ earnedPoints: 160 }), "deep-gold")
          .previewPath,
        ...buildUnexploredTreeModel(
          snapshot({ earnedPoints: 160 }),
          "deep-collector",
        ).previewPath.slice(0, -1),
      ]),
    ];
    const model = buildUnexploredTreeModel(
      snapshot({
        earnedPoints: 160,
        spentPoints: selectedNodeIds.length,
        selectedNodeIds,
      }),
      "deep-collector",
    );

    expect(model.selected?.state).toBe("locked");
    expect(model.selected?.activationError).toBe("conversion_conflict");
  });

  it("난이도 130에서도 다음 경로 노드를 활성화할 수 있게 표시한다", () => {
    const difficultyIds = UNEXPLORED_NODES.filter((node) =>
      node.effects.some((effect) => effect.kind === "difficulty_reward"),
    ).map((node) => node.id);
    const finalDifficultyId = difficultyIds.at(-1)!;
    const selectedNodeIds = [
      ...new Set([
        ...shortestUnexploredPath("deep-contract"),
        ...difficultyIds
          .slice(0, -1)
          .flatMap((id) => shortestUnexploredPath(id)),
        ...shortestUnexploredPath(finalDifficultyId).slice(0, -1),
      ]),
    ];
    const model = buildUnexploredTreeModel(
      snapshot({
        earnedPoints: 160,
        spentPoints: selectedNodeIds.length,
        selectedNodeIds,
      }),
      finalDifficultyId,
    );

    expect(model.selected?.state).toBe("available");
    expect(model.selected?.activationError).toBeNull();
    expect(model.previewDifficulty).toBe(130);
    expect(model.selectedDifficultyApplication).toEqual({ applied: 0, total: 4 });
  });

  it("130단을 넘겨 찍은 위험 노드는 보상 미적용으로 표시한다", () => {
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
    const model = buildUnexploredTreeModel(
      snapshot({
        earnedPoints: 160,
        spentPoints: selectedNodeIds.length,
        selectedNodeIds,
      }),
      lastId,
    );

    const byId = new Map(model.nodes.map((node) => [node.id, node]));
    expect(byId.get(difficultyIds[0])?.difficultyApplication).toEqual({ applied: 1, total: 1 });
    expect(byId.get(lastId)?.difficultyApplication).toEqual({ applied: 0, total: 4 });
    expect(byId.get("start")?.difficultyApplication).toBeNull();
    expect(model.selectedDifficultyApplication).toEqual({ applied: 0, total: 4 });
  });

  it("상한에 걸린 노드가 있을 때만 반영 순서 변경을 제안한다", () => {
    const difficultyIds = UNEXPLORED_NODES.filter((node) =>
      node.effects.some((effect) => effect.kind === "difficulty_reward"),
    ).map((node) => node.id);
    const overCap = [
      ...new Set([
        ...shortestUnexploredPath("deep-contract"),
        ...difficultyIds.flatMap((id) => shortestUnexploredPath(id)),
      ]),
    ];
    const overCapSnapshot = snapshot({
      earnedPoints: 160,
      spentPoints: overCap.length,
      selectedNodeIds: overCap,
    });
    expect(
      buildUnexploredTreeModel(overCapSnapshot, difficultyIds.at(-1)!).selectedDifficultyOrder,
    ).toBe("first");
    expect(
      buildUnexploredTreeModel(overCapSnapshot, difficultyIds[0]).selectedDifficultyOrder,
    ).toBe("last");
    expect(
      buildUnexploredTreeModel(overCapSnapshot, "start").selectedDifficultyOrder,
    ).toBeNull();

    const underCap = shortestUnexploredPath(difficultyIds[0]);
    expect(
      buildUnexploredTreeModel(
        snapshot({ earnedPoints: 160, spentPoints: underCap.length, selectedNodeIds: underCap }),
        difficultyIds[0],
      ).selectedDifficultyOrder,
    ).toBeNull();
  });

  it("고른 최대 난이도에 맞춰 노드별 반영분과 활성화 미리보기를 계산한다", () => {
    const difficultyIds = UNEXPLORED_NODES.filter((node) =>
      node.effects.some((effect) => effect.kind === "difficulty_reward"),
    ).map((node) => node.id);
    const lastId = difficultyIds.at(-1)!;
    const allButLast = [
      ...new Set(difficultyIds.slice(0, -1).flatMap((id) => shortestUnexploredPath(id))),
    ].filter((id) => id !== lastId);
    const cappedSnapshot = snapshot({
      earnedPoints: 160,
      spentPoints: allButLast.length,
      selectedNodeIds: allButLast,
      difficulty: 120,
      difficultyCap: 120,
    });

    const model = buildUnexploredTreeModel(cappedSnapshot, lastId);
    const appliedTotal = model.nodes.reduce(
      (sum, node) => sum + (node.difficultyApplication?.applied ?? 0),
      0,
    );
    expect(appliedTotal).toBe(25);
    expect(model.plan?.error).toBeNull();
    expect(model.previewDifficulty).toBe(120);
    expect(model.selectedDifficultyApplication).toEqual({ applied: 0, total: 4 });

    // 같은 구성이라도 최대 난이도를 낮추지 않으면 전부 반영되어 순서 변경을 제안하지 않는다.
    const fullModel = buildUnexploredTreeModel(
      { ...cappedSnapshot, difficulty: 126, difficultyCap: 130 },
      difficultyIds[0],
    );
    expect(fullModel.selectedDifficultyOrder).toBeNull();
    expect(
      buildUnexploredTreeModel(cappedSnapshot, difficultyIds[0]).selectedDifficultyOrder,
    ).toBe("last");
  });

  it("상한 전에는 활성화할 위험 노드의 난이도가 전부 반영된다고 미리 보여 준다", () => {
    const targetId = UNEXPLORED_NODES.find((node) =>
      node.effects.some((effect) => effect.kind === "difficulty_reward"),
    )!.id;
    const model = buildUnexploredTreeModel(
      snapshot({ earnedPoints: 160 }),
      targetId,
    );

    expect(model.plan?.error).toBeNull();
    expect(model.selectedDifficultyApplication).toEqual({ applied: 1, total: 1 });
  });

  it("locks every inactive node below level 100 without deleting progress", () => {
    const model = buildUnexploredTreeModel(
      snapshot({ level: 42, eligible: false }),
      "inner-0-1",
    );
    expect(model.nodes.find((node) => node.id === "start")?.state).toBe("active");
    expect(
      model.nodes
        .filter((node) => node.state !== "active")
        .every((node) => node.state === "locked"),
    ).toBe(true);
  });
});

describe("unexploredDifficultyCapNotice", () => {
  it("전부 반영되거나 위험 노드가 아니면 안내하지 않는다", () => {
    expect(unexploredDifficultyCapNotice(null, true)).toBeNull();
    expect(unexploredDifficultyCapNotice({ applied: 3, total: 3 }, true)).toBeNull();
  });

  it("미적용과 일부 적용을 활성 여부에 맞춰 안내한다", () => {
    expect(unexploredDifficultyCapNotice({ applied: 0, total: 4 }, true)).toContain("130단을 넘겨 찍은 노드라");
    expect(unexploredDifficultyCapNotice({ applied: 0, total: 4 }, false)).toContain("지금 찍으면 130단 상한에 걸려");
    expect(unexploredDifficultyCapNotice({ applied: 0, total: 4 }, true, 120)).toContain("120단을 넘겨 찍은 노드라");
    expect(unexploredDifficultyCapNotice({ applied: 0, total: 4 }, true, 120)).toContain("이 노드부터 120단을 채웁니다");
    expect(unexploredDifficultyCapNotice({ applied: 0, total: 4 }, false, 120)).toContain("지금 찍으면 120단 상한에 걸려");
    expect(unexploredDifficultyCapNotice({ applied: 1, total: 3 }, true)).toBe(
      "난이도 +3 중 +1만 반영되어 보상도 1/3만 적용됩니다.",
    );
    expect(unexploredDifficultyCapNotice({ applied: 1, total: 3 }, false)).toBe(
      "지금 찍으면 난이도 +3 중 +1만 반영되어 보상도 1/3만 적용됩니다.",
    );
  });
});

describe("unexploredNodeMatchesSearch", () => {
  const model = buildUnexploredTreeModel(snapshot(), null);
  const byName = (name: string) => model.nodes.find((node) => node.name === name)!;

  it("빈 검색어는 아무 노드도 고르지 않는다", () => {
    expect(unexploredNodeMatchesSearch(byName("골드 탐색"), "")).toBe(false);
    expect(unexploredNodeMatchesSearch(byName("골드 탐색"), "   ")).toBe(false);
  });

  it("이름·설명에 검색어가 들어간 노드를 고른다", () => {
    expect(unexploredNodeMatchesSearch(byName("골드 탐색"), "골드")).toBe(true);
    // 이름에는 없고 설명에만 골드가 있는 노드
    expect(unexploredNodeMatchesSearch(byName("탐사 수익"), "골드")).toBe(true);
    expect(unexploredNodeMatchesSearch(byName("재료 탐색"), "골드")).toBe(false);
  });

  it("띄어쓰기로 나눈 검색어는 모두 들어간 노드만 고르고 대소문자를 가리지 않는다", () => {
    expect(unexploredNodeMatchesSearch(byName("골드 보상 I"), "난이도 골드")).toBe(true);
    expect(unexploredNodeMatchesSearch(byName("골드 탐색"), "난이도 골드")).toBe(false);
    expect(unexploredNodeMatchesSearch(byName("골드 보상 II"), "골드 ii")).toBe(true);
  });

  it("분류 이름으로도 찾는다", () => {
    const conversion = byName("황금 탐사대");
    expect(conversion.categoryLabel).toBe("보상 전환");
    expect(unexploredNodeMatchesSearch(conversion, "보상 전환")).toBe(true);
  });
});
