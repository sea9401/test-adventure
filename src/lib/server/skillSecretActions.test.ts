import { beforeEach, describe, expect, it, vi } from "vitest";

const store = vi.hoisted(() => new Map<string, unknown>());
const locks = vi.hoisted(() => [] as string[]);

vi.mock("@/lib/server/savesKv", () => ({
  lockSaveForUpdate: vi.fn(async (_tx: unknown, userId: string, key: string, fallback: unknown) => {
    locks.push(key);
    return structuredClone(store.get(`${userId}:${key}`) ?? fallback);
  }),
  upsertSave: vi.fn(async (_tx: unknown, userId: string, key: string, value: unknown) => {
    store.set(`${userId}:${key}`, structuredClone(value));
  }),
}));

import { SKILL_SECRETS_SAVE_KEY, type SkillSecretItem } from "@/adventure/data/v2/skillSecretSave";
import { secretBranchNodeId } from "@/adventure/data/v2/skillSecretBranch";
import { skillSecretTargetsForPool } from "@/adventure/data/v2/skillSecretTargets";
import { parseSkillSecretActionBody, runSkillSecretAction } from "./skillSecretActions";
import { UNEXPLORED_REFUND_GOLD_COST } from "./unexploredService";

const NOW = new Date("2026-12-10T00:00:00.000Z");
const VENOM_MATERIAL = "v2_unexplored_venom_colony_material";
const tx = {} as never;

function item(iid: string, overrides: Partial<SkillSecretItem> = {}): SkillSecretItem {
  return {
    iid,
    kindId: "samchim",
    grade: "low",
    value: 27,
    bound: false,
    locked: false,
    obtainedAt: NOW.toISOString(),
    seen: true,
    ...overrides,
  };
}

function seed(character: Record<string, unknown>, secrets: Record<string, unknown>) {
  store.set("u:character.v2", character);
  store.set(`u:${SKILL_SECRETS_SAVE_KEY}`, secrets);
}

const deps = (rngValue: number) => ({ rng: () => rngValue, now: NOW, newIid: () => "made" });

beforeEach(() => {
  store.clear();
  locks.length = 0;
});

describe("비결 합성 API", () => {
  it("성공해도 실패해도 골드 100만과 재료 10개가 빠지고 소모 기록을 남긴다", async () => {
    for (const rngValue of [0.1, 0.9]) {
      seed(
        { gold: 1_500_000, bankedGold: 0, materials: { [VENOM_MATERIAL]: 12 } },
        { items: [item("a"), item("b"), item("c")] },
      );
      const result = await runSkillSecretAction(tx, "u", { action: "merge", iids: ["a", "b", "c"] }, deps(rngValue));
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(store.get("u:character.v2")).toMatchObject({ gold: 500_000, materials: { [VENOM_MATERIAL]: 2 } });
      expect(result.effects.economy).toEqual({
        eventType: "sink.skill_secret.merge",
        goldDelta: -1_000_000,
        itemKind: "material",
        itemId: VENOM_MATERIAL,
        quantity: 10,
        detail: { fromGrade: "low", success: rngValue < 0.2 },
      });
    }
  });

  it("소지금이 모자라면 은행에서 나머지를 낸다", async () => {
    seed(
      { gold: 300_000, bankedGold: 900_000, materials: { [VENOM_MATERIAL]: 10 } },
      { items: [item("a"), item("b"), item("c")] },
    );
    await runSkillSecretAction(tx, "u", { action: "merge", iids: ["a", "b", "c"] }, deps(0.9));
    expect(store.get("u:character.v2")).toMatchObject({ gold: 0, bankedGold: 200_000 });
    expect(store.get("u:character.v2")).not.toHaveProperty(`materials.${VENOM_MATERIAL}`);
  });

  it("골드나 재료가 모자라면 아무것도 바뀌지 않는다", async () => {
    const secrets = { items: [item("a"), item("b"), item("c")] };
    seed({ gold: 999_999, bankedGold: 0, materials: { [VENOM_MATERIAL]: 10 } }, secrets);
    expect(await runSkillSecretAction(tx, "u", { action: "merge", iids: ["a", "b", "c"] }, deps(0.1))).toEqual({ ok: false, error: "gold" });
    seed({ gold: 2_000_000, bankedGold: 0, materials: { [VENOM_MATERIAL]: 9 } }, secrets);
    expect(await runSkillSecretAction(tx, "u", { action: "merge", iids: ["a", "b", "c"] }, deps(0.1))).toEqual({ ok: false, error: "material" });
    expect(store.get(`u:${SKILL_SECRETS_SAVE_KEY}`)).toEqual(secrets);
  });

  it("극의 합성에 성공하면 소식을 한 번 남긴다", async () => {
    seed(
      { gold: 1_000_000, materials: { [VENOM_MATERIAL]: 10 } },
      { items: ["a", "b", "c"].map((iid) => item(iid, { grade: "high", value: 65 })) },
    );
    const result = await runSkillSecretAction(tx, "u", { action: "merge", iids: ["a", "b", "c"] }, deps(0));
    expect(result.ok && result.effects.apexKindId).toBe("samchim");
  });

  it("골드 저장을 비결 저장보다 먼저 잠근다(사냥과 같은 순서)", async () => {
    seed({ gold: 1_000_000, materials: { [VENOM_MATERIAL]: 10 } }, { items: [item("a"), item("b"), item("c")] });
    await runSkillSecretAction(tx, "u", { action: "merge", iids: ["a", "b", "c"] }, deps(0.9));
    expect(locks).toEqual(["character.v2", SKILL_SECRETS_SAVE_KEY]);
  });
});

