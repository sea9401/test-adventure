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
import { parseSkillSecretActionBody, runSkillSecretAction } from "./skillSecretActions";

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
