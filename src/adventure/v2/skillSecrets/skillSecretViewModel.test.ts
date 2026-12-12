import { describe, expect, it } from "vitest";
import { emptySkillSecretSave, type SkillSecretItem, type SkillSecretSave } from "@/adventure/data/v2/skillSecretSave";
import { SKILL_SECRET_KINDS } from "@/adventure/data/v2/skillSecrets";
import { skillSecretTargetsForPool } from "@/adventure/data/v2/skillSecretTargets";
import { UNEXPLORED_MONSTER_POOLS } from "@/adventure/data/v2/unexploredMonsterPools";
import type { V2SkillId } from "@/adventure/data/v2/v2Skills";
import {
  craftChoices,
  defaultSecretOwnedFilter,
  ownedSecretRows,
  secretCatalog,
  type SecretOwnedFilter,
} from "./skillSecretViewModel";

const item = (iid: string, kindId: string, extra: Partial<SkillSecretItem> = {}): SkillSecretItem =>
  ({ iid, kindId, grade: "low", value: 25, bound: false, locked: false, obtainedAt: "", seen: true, ...extra }) as SkillSecretItem;
const saveOf = (items: SkillSecretItem[], slots: SkillSecretSave["slots"] = [null, null, null]): SkillSecretSave =>
  ({ ...emptySkillSecretSave(), items, slots });
const DRAGON_BREATH = "v2c_celestialdragon_breath" as V2SkillId;
const POISON = "v2c_rogue_poison" as V2SkillId;
const all: SecretOwnedFilter = { view: "all", query: "", groupBy: "pool" };
const iids = (groups: ReturnType<typeof ownedSecretRows>) => groups.flatMap((group) => group.items.map((entry) => entry.iid));

describe("가진 비결 보기", () => {
  const save = saveOf(
    [
      item("breath", "sayeon"),
      item("poison-low", "samchim"),
      item("poison-high", "nongchim", { grade: "high", value: 150 }),
      item("iron", "gyeolsa", { grade: "apex", value: 65 }),
    ],
    ["iron", null, null],
  );

  it("장착한 스킬 보기는 장착한 스킬에 걸리는 비결과 낀 비결만 보인다", () => {
    const rows = ownedSecretRows(save, [DRAGON_BREATH], { ...all, view: "equipped" });
    // 낀 비결(iron)은 대상 스킬을 장착하지 않았어도 남는다.
    expect(iids(rows).sort()).toEqual(["breath", "iron"]);
    expect(iids(ownedSecretRows(save, [DRAGON_BREATH], all))).toHaveLength(4);
  });

  it("처음 보기: 장착한 스킬의 비결이 있으면 그것부터, 없으면 전체", () => {
    expect(defaultSecretOwnedFilter(save, [POISON]).view).toBe("equipped");
    expect(defaultSecretOwnedFilter(saveOf([item("breath", "sayeon")]), []).view).toBe("all");
    expect(defaultSecretOwnedFilter(saveOf([]), [POISON])).toEqual({ view: "all", query: "", groupBy: "pool" });
  });

  it("찾기는 스킬 이름과 비결 이름에 걸린다", () => {
    const find = (query: string) => iids(ownedSecretRows(save, [], { ...all, query })).sort();
    expect(find("독침")).toEqual(["poison-high", "poison-low"]);
    expect(find("  천룡 ")).toEqual(["breath"]);
    expect(find("농침")).toEqual(["poison-high"]);
    expect(find("사연 비결")).toEqual(["breath"]);
    expect(find("없는 이름")).toEqual([]);
  });

  it("무리로 묶으면 무리 순서대로, 묶음 안은 낀 것과 높은 등급이 위다", () => {
    const rows = ownedSecretRows(save, [], all);
    expect(rows.map((group) => group.label)).toEqual(
      UNEXPLORED_MONSTER_POOLS.filter((pool) => ["iron_legion", "red_berserkers", "venom_colony"].includes(pool.id)).map((pool) => pool.name),
    );
    const venom = rows.find((group) => group.key === "venom_colony")!;
    expect(venom.items.map((entry) => entry.iid)).toEqual(["poison-high", "poison-low"]);
  });

  it("대상 스킬과 등급으로도 묶는다", () => {
    const byTarget = ownedSecretRows(save, [], { ...all, groupBy: "target" });
    expect(byTarget.find((group) => group.label === "독침")?.items).toHaveLength(2);
    expect(byTarget).toHaveLength(3);
    const byGrade = ownedSecretRows(save, [], { ...all, groupBy: "grade" });
    expect(byGrade.map((group) => group.label)).toEqual(["극의", "상급", "하급"]);
    expect(byGrade.at(-1)!.items).toHaveLength(2);
  });
});

describe("비결 목록", () => {
  it("무리별로 대상마다 전환형과 강화형을 보이고 얻은 종류를 표시한다", () => {
    const catalog = secretCatalog(["sayeon", "samchim"]);
    expect(catalog.total).toBe(SKILL_SECRET_KINDS.length);
    expect(catalog.total).toBe(260);
    expect(catalog.found).toBe(2);
    expect(catalog.pools).toHaveLength(12);
    const venom = catalog.pools.find((pool) => pool.poolId === "venom_colony")!;
    expect([venom.found, venom.total]).toEqual([1, 24]);
    const poison = venom.targets.find((target) => target.name === "독침")!;
    expect(poison.kinds.map((kind) => [kind.id, kind.typeLabel, kind.found])).toEqual([
      ["nongchim", "전환형", false],
      ["samchim", "강화형", true],
    ]);
  });

  it("규칙 문장은 하급에서 극의까지의 범위로 적는다", () => {
    const venom = secretCatalog([]).pools.find((pool) => pool.poolId === "venom_colony")!;
    const samchim = venom.targets.flatMap((target) => target.kinds).find((kind) => kind.id === "samchim")!;
    expect(samchim.text).toBe("독침이 맞으면 25~100% 확률로 중독을 1중첩 더 겁니다.");
    expect(samchim.name).toBe("삼침 비결");
  });
});

describe("제작 선택", () => {
  it("무리의 대상마다 전환형과 강화형을 고를 수 있고 장착한 스킬이 위에 온다", () => {
    const targets = skillSecretTargetsForPool("venom_colony");
    const plain = craftChoices("venom_colony", []);
    expect(plain.map((choice) => choice.targetId)).toEqual(targets.map((target) => target.id));
    expect(plain[0]).toMatchObject({ name: "독침", equipped: false, convert: { id: "nongchim" }, boost: { id: "samchim" } });
    const last = targets.at(-1)!;
    const equipped = craftChoices("venom_colony", [last.skillIds[0]]);
    expect(equipped[0]).toMatchObject({ targetId: last.id, equipped: true });
    expect(equipped.slice(1).map((choice) => choice.targetId)).toEqual(targets.slice(0, -1).map((target) => target.id));
  });
});
