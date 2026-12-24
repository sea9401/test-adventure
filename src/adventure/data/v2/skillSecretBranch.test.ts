import { describe, expect, it } from "vitest";
import { unexploredNodeRadius } from "@/adventure/v2/unexploredTreeGeometry";
import { UNEXPLORED_NODES } from "./unexploredTree";
import {
  SECRET_BRANCH_NODE_RADIUS,
  SECRET_BRANCH_NODES,
  SECRET_REFINE_WEIGHT_MULT,
  SECRET_SALVAGE_BONUS,
  SECRET_TARGET_SHARE,
  allocateSecretBranch,
  refundSecretBranch,
  secretBranchRefundCount,
  secretBranchNodeId,
  secretBranchState,
  setSecretTarget,
  skillSecretSaveForClient,
} from "./skillSecretBranch";
import { emptySkillSecretSave, parseSkillSecretSave, type SkillSecretSave } from "./skillSecretSave";
import { skillSecretTargetsForPool } from "./skillSecretTargets";
import { UNEXPLORED_MONSTER_POOLS } from "./unexploredMonsterPools";

const IRON = "iron_legion";
const VENOM = "venom_colony";
const id = secretBranchNodeId;
const ok = (result: SkillSecretSave | { error: string }): SkillSecretSave => {
  if ("error" in result) throw new Error(result.error);
  return result;
};
const withMastery = (mastery: number): SkillSecretSave => ({ ...emptySkillSecretSave(), mastery });
const ironTarget = skillSecretTargetsForPool(IRON)[0].id;
const venomTarget = skillSecretTargetsForPool(VENOM)[0].id;

describe("룬 가지 노드", () => {
  it("무리마다 네 칸, 모두 48개다", () => {
    expect(SECRET_BRANCH_NODES).toHaveLength(48);
    for (const pool of UNEXPLORED_MONSTER_POOLS) {
      expect(SECRET_BRANCH_NODES.filter((node) => node.poolId === pool.id).map((node) => node.kind)).toEqual([
        "search", "target", "refine", "salvage",
      ]);
    }
    expect(id(IRON, "refine")).toBe("secret-iron_legion-refine");
    expect(new Set(SECRET_BRANCH_NODES.map((node) => node.id)).size).toBe(48);
    expect(new Set(SECRET_BRANCH_NODES.map((node) => `${node.x},${node.y}`)).size).toBe(48);
  });

  it("탐색 노드는 12-10의 룬 탐색 노드 자리에 있다", () => {
    // 첫 무리는 지도 한가운데 위쪽(각도 -90°, 반지름 745)이다.
    const first = SECRET_BRANCH_NODES[0];
    expect(first).toMatchObject({ id: id(IRON, "search"), x: 900, y: 204 });
  });

  it("탐사망 노드와도, 가지 노드끼리도 겹치지 않는다", () => {
    const circles = [
      ...UNEXPLORED_NODES.map((node) => ({ id: node.id, x: node.x, y: node.y, r: unexploredNodeRadius(node) })),
      ...SECRET_BRANCH_NODES.map((node) => ({ id: node.id, x: node.x, y: node.y, r: SECRET_BRANCH_NODE_RADIUS[node.kind] })),
    ];
    for (const branch of circles.slice(UNEXPLORED_NODES.length)) {
      for (const other of circles) {
        if (other === branch) continue;
        const gap = Math.hypot(branch.x - other.x, branch.y - other.y) - branch.r - other.r;
        expect(gap, `${branch.id} ~ ${other.id}`).toBeGreaterThanOrEqual(10);
      }
    }
  });

  it("탐사망 노드의 이름표를 가리지 않는다", () => {
    // 이름표는 작은 노드와 강화 노드를 뺀 노드 아래에 19px 글씨로 적힌다(V2UnexploredTreeView).
    const width = (name: string) => [...name].reduce((sum, ch) => sum + (ch === " " ? 6 : /[\u0000-\u007f·]/.test(ch) ? 11 : 19), 0);
    const labels = UNEXPLORED_NODES.filter((node) => node.kind !== "small" && node.kind !== "enhancer").map((node) => {
      const radius = unexploredNodeRadius(node);
      const half = width(node.name) / 2;
      return { id: node.id, left: node.x - half, right: node.x + half, top: node.y + radius + 7, bottom: node.y + radius + 30 };
    });
    for (const branch of SECRET_BRANCH_NODES) {
      for (const label of labels) {
        const dx = Math.max(label.left - branch.x, 0, branch.x - label.right);
        const dy = Math.max(label.top - branch.y, 0, branch.y - label.bottom);
        const gap = Math.hypot(dx, dy) - SECRET_BRANCH_NODE_RADIUS[branch.kind];
        expect(gap, `${branch.id} ~ ${label.id} 이름표`).toBeGreaterThanOrEqual(3);
      }
    }
  });

  it("칸마다 효과를 수치로 적는다", () => {
    const text = (kind: Parameters<typeof id>[1]) => SECRET_BRANCH_NODES.find((node) => node.id === id(IRON, kind))!.description;
    expect(text("search")).toContain("1/1,500");
    expect(text("target")).toContain("60%");
    expect(text("refine")).toContain("1.5배");
    expect(text("salvage")).toContain("30%");
  });

  it("시작값", () => {
    expect([SECRET_TARGET_SHARE, SECRET_REFINE_WEIGHT_MULT, SECRET_SALVAGE_BONUS]).toEqual([0.6, 1.5, 0.3]);
  });
});

