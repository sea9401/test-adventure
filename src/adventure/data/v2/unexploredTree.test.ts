import { describe, expect, it } from "vitest";
import {
  BOSS_UNEXPLORED_POOL_IDS,
  FRONT_UNEXPLORED_POOL_IDS,
  UNEXPLORED_EDGES,
  UNEXPLORED_NODES,
  UNEXPLORED_MAX_DIFFICULTY,
  UNEXPLORED_MIN_DIFFICULTY_CAP,
  deriveUnexploredEffects,
  isUnexploredDifficultyCap,
  shortestUnexploredPath,
  shortestUnexploredPathFromActive,
  unexploredActivationPath,
  unexploredActivationError,
  unexploredDifficultyReorder,
  unexploredRefundPath,
  unexploredRefundError,
} from "./unexploredTree";
import { skillSecretKindsForPool } from "./skillSecrets";
import { UNEXPLORED_MONSTER_POOLS } from "./unexploredMonsterPools";
import LAYOUT_160 from "./unexploredTreeLayout160.fixture.json";

describe("unexplored tree catalogue", () => {
  it("keeps the approved 172-node composition", () => {
    const counts = Object.fromEntries(
      ["start", "small", "medium", "pool", "enhancer", "deep"].map(
        (kind) => [
          kind,
          UNEXPLORED_NODES.filter((node) => node.kind === kind).length,
        ],
      ),
    );

    expect(UNEXPLORED_NODES).toHaveLength(172);
    expect(counts).toEqual({
      start: 1,
      small: 72,
      medium: 21,
      pool: 12,
      enhancer: 60,
      deep: 6,
    });
    expect(new Set(UNEXPLORED_NODES.map((node) => node.id)).size).toBe(172);
  });

  it("무리마다 비결 탐색 노드가 하나 있고 효과가 모인다", () => {
    const secretNodes = UNEXPLORED_NODES.filter((node) => node.id.endsWith("-secret"));
    expect(secretNodes).toHaveLength(12);
    for (const pool of UNEXPLORED_MONSTER_POOLS) {
      const node = UNEXPLORED_NODES.find((entry) => entry.id === `enh-${pool.id}-secret`);
      expect(node?.name).toBe(`${pool.name} · 비결 탐색`);
      expect(node?.effects).toEqual([{ kind: "pool_secret", poolId: pool.id }]);
      expect(node?.region).toBe("풀 강화");
      expect(node?.description).toContain("1/1,500");
      for (const kind of skillSecretKindsForPool(pool.id)) {
        expect(node?.description).toContain(kind.name);
      }
    }
    const path = shortestUnexploredPath("enh-iron_legion-secret");
    expect(path.length).toBeGreaterThan(1);
    expect(deriveUnexploredEffects(path).secretPoolIds).toEqual(["iron_legion"]);
    expect(deriveUnexploredEffects(["start"]).secretPoolIds).toEqual([]);
  });

  it("비결 탐색 노드는 재료 탐색과 집중 강화 양쪽에서 닿는다", () => {
    for (const pool of UNEXPLORED_MONSTER_POOLS) {
      const path = shortestUnexploredPathFromActive(
        [...shortestUnexploredPath(`enh-${pool.id}-material`)],
        `enh-${pool.id}-secret`,
      );
      expect(path).toHaveLength(2);
      const fromFocus = shortestUnexploredPathFromActive(
        [...shortestUnexploredPath(`enh-${pool.id}-focus`)],
        `enh-${pool.id}-secret`,
      );
      expect(fromFocus).toHaveLength(2);
    }
  });

  it("비결 탐색 노드는 기존 노드 자리를 바꾸지 않는다", () => {
    for (const [id, [x, y]] of Object.entries(LAYOUT_160)) {
      const node = UNEXPLORED_NODES.find((entry) => entry.id === id);
      expect(node, id).toBeDefined();
      expect([node!.x, node!.y], id).toEqual([x, y]);
    }
  });

  it("집중 추적 설명에 비중 하한이 걸리는 조건과 기본 몬스터 보상 감소를 적는다", () => {
    const tracking = UNEXPLORED_NODES.find((node) => node.id === "deep-tracking");
    const effects = deriveUnexploredEffects(["start", "deep-tracking"]);

    expect(effects.basePoolRewardPct).toBe(-25);
    expect(tracking?.description).toContain("70%");
    expect(tracking?.description).toContain("-25%");
  });

  it("keeps the doubled reward values for every small node", () => {
    const expectedPct = {
      gold: 1,
      base_material: 2,
      equipment: 2,
      quality: 2,
      special_material: 2,
    } as const;
    const smallNodes = UNEXPLORED_NODES.filter((node) => node.kind === "small");

    for (const node of smallNodes) {
      expect(node.effects).toHaveLength(1);
      const effect = node.effects[0];
      expect(effect.kind).toBe("reward");
      if (effect.kind !== "reward") continue;
      expect(effect.pct).toBe(expectedPct[effect.reward]);
    }

    expect(deriveUnexploredEffects(smallNodes.map((node) => node.id)).rewardPct)
      .toEqual({
        gold: 18,
        baseMaterial: 36,
        equipment: 28,
        quality: 20,
        specialMaterial: 24,
        rare: 0,
      });
  });

  it("keeps every node reachable while the upper entry shortens the boss route", () => {
    for (const node of UNEXPLORED_NODES) {
      expect(shortestUnexploredPath(node.id).at(0)).toBe("start");
      expect(shortestUnexploredPath(node.id).at(-1)).toBe(node.id);
    }

    const depth = (id: string) => shortestUnexploredPath(id).length - 1;
    const poolDepths = UNEXPLORED_NODES.filter((node) => node.kind === "pool")
      .map((node) => depth(node.id));
    const enhancerDepths = UNEXPLORED_NODES.filter(
      (node) => node.kind === "enhancer",
    ).map((node) => depth(node.id));
    const deepDepths = UNEXPLORED_NODES.filter((node) => node.kind === "deep")
      .map((node) => depth(node.id));

    expect(Math.min(...poolDepths)).toBeGreaterThanOrEqual(6);
    expect(Math.min(...poolDepths)).toBeLessThanOrEqual(8);
    expect(Math.min(...enhancerDepths)).toBeGreaterThanOrEqual(9);
    expect(Math.min(...deepDepths)).toBeGreaterThanOrEqual(16);
    expect(depth("deep-boss")).toBe(18);
  });

  it("lets the upper monster route reach the boss without the lower outer chain", () => {
    const upperRoute = shortestUnexploredPath("sector-medium-0");
    const route = unexploredActivationPath(upperRoute, "deep-boss", 40);

    expect(route.ok).toBe(true);
    if (!route.ok) return;
    expect(route.nodeIds).not.toContain("outer-medium-0");
    expect(route.nodeIds).toContain("outer-medium-6");
    expect(route.nodeIds.at(-1)).toBe("deep-boss");
  });

  it("keeps capped difficulty rewards from growing while allowing connecting nodes", () => {
    const difficultyIds = UNEXPLORED_NODES.filter((node) =>
      node.effects.some((effect) => effect.kind === "difficulty_reward"),
    ).map((node) => node.id);
    // 대담한 계약(+5)과 난이도 노드 13개(+31)로 이미 130단 상한(+35)을 넘긴다.
    const selected = ["deep-contract", ...difficultyIds.slice(0, -1)];
    const before = deriveUnexploredEffects(selected);
    const after = deriveUnexploredEffects([...selected, difficultyIds.at(-1)!]);

    expect(before.difficulty).toBe(130);
    expect(after.difficulty).toBe(130);
    expect(after.rewardPct).toEqual(before.rewardPct);
    expect(after.traceExtraChancePct).toBe(before.traceExtraChancePct);
    expect(after.rareCopyChancePct).toBe(before.rareCopyChancePct);
  });

  it("reports how much difficulty each risk node applied in selection order", () => {
    const difficultyNodes = UNEXPLORED_NODES.filter((node) =>
      node.effects.some((effect) => effect.kind === "difficulty_reward"),
    );
    const effects = deriveUnexploredEffects([
      "deep-contract",
      ...difficultyNodes.map((node) => node.id),
    ]);
    const totals = difficultyNodes.map((node) => {
      const effect = node.effects.find((e) => e.kind === "difficulty_reward");
      return effect?.kind === "difficulty_reward" ? effect.difficulty : 0;
    });

    expect(effects.difficultyApplication["deep-contract"]).toEqual({
      applied: 5,
      total: 5,
    });
    let remaining = 35 - 5;
    difficultyNodes.forEach((node, index) => {
      const applied = Math.min(totals[index], remaining);
      remaining -= applied;
      expect(effects.difficultyApplication[node.id]).toEqual({
        applied,
        total: totals[index],
      });
    });

    const reversed = deriveUnexploredEffects([
      "deep-contract",
      ...difficultyNodes.map((node) => node.id).reverse(),
    ]);
    expect(reversed.difficultyApplication[difficultyNodes[0].id]).toEqual({
      applied: 0,
      total: totals[0],
    });
    expect(effects.difficultyApplication.start).toBeUndefined();
  });

  it("lets a chosen risk node fill the 130 cap first or last without changing the total", () => {
    const difficultyIds = UNEXPLORED_NODES.filter((node) =>
      node.effects.some((effect) => effect.kind === "difficulty_reward"),
    ).map((node) => node.id);
    const selected = ["start", "deep-contract", ...difficultyIds];
    const before = deriveUnexploredEffects(selected);
    const lastId = difficultyIds.at(-1)!;
    const firstId = difficultyIds[0];
    expect(before.difficultyApplication[lastId]?.applied).toBe(0);

    const promoted = unexploredDifficultyReorder(selected, lastId, "first");
    expect(promoted.ok).toBe(true);
    if (!promoted.ok) return;
    expect(promoted.nodeIds[0]).toBe("start");
    expect(promoted.nodeIds[1]).toBe(lastId);
    expect([...promoted.nodeIds].sort()).toEqual([...selected].sort());
    const afterPromote = deriveUnexploredEffects(promoted.nodeIds);
    expect(afterPromote.difficultyApplication[lastId]).toEqual({
      applied: before.difficultyApplication[lastId]!.total,
      total: before.difficultyApplication[lastId]!.total,
    });
    expect(afterPromote.difficultyIncrease).toBe(35);
    expect(afterPromote.difficulty).toBe(130);

    const deferred = unexploredDifficultyReorder(selected, firstId, "last");
    expect(deferred.ok).toBe(true);
    if (!deferred.ok) return;
    expect(deferred.nodeIds.at(-1)).toBe(firstId);
    const afterDefer = deriveUnexploredEffects(deferred.nodeIds);
    expect(afterDefer.difficultyApplication[firstId]?.applied).toBe(0);
    expect(afterDefer.difficultyIncrease).toBe(35);
  });

  it("only reorders active risk nodes", () => {
    const difficultyId = UNEXPLORED_NODES.find((node) =>
      node.effects.some((effect) => effect.kind === "difficulty_reward"),
    )!.id;
    expect(unexploredDifficultyReorder(["start"], "nope", "first")).toEqual({
      ok: false,
      error: "unknown_node",
    });
    expect(unexploredDifficultyReorder(["start"], difficultyId, "first")).toEqual({
      ok: false,
      error: "not_active",
    });
    expect(
      unexploredDifficultyReorder(["start", "inner-0-0"], "inner-0-0", "last"),
    ).toEqual({ ok: false, error: "not_difficulty_node" });
    expect(
      unexploredDifficultyReorder(["start", "deep-contract"], "deep-contract", "last"),
    ).toEqual({ ok: true, nodeIds: ["start", "deep-contract"] });
  });

  it("uses loot search for the front six pools and trace search for the boss six", () => {
    for (const poolId of FRONT_UNEXPLORED_POOL_IDS) {
      const node = UNEXPLORED_NODES.find(
        (candidate) => candidate.id === `enh-${poolId}-loot`,
      );
      expect(node?.effects).toEqual([
        { kind: "pool_loot", poolId, pct: 20 },
      ]);
    }
    for (const poolId of BOSS_UNEXPLORED_POOL_IDS) {
      const node = UNEXPLORED_NODES.find(
        (candidate) => candidate.id === `enh-${poolId}-trace`,
      );
      expect(node?.effects).toEqual([
        { kind: "pool_trace", poolId, extraChancePct: 20 },
      ]);
    }
  });

  it("applies all fourteen difficulty nodes in full up to difficulty 130", () => {
    const difficultyNodeIds = UNEXPLORED_NODES.filter((node) =>
      node.effects.some((effect) => effect.kind === "difficulty_reward"),
    ).map((node) => node.id);
    const effects = deriveUnexploredEffects(difficultyNodeIds);

    expect(difficultyNodeIds).toHaveLength(14);
    expect(effects.difficultyIncrease).toBe(35);
    expect(effects.difficulty).toBe(130);
    expect(effects.rewardPct).toMatchObject({
      gold: 30,
      baseMaterial: 65,
      equipment: 65,
      specialMaterial: 115,
    });
    expect(effects.traceExtraChancePct).toBe(65);
    expect(effects.rareCopyChancePct).toBe(55);
  });

  it("caps difficulty at 130 and prorates the node that crosses the cap", () => {
    const difficultyNodeIds = UNEXPLORED_NODES.filter((node) =>
      node.effects.some((effect) => effect.kind === "difficulty_reward"),
    ).map((node) => node.id);
    const effects = deriveUnexploredEffects([
      "deep-contract",
      ...difficultyNodeIds,
    ]);

    expect(effects.difficultyIncrease).toBe(35);
    expect(effects.difficulty).toBe(130);
    // 계약 +5 뒤 남은 +30을 순서대로 채운다. 흔적 추적 III(+4, +35%p)은 +3만 반영되고
    // 마지막 특화 전용 재료 IV(+4, +50%)는 반영되지 않는다.
    expect(effects.difficultyApplication["outer-medium-7"]).toEqual({
      applied: 3,
      total: 4,
    });
    expect(effects.difficultyApplication["outer-medium-8"]).toEqual({
      applied: 0,
      total: 4,
    });
    expect(effects.traceExtraChancePct).toBe(10 + 20 + 26);
    expect(effects.rewardPct.specialMaterial).toBe(10 + 20 + 35 + 15);
  });

  it("고른 최대 난이도까지만 난이도와 보상을 반영하고 넘긴 노드는 경로만 잇는다", () => {
    const difficultyNodeIds = UNEXPLORED_NODES.filter((node) =>
      node.effects.some((effect) => effect.kind === "difficulty_reward"),
    ).map((node) => node.id);
    const full = deriveUnexploredEffects(difficultyNodeIds);
    const capped = deriveUnexploredEffects(difficultyNodeIds, 120);

    expect(full.difficulty).toBe(130);
    expect(full.difficultyCap).toBe(130);
    expect(capped.difficulty).toBe(120);
    expect(capped.difficultyIncrease).toBe(25);
    expect(capped.difficultyCap).toBe(120);
    const appliedTotal = Object.values(capped.difficultyApplication).reduce(
      (sum, application) => sum + application!.applied,
      0,
    );
    expect(appliedTotal).toBe(25);
    expect(capped.difficultyApplication[difficultyNodeIds.at(-1)!]).toMatchObject({
      applied: 0,
    });
    expect(capped.rewardPct.specialMaterial).toBeLessThan(
      full.rewardPct.specialMaterial,
    );
  });

  it("위험한 계약도 고른 최대 난이도 안에서만 반영한다", () => {
    const difficultyNodeIds = UNEXPLORED_NODES.filter((node) =>
      node.effects.some((effect) => effect.kind === "difficulty_reward"),
    ).map((node) => node.id);
    const effects = deriveUnexploredEffects(
      [...difficultyNodeIds, "deep-contract"],
      123,
    );

    expect(effects.difficulty).toBe(123);
    expect(effects.difficultyApplication["deep-contract"]).toEqual({
      applied: 0,
      total: 5,
    });
  });

  it("고를 수 없는 최대 난이도는 기본 상한으로 계산한다", () => {
    const difficultyNodeIds = UNEXPLORED_NODES.filter((node) =>
      node.effects.some((effect) => effect.kind === "difficulty_reward"),
    ).map((node) => node.id);

    expect(UNEXPLORED_MIN_DIFFICULTY_CAP).toBe(120);
    for (const cap of [119, 131, 124.5, Number.NaN]) {
      expect(isUnexploredDifficultyCap(cap)).toBe(false);
      expect(deriveUnexploredEffects(difficultyNodeIds, cap).difficulty).toBe(
        UNEXPLORED_MAX_DIFFICULTY,
      );
    }
    expect(isUnexploredDifficultyCap(120)).toBe(true);
    expect(isUnexploredDifficultyCap(130)).toBe(true);
    expect(isUnexploredDifficultyCap("125")).toBe(false);
  });

  it("rejects a second conversion node and permits route nodes at difficulty 130", () => {
    const goldPath = shortestUnexploredPath("deep-gold");
    const collectorPath = shortestUnexploredPath("deep-collector");
    const selected = [...new Set([...goldPath, ...collectorPath.slice(0, -1)])];
    expect(
      unexploredActivationError(selected, "deep-collector", 160),
    ).toBe("conversion_conflict");

    const difficultyIds = UNEXPLORED_NODES.filter((node) =>
      node.effects.some((effect) => effect.kind === "difficulty_reward"),
    ).map((node) => node.id);
    const finalDifficultyId = difficultyIds.at(-1)!;
    const contractPath = shortestUnexploredPath("deep-contract");
    const overCapSelected = [
      ...new Set([
        ...contractPath,
        ...difficultyIds
          .slice(0, -1)
          .flatMap((id) => shortestUnexploredPath(id)),
        ...shortestUnexploredPath(finalDifficultyId).slice(0, -1),
      ]),
    ];
    expect(
      deriveUnexploredEffects([...overCapSelected, finalDifficultyId])
        .difficultyIncrease,
    ).toBe(35);
    expect(
      unexploredActivationError(overCapSelected, finalDifficultyId, 160),
    ).toBeNull();
  });

  it("requires an active neighbour and prevents refunds that disconnect the tree", () => {
    expect(unexploredActivationError(["start"], "deep-boss", 40)).toBe(
      "not_adjacent",
    );

    const path = shortestUnexploredPath("deep-boss");
    expect(path.length).toBeGreaterThan(2);
    expect(unexploredRefundError(path, path.at(-2)!)).toBe(
      "would_disconnect",
    );
    expect(unexploredRefundError(path, path.at(-1)!)).toBeNull();
    expect(unexploredRefundError(path, "start")).toBe("start_required");
  });

  it("plans every inactive node on the shortest route in activation order", () => {
    expect(
      unexploredActivationPath(
        ["start", "inner-0-0"],
        "pool-iron_legion",
        9,
      ),
    ).toEqual({
      ok: true,
      nodeIds: [
        "inner-1-0",
        "inner-2-0",
        "inner-3-0",
        "inner-4-0",
        "inner-5-0",
        "inner-6-0",
        "pool-iron_legion",
      ],
    });
  });

  it("starts an activation route from the nearest active node", () => {
    expect(
      unexploredActivationPath(
        ["start", "inner-0-0", "inner-1-0"],
        "inner-1-1",
        160,
      ),
    ).toEqual({
      ok: true,
      nodeIds: ["inner-1-1"],
    });
  });

  it("rejects the whole activation route when an intermediate constraint fails", () => {
    expect(
      unexploredActivationPath(
        ["start", "inner-0-0"],
        "pool-iron_legion",
        3,
      ),
    ).toEqual({ ok: false, error: "point_limit" });

    const goldPath = shortestUnexploredPath("deep-gold");
    const collectorPath = shortestUnexploredPath("deep-collector");
    const selected = [
      ...new Set([...goldPath, ...collectorPath.slice(0, -1)]),
    ];
    expect(
      unexploredActivationPath(selected, "deep-collector", 160),
    ).toEqual({ ok: false, error: "conversion_conflict" });
  });

  it("plans the minimum refund closure while preserving nodes with another route to start", () => {
    const singleRoute = shortestUnexploredPath("route-b-0");
    expect(unexploredRefundPath(singleRoute, "route-a-0")).toEqual({
      ok: true,
      nodeIds: ["route-b-0", "route-a-0"],
    });

    const alternateRoute = [
      ...new Set([
        ...singleRoute,
        ...shortestUnexploredPath("route-b-1"),
        "shared-0",
      ]),
    ];
    expect(unexploredRefundPath(alternateRoute, "route-a-0")).toEqual({
      ok: true,
      nodeIds: ["route-a-0"],
    });
  });

  it("keeps start and inactive nodes out of batch refund plans", () => {
    const selected = shortestUnexploredPath("pool-iron_legion");
    expect(unexploredRefundPath(selected, "start")).toEqual({
      ok: false,
      error: "start_required",
    });
    expect(unexploredRefundPath(selected, "pool-mana_barrier")).toEqual({
      ok: false,
      error: "not_active",
    });
  });

  it("does not contain duplicate or dangling edges", () => {
    const ids = new Set(UNEXPLORED_NODES.map((node) => node.id));
    const edgeKeys = UNEXPLORED_EDGES.map(([left, right]) =>
      [left, right].sort().join("|"),
    );
    expect(new Set(edgeKeys).size).toBe(edgeKeys.length);
    for (const [left, right] of UNEXPLORED_EDGES) {
      expect(ids.has(left)).toBe(true);
      expect(ids.has(right)).toBe(true);
      expect(left).not.toBe(right);
    }
  });
});