describe("비결 분해·제작·칸 API", () => {
  it("같은 비결을 두 번 분해하면 두 번째는 실패하고 조각은 한 번만 오른다", async () => {
    seed({}, { items: [item("a")], fragments: 0 });
    const first = await runSkillSecretAction(tx, "u", { action: "dismantle", iids: ["a"] }, deps(0));
    const second = await runSkillSecretAction(tx, "u", { action: "dismantle", iids: ["a"] }, deps(0));
    expect(first.ok).toBe(true);
    expect(second).toEqual({ ok: false, error: "not_found" });
    expect(store.get(`u:${SKILL_SECRETS_SAVE_KEY}`)).toMatchObject({ fragments: 1, items: [] });
    expect(locks).toEqual([SKILL_SECRETS_SAVE_KEY, SKILL_SECRETS_SAVE_KEY]);
  });

  it("보유 500개면 제작을 막고 골드를 받지 않는다", async () => {
    seed(
      { gold: 5_000_000, materials: { [VENOM_MATERIAL]: 50 } },
      { items: Array.from({ length: 500 }, (_, index) => item(`i${index}`)), fragments: 9999 },
    );
    expect(await runSkillSecretAction(tx, "u", { action: "craft", kindId: "samchim", grade: "low" }, deps(0))).toEqual({ ok: false, error: "cap" });
    expect(store.get("u:character.v2")).toMatchObject({ gold: 5_000_000 });
  });

  it("제작하면 조각·골드·재료를 내고 제작 기록을 남긴다", async () => {
    seed({ gold: 1_000_000, materials: { [VENOM_MATERIAL]: 10 } }, { fragments: 40 });
    const result = await runSkillSecretAction(tx, "u", { action: "craft", kindId: "samchim", grade: "low" }, deps(0));
    expect(result).toMatchObject({ ok: true, save: { fragments: 0, items: [{ iid: "made", grade: "low" }] } });
    expect(result.ok && result.effects.economy?.eventType).toBe("sink.skill_secret.craft");
  });

  it("처음 끼면 묶였다고 알려 준다", async () => {
    seed({}, { items: [item("a")] });
    const result = await runSkillSecretAction(tx, "u", { action: "equip", slot: 0, iid: "a" }, deps(0));
    expect(result).toMatchObject({ ok: true, result: { newlyBound: true }, save: { slots: ["a", null, null] } });
  });
});