describe("가지 찍기", () => {
  it("처음 2포인트로 한 무리의 탐색과 표적 지정을 찍는다", () => {
    const searched = ok(allocateSecretBranch(emptySkillSecretSave(), 0, id(IRON, "search")));
    expect(secretBranchState(searched, 0).pointsLeft).toBe(1);
    const targeted = ok(allocateSecretBranch(searched, 0, id(IRON, "target")));
    expect(targeted.branchPresets[0]).toEqual([id(IRON, "search"), id(IRON, "target")]);
    expect(secretBranchState(targeted, 0)).toMatchObject({ searchPoolIds: [IRON], pointsLeft: 0 });
    expect(allocateSecretBranch(targeted, 0, id(IRON, "refine"))).toEqual({ error: "no_points" });
  });

  it("탐색 없이 표적·정련·회수를 찍을 수 없다", () => {
    for (const kind of ["target", "refine", "salvage"] as const) {
      expect(allocateSecretBranch(withMastery(100), 0, id(IRON, kind))).toEqual({ error: "needs_search" });
    }
    const searched = ok(allocateSecretBranch(withMastery(100), 0, id(VENOM, "search")));
    expect(allocateSecretBranch(searched, 0, id(IRON, "target"))).toEqual({ error: "needs_search" });
  });

  it("없는 노드와 이미 찍은 노드를 거절한다", () => {
    expect(allocateSecretBranch(emptySkillSecretSave(), 0, "secret-nope-search")).toEqual({ error: "unknown" });
    const searched = ok(allocateSecretBranch(emptySkillSecretSave(), 0, id(IRON, "search")));
    expect(allocateSecretBranch(searched, 0, id(IRON, "search"))).toEqual({ error: "already" });
  });
});

describe("가지 되돌리기", () => {
  const full = () => {
    let save = withMastery(100);
    for (const kind of ["search", "target", "refine", "salvage"] as const) save = ok(allocateSecretBranch(save, 0, id(IRON, kind)));
    return save;
  };

  it("탐색을 되돌리면 그 무리의 나머지 칸과 표적도 함께 되돌린다", () => {
    const targeted = ok(setSecretTarget(ok(allocateSecretBranch(full(), 0, id(VENOM, "search"))), 0, IRON, ironTarget));
    expect(secretBranchRefundCount(targeted, 0, id(IRON, "search"))).toBe(4);
    const save = ok(refundSecretBranch(targeted, 0, id(IRON, "search")));
    expect(save.branchPresets[0]).toEqual([id(VENOM, "search")]);
    expect(save.targets).toEqual({});
  });

  it("탐색이 아닌 칸은 그 칸만 되돌린다", () => {
    expect(secretBranchRefundCount(full(), 0, id(IRON, "refine"))).toBe(1);
    expect(ok(refundSecretBranch(full(), 0, id(IRON, "refine"))).branchPresets[0]).toHaveLength(3);
  });

  it("찍지 않은 노드와 없는 노드를 거절한다", () => {
    expect(refundSecretBranch(emptySkillSecretSave(), 0, id(IRON, "search"))).toEqual({ error: "not_allocated" });
    expect(refundSecretBranch(emptySkillSecretSave(), 0, "nope")).toEqual({ error: "unknown" });
  });

  it("표적 지정을 되돌리면 표적도 지워진다", () => {
    const targeted = ok(setSecretTarget(full(), 0, IRON, ironTarget));
    expect(secretBranchState(targeted, 0).targetOf(IRON)).toBe(ironTarget);
    const refunded = ok(refundSecretBranch(targeted, 0, id(IRON, "target")));
    expect(refunded.targets).toEqual({});
    expect(secretBranchState(refunded, 0).targetOf(IRON)).toBeUndefined();
  });
});

