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
  secretBranchNodeId,
  secretBranchState,
  setSecretTarget,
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

describe("비결 가지 노드", () => {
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

  it("탐색 노드는 12-10의 비결 탐색 노드 자리에 있다", () => {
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
    const searched = ok(allocateSecretBranch(emptySkillSecretSave(), id(IRON, "search")));
    expect(secretBranchState(searched).pointsLeft).toBe(1);
    const targeted = ok(allocateSecretBranch(searched, id(IRON, "target")));
    expect(targeted.branch).toEqual([id(IRON, "search"), id(IRON, "target")]);
    expect(secretBranchState(targeted)).toMatchObject({ searchPoolIds: [IRON], pointsLeft: 0 });
    expect(allocateSecretBranch(targeted, id(IRON, "refine"))).toEqual({ error: "no_points" });
  });

  it("탐색 없이 표적·정련·회수를 찍을 수 없다", () => {
    for (const kind of ["target", "refine", "salvage"] as const) {
      expect(allocateSecretBranch(withMastery(100), id(IRON, kind))).toEqual({ error: "needs_search" });
    }
    const searched = ok(allocateSecretBranch(withMastery(100), id(VENOM, "search")));
    expect(allocateSecretBranch(searched, id(IRON, "target"))).toEqual({ error: "needs_search" });
  });

  it("없는 노드와 이미 찍은 노드를 거절한다", () => {
    expect(allocateSecretBranch(emptySkillSecretSave(), "secret-nope-search")).toEqual({ error: "unknown" });
    const searched = ok(allocateSecretBranch(emptySkillSecretSave(), id(IRON, "search")));
    expect(allocateSecretBranch(searched, id(IRON, "search"))).toEqual({ error: "already" });
  });
});

describe("가지 되돌리기", () => {
  const full = () => {
    let save = withMastery(100);
    for (const kind of ["search", "target", "refine", "salvage"] as const) save = ok(allocateSecretBranch(save, id(IRON, kind)));
    return save;
  };

  it("탐색을 되돌리려면 나머지 칸을 먼저 되돌려야 한다", () => {
    expect(refundSecretBranch(full(), id(IRON, "search"))).toEqual({ error: "has_children" });
    let save = full();
    for (const kind of ["salvage", "refine", "target", "search"] as const) save = ok(refundSecretBranch(save, id(IRON, kind)));
    expect(save.branch).toEqual([]);
    expect(secretBranchState(save).pointsLeft).toBe(secretBranchState(withMastery(100)).pointsLeft);
  });

  it("찍지 않은 노드와 없는 노드를 거절한다", () => {
    expect(refundSecretBranch(emptySkillSecretSave(), id(IRON, "search"))).toEqual({ error: "not_allocated" });
    expect(refundSecretBranch(emptySkillSecretSave(), "nope")).toEqual({ error: "unknown" });
  });

  it("표적 지정을 되돌리면 표적도 지워진다", () => {
    const targeted = ok(setSecretTarget(full(), IRON, ironTarget));
    expect(secretBranchState(targeted).targetOf(IRON)).toBe(ironTarget);
    const refunded = ok(refundSecretBranch(targeted, id(IRON, "target")));
    expect(refunded.targets).toEqual({});
    expect(secretBranchState(refunded).targetOf(IRON)).toBeUndefined();
  });
});

describe("표적 지정", () => {
  const targetable = () => {
    let save = withMastery(100);
    for (const kind of ["search", "target"] as const) save = ok(allocateSecretBranch(save, id(IRON, kind)));
    return save;
  };

  it("표적 지정 칸을 찍은 무리에서만 고른다", () => {
    expect(setSecretTarget(emptySkillSecretSave(), IRON, ironTarget)).toEqual({ error: "no_target_node" });
    expect(setSecretTarget(targetable(), VENOM, venomTarget)).toEqual({ error: "no_target_node" });
  });

  it("그 무리의 대상만 고를 수 있고, 바꾸거나 비울 수 있다", () => {
    expect(setSecretTarget(targetable(), IRON, venomTarget)).toEqual({ error: "wrong_pool" });
    expect(setSecretTarget(targetable(), IRON, "nope")).toEqual({ error: "wrong_pool" });
    const other = skillSecretTargetsForPool(IRON)[1].id;
    const changed = ok(setSecretTarget(ok(setSecretTarget(targetable(), IRON, ironTarget)), IRON, other));
    expect(changed.targets).toEqual({ [IRON]: other });
    expect(ok(setSecretTarget(changed, IRON, null)).targets).toEqual({});
  });

  it("표적이 저장에 남아 있어도 표적 지정 칸이 없으면 걸리지 않는다", () => {
    const save = { ...emptySkillSecretSave(), branch: [id(IRON, "search")], targets: { [IRON]: ironTarget } };
    expect(secretBranchState(save).targetOf(IRON)).toBeUndefined();
  });

  it("정련과 회수는 찍은 무리에만 걸린다", () => {
    let save = withMastery(100);
    for (const kind of ["search", "refine"] as const) save = ok(allocateSecretBranch(save, id(IRON, kind)));
    for (const kind of ["search", "salvage"] as const) save = ok(allocateSecretBranch(save, id(VENOM, kind)));
    const state = secretBranchState(save);
    expect([state.refined(IRON), state.salvage(IRON), state.refined(VENOM), state.salvage(VENOM)]).toEqual([
      true, false, false, true,
    ]);
    expect(state.searchPoolIds).toEqual([IRON, VENOM]);
  });
});

describe("저장 읽기", () => {
  it("새 필드가 없는 저장은 숙련 0, 가지 없음이다", () => {
    expect(parseSkillSecretSave({ items: [], fragments: 3, slots: [] })).toMatchObject({
      fragments: 3, mastery: 0, branch: [], targets: {}, discovered: [],
    });
    expect(emptySkillSecretSave()).toMatchObject({ mastery: 0, branch: [], targets: {}, discovered: [] });
  });

  it("없는 노드, 탐색 없는 칸, 포인트를 넘는 칸을 버린다", () => {
    const parsed = parseSkillSecretSave({
      mastery: 5.9,
      branch: [id(VENOM, "refine"), id(IRON, "search"), "enh-iron_legion-secret", id(IRON, "search"), id(IRON, "target"), id(IRON, "refine"), id(IRON, "salvage")],
      targets: { [IRON]: ironTarget, [VENOM]: ironTarget, nope: "x" },
    });
    expect(parsed.mastery).toBe(5);
    // 숙련 5 = 3포인트.
    expect(parsed.branch).toEqual([id(IRON, "search"), id(IRON, "target"), id(IRON, "refine")]);
    expect(parsed.targets).toEqual({ [IRON]: ironTarget });
  });

  it("가진 비결의 종류는 얻은 종류에 든다", () => {
    const parsed = parseSkillSecretSave({
      items: [{ iid: "a", kindId: "samchim", grade: "low", value: 10 }],
      discovered: ["gyeolsa", "nope", "gyeolsa"],
    });
    expect(parsed.discovered).toEqual(["gyeolsa", "samchim"]);
  });
});