describe("비결 가지 API", () => {
  const IRON = "iron_legion";
  const node = (kind: Parameters<typeof secretBranchNodeId>[1], poolId: Parameters<typeof secretBranchNodeId>[0] = IRON) =>
    secretBranchNodeId(poolId, kind);
  const stored = () => store.get(`u:${SKILL_SECRETS_SAVE_KEY}`) as { branch: string[]; targets: Record<string, string> };
  const run = (body: Parameters<typeof runSkillSecretAction>[2]) => runSkillSecretAction(tx, "u", body, deps(0));
  const ironTarget = skillSecretTargetsForPool(IRON)[0].id;

  it("처음 2포인트로 탐색과 표적 지정을 찍고, 포인트가 없으면 거절한다", async () => {
    seed({ gold: 0 }, {});
    expect(await run({ action: "branch_allocate", nodeId: node("search") })).toMatchObject({ ok: true, save: { branch: [node("search")] } });
    expect(await run({ action: "branch_allocate", nodeId: node("target") })).toMatchObject({ ok: true });
    expect(await run({ action: "branch_allocate", nodeId: node("refine") })).toEqual({ ok: false, error: "no_points" });
    expect(stored().branch).toEqual([node("search"), node("target")]);
    // 찍는 데는 골드가 들지 않아 골드 저장을 잠그지 않는다.
    expect(locks).toEqual([SKILL_SECRETS_SAVE_KEY, SKILL_SECRETS_SAVE_KEY, SKILL_SECRETS_SAVE_KEY]);
  });

  it("없는 노드, 탐색 없는 칸, 이미 찍은 칸을 거절한다", async () => {
    seed({}, { branch: [node("search")] });
    expect(await run({ action: "branch_allocate", nodeId: "secret-nope-search" })).toEqual({ ok: false, error: "unknown" });
    expect(await run({ action: "branch_allocate", nodeId: node("refine", "venom_colony") })).toEqual({ ok: false, error: "needs_search" });
    expect(await run({ action: "branch_allocate", nodeId: node("search") })).toEqual({ ok: false, error: "already" });
    expect(stored().branch).toEqual([node("search")]);
  });

  it("남은 포인트가 하나면 잇따른 두 요청 가운데 하나만 찍힌다", async () => {
    seed({}, { branch: [node("search")] });
    const results = [
      await run({ action: "branch_allocate", nodeId: node("target") }),
      await run({ action: "branch_allocate", nodeId: node("salvage") }),
    ];
    expect(results.map((result) => result.ok)).toEqual([true, false]);
    expect(stored().branch).toEqual([node("search"), node("target")]);
  });

  it("되돌리기는 탐사망 노드 되돌리기와 같은 골드를 내고 포인트를 돌려준다", async () => {
    seed({ gold: 700_000, bankedGold: 0 }, { branch: [node("search"), node("target")], targets: { [IRON]: ironTarget } });
    const refunded = await run({ action: "branch_refund", nodeId: node("target") });
    expect(refunded).toMatchObject({ ok: true, save: { branch: [node("search")], targets: {} } });
    const character = store.get("u:character.v2") as { gold: number; bankedGold: number };
    expect(character.gold + character.bankedGold).toBe(700_000 - UNEXPLORED_REFUND_GOLD_COST);
    expect(locks).toEqual(["character.v2", SKILL_SECRETS_SAVE_KEY]);
    // 돌려받은 포인트로 다른 칸을 찍을 수 있다.
    expect(await run({ action: "branch_allocate", nodeId: node("refine") })).toMatchObject({ ok: true });
  });

  it("되돌릴 수 없으면 골드를 받지 않는다", async () => {
    seed({ gold: 9_000_000 }, { branch: [node("search"), node("target")] });
    expect(await run({ action: "branch_refund", nodeId: node("search") })).toEqual({ ok: false, error: "has_children" });
    expect(await run({ action: "branch_refund", nodeId: node("refine") })).toEqual({ ok: false, error: "not_allocated" });
    expect(await run({ action: "branch_refund", nodeId: "nope" })).toEqual({ ok: false, error: "unknown" });
    expect(store.get("u:character.v2")).toEqual({ gold: 9_000_000 });
    seed({ gold: UNEXPLORED_REFUND_GOLD_COST - 1 }, { branch: [node("search")] });
    expect(await run({ action: "branch_refund", nodeId: node("search") })).toEqual({ ok: false, error: "gold" });
    expect(stored().branch).toEqual([node("search")]);
  });

  it("표적은 표적 지정을 찍은 무리에서 그 무리의 대상으로만 정한다", async () => {
    seed({}, { branch: [node("search"), node("target")] });
    const venomTarget = skillSecretTargetsForPool("venom_colony")[0].id;
    expect(await run({ action: "set_target", poolId: "venom_colony", targetId: venomTarget })).toEqual({ ok: false, error: "no_target_node" });
    expect(await run({ action: "set_target", poolId: IRON, targetId: venomTarget })).toEqual({ ok: false, error: "wrong_pool" });
    expect(await run({ action: "set_target", poolId: IRON, targetId: ironTarget })).toMatchObject({ ok: true, save: { targets: { [IRON]: ironTarget } } });
    expect(stored().targets).toEqual({ [IRON]: ironTarget });
    expect(await run({ action: "set_target", poolId: IRON, targetId: null })).toMatchObject({ ok: true, save: { targets: {} } });
    expect(locks.every((key) => key === SKILL_SECRETS_SAVE_KEY)).toBe(true);
  });

  it("가지 요청 본문을 거른다", () => {
    expect(parseSkillSecretActionBody({ action: "branch_allocate", nodeId: "x" })).toEqual({ action: "branch_allocate", nodeId: "x" });
    expect(parseSkillSecretActionBody({ action: "branch_refund", nodeId: "x" })).toEqual({ action: "branch_refund", nodeId: "x" });
    expect(parseSkillSecretActionBody({ action: "branch_allocate", nodeId: 3 })).toBeNull();
    expect(parseSkillSecretActionBody({ action: "branch_refund" })).toBeNull();
    expect(parseSkillSecretActionBody({ action: "set_target", poolId: IRON, targetId: "t" })).toEqual({ action: "set_target", poolId: IRON, targetId: "t" });
    expect(parseSkillSecretActionBody({ action: "set_target", poolId: IRON, targetId: null })).toEqual({ action: "set_target", poolId: IRON, targetId: null });
    expect(parseSkillSecretActionBody({ action: "set_target", poolId: "nope", targetId: "t" })).toBeNull();
    expect(parseSkillSecretActionBody({ action: "set_target", poolId: IRON })).toBeNull();
    expect(parseSkillSecretActionBody({ action: "set_target", poolId: IRON, targetId: 3 })).toBeNull();
  });
});