describe("표적 지정", () => {
  const targetable = () => {
    let save = withMastery(100);
    for (const kind of ["search", "target"] as const) save = ok(allocateSecretBranch(save, 0, id(IRON, kind)));
    return save;
  };

  it("표적 지정 칸을 찍은 무리에서만 고른다", () => {
    expect(setSecretTarget(emptySkillSecretSave(), 0, IRON, ironTarget)).toEqual({ error: "no_target_node" });
    expect(setSecretTarget(targetable(), 0, VENOM, venomTarget)).toEqual({ error: "no_target_node" });
  });

  it("그 무리의 대상만 고를 수 있고, 바꾸거나 비울 수 있다", () => {
    expect(setSecretTarget(targetable(), 0, IRON, venomTarget)).toEqual({ error: "wrong_pool" });
    expect(setSecretTarget(targetable(), 0, IRON, "nope")).toEqual({ error: "wrong_pool" });
    const other = skillSecretTargetsForPool(IRON)[1].id;
    const changed = ok(setSecretTarget(ok(setSecretTarget(targetable(), 0, IRON, ironTarget)), 0, IRON, other));
    expect(changed.targets).toEqual({ [IRON]: other });
    expect(ok(setSecretTarget(changed, 0, IRON, null)).targets).toEqual({});
  });

  it("표적이 저장에 남아 있어도 표적 지정 칸이 없으면 걸리지 않는다", () => {
    const save = parseSkillSecretSave({ branch: [id(IRON, "search")], targets: { [IRON]: ironTarget } });
    expect(secretBranchState(save, 0).targetOf(IRON)).toBeUndefined();
  });

  it("정련과 회수는 찍은 무리에만 걸린다", () => {
    let save = withMastery(100);
    for (const kind of ["search", "refine"] as const) save = ok(allocateSecretBranch(save, 0, id(IRON, kind)));
    for (const kind of ["search", "salvage"] as const) save = ok(allocateSecretBranch(save, 0, id(VENOM, kind)));
    const state = secretBranchState(save, 0);
    expect([state.refined(IRON), state.salvage(IRON), state.refined(VENOM), state.salvage(VENOM)]).toEqual([
      true, false, false, true,
    ]);
    expect(state.searchPoolIds).toEqual([IRON, VENOM]);
  });
});

describe("저장 읽기", () => {
  it("새 필드가 없는 저장은 숙련 0, 가지 없음이다", () => {
    expect(parseSkillSecretSave({ items: [], fragments: 3, slots: [] })).toMatchObject({
      fragments: 3, mastery: 0, branchPresets: [[], [], [], [], []], targets: {}, discovered: [],
    });
    expect(emptySkillSecretSave()).toMatchObject({ mastery: 0, branchPresets: [[], [], [], [], []], targets: {}, discovered: [] });
  });

  it("없는 노드, 탐색 없는 칸, 포인트를 넘는 칸을 버린다", () => {
    const parsed = parseSkillSecretSave({
      mastery: 5.9,
      branch: [id(VENOM, "refine"), id(IRON, "search"), "enh-iron_legion-secret", id(IRON, "search"), id(IRON, "target"), id(IRON, "refine"), id(IRON, "salvage")],
      targets: { [IRON]: ironTarget, [VENOM]: ironTarget, nope: "x" },
    });
    expect(parsed.mastery).toBe(5);
    // 숙련 5 = 3포인트.
    expect(parsed.branchPresets[0]).toEqual([id(IRON, "search"), id(IRON, "target"), id(IRON, "refine")]);
    expect(parsed.targets).toEqual({ [IRON]: ironTarget });
  });

  it("가진 룬의 종류는 얻은 종류에 든다", () => {
    const parsed = parseSkillSecretSave({
      items: [{ iid: "a", kindId: "samchim", grade: "low", value: 10 }],
      discovered: ["gyeolsa", "nope", "gyeolsa"],
    });
    expect(parsed.discovered).toEqual(["gyeolsa", "samchim"]);
  });
});

