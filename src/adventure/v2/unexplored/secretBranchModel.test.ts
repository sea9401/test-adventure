import { describe, expect, it } from "vitest";
import { secretBranchNodeId } from "@/adventure/data/v2/skillSecretBranch";
import { emptySkillSecretSave } from "@/adventure/data/v2/skillSecretSave";
import { buildSecretBranchModel, secretBranchMatchesSearch } from "./secretBranchModel";

const IRON = "iron_legion";
const node = (kind: Parameters<typeof secretBranchNodeId>[1], poolId: Parameters<typeof secretBranchNodeId>[0] = IRON) =>
  secretBranchNodeId(poolId, kind);
const stateOf = (model: ReturnType<typeof buildSecretBranchModel>, id: string) => {
  const found = model.nodes.find((entry) => entry.id === id)!;
  return [found.state, found.lockReason];
};

describe("룬 가지 지도 모델", () => {
  it("처음에는 탐색 열두 칸만 찍을 수 있고 나머지는 탐색이 없어 잠겨 있다", () => {
    const model = buildSecretBranchModel(emptySkillSecretSave(), 0);
    expect(model.nodes).toHaveLength(48);
    expect(model.nodes.filter((entry) => entry.state === "available").map((entry) => entry.kind)).toEqual(Array(12).fill("search"));
    expect(stateOf(model, node("target"))).toEqual(["locked", "needs_search"]);
    expect(model.progress).toMatchObject({ points: 2, pointsLeft: 2 });
  });

  it("탐색을 찍으면 그 무리의 나머지 칸이 열리고, 포인트가 없으면 잠긴다", () => {
    const one = buildSecretBranchModel({ ...emptySkillSecretSave(), branchPresets: [[node("search")]] }, 0);
    expect(stateOf(one, node("search"))).toEqual(["active", null]);
    expect(stateOf(one, node("target"))).toEqual(["available", null]);
    expect(stateOf(one, node("target", "venom_colony"))).toEqual(["locked", "needs_search"]);
    const spent = buildSecretBranchModel({ ...emptySkillSecretSave(), branchPresets: [[node("search"), node("target")]] }, 0);
    expect(stateOf(spent, node("refine"))).toEqual(["locked", "no_points"]);
    expect(stateOf(spent, node("search", "venom_colony"))).toEqual(["locked", "no_points"]);
    // 탐색이 없는 칸은 포인트가 없어도 탐색이 먼저다.
    expect(stateOf(spent, node("refine", "venom_colony"))).toEqual(["locked", "needs_search"]);
  });

  it("가지 선은 탐색에서 세 칸으로 뻗고, 찍은 칸으로 가는 선만 켜진다", () => {
    const model = buildSecretBranchModel({ ...emptySkillSecretSave(), branchPresets: [[node("search"), node("target")]] }, 0);
    expect(model.edges).toHaveLength(36);
    const iron = model.edges.filter((edge) => edge.from === node("search"));
    expect(iron.map((edge) => [edge.to, edge.active])).toEqual([
      [node("target"), true],
      [node("refine"), false],
      [node("salvage"), false],
    ]);
  });

  it("켜진 탐사망 프리셋의 가지로 칸 상태와 남은 포인트를 정한다", () => {
    const save = { ...emptySkillSecretSave(), branchPresets: [[], [node("search"), node("target")], [], [], []] };
    expect(stateOf(buildSecretBranchModel(save, 0), node("search"))).toEqual(["available", null]);
    expect(buildSecretBranchModel(save, 0).progress.pointsLeft).toBe(2);
    expect(stateOf(buildSecretBranchModel(save, 1), node("search"))).toEqual(["active", null]);
    expect(buildSecretBranchModel(save, 1).progress.pointsLeft).toBe(0);
  });

  it("노드 찾기는 가지 이름과 설명에도 걸린다", () => {
    const model = buildSecretBranchModel(emptySkillSecretSave(), 0);
    const search = model.nodes.find((entry) => entry.id === node("search"))!;
    expect(secretBranchMatchesSearch(search, "룬")).toBe(true);
    expect(secretBranchMatchesSearch(search, " 1/1,500 ")).toBe(true);
    expect(secretBranchMatchesSearch(search, "골드")).toBe(false);
    expect(secretBranchMatchesSearch(search, "")).toBe(false);
  });
});