describe("요청 본문 해석", () => {
  it("모르는 동작과 잘못된 값을 거른다", () => {
    expect(parseSkillSecretActionBody({ action: "merge", iids: ["a", "b", "c"] })).toEqual({ action: "merge", iids: ["a", "b", "c"] });
    expect(parseSkillSecretActionBody({ action: "equip", slot: 1, iid: "a" })).toEqual({ action: "equip", slot: 1, iid: "a" });
    expect(parseSkillSecretActionBody({ action: "lock", iid: "a", locked: true })).toEqual({ action: "lock", iid: "a", locked: true });
    expect(parseSkillSecretActionBody({ action: "craft", kindId: "samchim", grade: "apex" })).toEqual({ action: "craft", kindId: "samchim", grade: "apex" });
    expect(parseSkillSecretActionBody({ action: "craft", kindId: "nope", grade: "apex" })).toBeNull();
    expect(parseSkillSecretActionBody({ action: "merge", iids: "a" })).toBeNull();
    expect(parseSkillSecretActionBody({ action: "dismantle", iids: Array.from({ length: 501 }, () => "a") })).toBeNull();
    expect(parseSkillSecretActionBody({ action: "unknown" })).toBeNull();
    expect(parseSkillSecretActionBody(null)).toBeNull();
  });
});