describe("탐사망 프리셋마다 가지", () => {
  it("예전 저장의 가지 하나는 다섯 프리셋에 모두 복사한다", () => {
    const parsed = parseSkillSecretSave({ mastery: 0, branch: [id(IRON, "search"), id(IRON, "target")] });
    expect(parsed.branchPresets).toEqual(Array.from({ length: 5 }, () => [id(IRON, "search"), id(IRON, "target")]));
    expect(emptySkillSecretSave().branchPresets).toEqual([[], [], [], [], []]);
  });

  it("프리셋마다 따로 읽고, 칸마다 포인트를 넘는 칸을 버린다", () => {
    const parsed = parseSkillSecretSave({
      mastery: 0,
      branchPresets: [[id(IRON, "search")], [id(VENOM, "search"), id(VENOM, "target"), id(VENOM, "refine")], "x"],
      branch: [id(IRON, "search")],
    });
    expect(parsed.branchPresets).toEqual([[id(IRON, "search")], [id(VENOM, "search"), id(VENOM, "target")], [], [], []]);
  });

  it("프리셋마다 같은 포인트를 전부 쓰고, 한 프리셋에 찍어도 다른 프리셋은 그대로다", () => {
    const first = ok(allocateSecretBranch(emptySkillSecretSave(), 0, id(IRON, "search")));
    const second = ok(allocateSecretBranch(first, 1, id(VENOM, "search")));
    const both = ok(allocateSecretBranch(second, 1, id(VENOM, "target")));
    expect(both.branchPresets.slice(0, 2)).toEqual([[id(IRON, "search")], [id(VENOM, "search"), id(VENOM, "target")]]);
    expect(secretBranchState(both, 0)).toMatchObject({ searchPoolIds: [IRON], pointsLeft: 1 });
    expect(secretBranchState(both, 1)).toMatchObject({ searchPoolIds: [VENOM], pointsLeft: 0 });
    expect(secretBranchState(both, 2)).toMatchObject({ searchPoolIds: [], pointsLeft: 2 });
  });

  it("되돌리기는 그 프리셋의 칸만 되돌린다", () => {
    const save = parseSkillSecretSave({ mastery: 0, branch: [id(IRON, "search")] });
    const refunded = ok(refundSecretBranch(save, 3, id(IRON, "search")));
    expect(refunded.branchPresets.map((entry) => entry.length)).toEqual([1, 1, 1, 0, 1]);
  });

  it("표적은 무리마다 하나이고, 표적 지정 칸이 남은 프리셋이 있으면 되돌려도 지우지 않는다", () => {
    const save = parseSkillSecretSave({ mastery: 0, branch: [id(IRON, "search"), id(IRON, "target")] });
    const targeted = ok(setSecretTarget(save, 4, IRON, ironTarget));
    expect(secretBranchState(targeted, 0).targetOf(IRON)).toBe(ironTarget);
    let current = targeted;
    for (const index of [0, 1, 2, 3] as const) {
      current = ok(refundSecretBranch(current, index, id(IRON, "target")));
      expect(current.targets).toEqual({ [IRON]: ironTarget });
    }
    const last = ok(refundSecretBranch(current, 4, id(IRON, "target")));
    expect(last.targets).toEqual({});
  });

  it("표적은 그 프리셋에 표적 지정 칸이 있어야 고른다", () => {
    const save = ok(allocateSecretBranch(ok(allocateSecretBranch(emptySkillSecretSave(), 0, id(IRON, "search"))), 0, id(IRON, "target")));
    expect(setSecretTarget(save, 1, IRON, ironTarget)).toEqual({ error: "no_target_node" });
    expect(ok(setSecretTarget(save, 0, IRON, ironTarget)).targets).toEqual({ [IRON]: ironTarget });
  });
});

describe("화면에 보내는 룬 저장", () => {
  it("배포 전에 열린 예전 화면이 읽는 branch에 켜진 프리셋의 가지를 함께 싣는다", () => {
    const save = { ...emptySkillSecretSave(), branchPresets: [[], [id(IRON, "search")], [], [], []] };
    const sent = skillSecretSaveForClient(save, 1);
    expect(sent.branch).toEqual([id(IRON, "search")]);
    expect(sent.branchPresets).toEqual(save.branchPresets);
    expect(skillSecretSaveForClient(save, 0).branch).toEqual([]);
  });
});
