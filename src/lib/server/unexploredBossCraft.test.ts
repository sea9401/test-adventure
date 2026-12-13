import { describe, expect, it } from "vitest";
import { SUMMON_SCROLL_MATERIAL_ID } from "@/adventure/data/v2/coopBosses";
import {
  UNEXPLORED_BOSSES,
  UNEXPLORED_SUMMON_STONE_SCROLL_COST,
} from "@/adventure/data/v2/unexploredBosses";
import {
  UNEXPLORED_SUMMON_STONE_GOLD_COST,
  applyUnexploredBossCraft,
  applyUnexploredFinalBossCraft,
} from "./unexploredBossCraft";

const BOSS = UNEXPLORED_BOSSES.tracking_weapon;
const MATERIAL_A = "v2_unexplored_runaway_machines_material";
const MATERIAL_B = "v2_unexplored_shadow_stalkers_material";

function readyCharacter() {
  return {
    level: 100,
    gold: UNEXPLORED_SUMMON_STONE_GOLD_COST,
    materials: {
      [MATERIAL_A]: 10,
      [MATERIAL_B]: 10,
      [SUMMON_SCROLL_MATERIAL_ID]: UNEXPLORED_SUMMON_STONE_SCROLL_COST,
    },
    unexplored: {
      selectedNodeIds: ["start", "deep-boss"],
      traces: {
        runaway_machines: 500,
        shadow_stalkers: 500,
      },
    },
  };
}

describe("applyUnexploredBossCraft", () => {
  it.each([
    ["trace_a", (save: ReturnType<typeof readyCharacter>) => {
      save.unexplored.traces.runaway_machines = 499;
    }, "insufficient_trace"],
    ["trace_b", (save: ReturnType<typeof readyCharacter>) => {
      save.unexplored.traces.shadow_stalkers = 499;
    }, "insufficient_trace"],
    ["material_a", (save: ReturnType<typeof readyCharacter>) => {
      save.materials[MATERIAL_A] = 9;
    }, "insufficient_material"],
    ["material_b", (save: ReturnType<typeof readyCharacter>) => {
      save.materials[MATERIAL_B] = 9;
    }, "insufficient_material"],
    ["scroll", (save: ReturnType<typeof readyCharacter>) => {
      save.materials[SUMMON_SCROLL_MATERIAL_ID] =
        UNEXPLORED_SUMMON_STONE_SCROLL_COST - 1;
    }, "insufficient_scrolls"],
    ["gold", (save: ReturnType<typeof readyCharacter>) => {
      save.gold = UNEXPLORED_SUMMON_STONE_GOLD_COST - 1;
    }, "insufficient_gold"],
  ])("재료 부족(%s)이면 아무것도 차감하지 않는다", (_label, mutate, error) => {
    const character = readyCharacter();
    mutate(character);
    const before = structuredClone(character);

    expect(
      applyUnexploredBossCraft(character, "tracking_weapon", "req-1", 100),
    ).toEqual({ ok: false, error });
    expect(character).toEqual(before);
  });

  it("우두머리의 흔적 노드가 비활성이면 제작하지 않는다", () => {
    const character = readyCharacter();
    character.unexplored.selectedNodeIds = ["start"];
    expect(
      applyUnexploredBossCraft(character, "tracking_weapon", "req-1", 100),
    ).toEqual({ ok: false, error: "boss_node_required" });
  });

  it("제작식 전부를 차감하고 소환석·업적·영수증을 한 번에 기록한다", () => {
    const result = applyUnexploredBossCraft(
      readyCharacter(),
      "tracking_weapon",
      "req-success",
      123_456,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.idempotent).toBe(false);
    expect(result.character.gold).toBe(0);
    expect(result.character.materials).toMatchObject({
      [BOSS.summonMaterialId]: 1,
    });
    expect(result.character.materials[MATERIAL_A]).toBeUndefined();
    expect(result.character.materials[MATERIAL_B]).toBeUndefined();
    expect(result.character.materials[SUMMON_SCROLL_MATERIAL_ID]).toBeUndefined();
    expect(result.character.unexplored.traces.runaway_machines).toBeUndefined();
    expect(result.character.unexplored.traces.shadow_stalkers).toBeUndefined();
    expect(result.character.unexplored.achievementIds).toContain(
      "first_summon_stone_craft",
    );
    expect(result.receipt).toEqual({
      requestId: "req-success",
      bossId: "tracking_weapon",
      craftedAt: 123_456,
      baseGoldCost: UNEXPLORED_SUMMON_STONE_GOLD_COST,
      goldCost: UNEXPLORED_SUMMON_STONE_GOLD_COST,
      liberationDiscountPct: 0,
    });
  });

  it("할인된 실제 골드 비용을 영수증에 고정해 재시도에도 보존한다", () => {
    const first = applyUnexploredBossCraft(
      readyCharacter(),
      "tracking_weapon",
      "req-discount",
      100,
      10,
    );
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.character.gold).toBe(
      UNEXPLORED_SUMMON_STONE_GOLD_COST * 0.1,
    );
    expect(first.receipt).toMatchObject({
      baseGoldCost: UNEXPLORED_SUMMON_STONE_GOLD_COST,
      goldCost: UNEXPLORED_SUMMON_STONE_GOLD_COST * 0.9,
      liberationDiscountPct: 10,
    });

    const retry = applyUnexploredBossCraft(
      first.character,
      "tracking_weapon",
      "req-discount",
      999,
      0,
    );
    expect(retry.ok).toBe(true);
    if (!retry.ok) return;
    expect(retry.receipt).toEqual(first.receipt);
  });

  it("같은 requestId 재시도는 최초 영수증을 반환하고 다시 차감하지 않는다", () => {
    const first = applyUnexploredBossCraft(
      readyCharacter(),
      "tracking_weapon",
      "req-retry",
      100,
    );
    expect(first.ok).toBe(true);
    if (!first.ok) return;

    const retry = applyUnexploredBossCraft(
      first.character,
      "tracking_weapon",
      "req-retry",
      999,
    );
    expect(retry.ok).toBe(true);
    if (!retry.ok) return;
    expect(retry.idempotent).toBe(true);
    expect(retry.receipt.craftedAt).toBe(100);
    expect(retry.character).toEqual(first.character);
  });

  it("같은 requestId를 다른 보스에 재사용하면 충돌한다", () => {
    const first = applyUnexploredBossCraft(
      readyCharacter(),
      "tracking_weapon",
      "req-conflict",
      100,
    );
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(
      applyUnexploredBossCraft(
        first.character,
        "toxic_blood_lord",
        "req-conflict",
        200,
      ),
    ).toEqual({ ok: false, error: "request_conflict" });
  });
});

describe("applyUnexploredFinalBossCraft", () => {
  const CORE = "v2_unexplored_boss_core";
  const STONE = "v2_unexplored_unreached_king_summon_stone";
  // 은행 골드를 함께 쓰는지는 spendGold의 설정에 달려 있어 여기서는 소지금만 쓴다.
  const ready = () => ({ level: 100, gold: 11_000_000, materials: { [CORE]: 31 }, unexplored: {} });

  it("핵이 29개면 만들지 않고 아무것도 차감하지 않는다", () => {
    const character = { ...ready(), materials: { [CORE]: 29 } };
    const before = structuredClone(character);
    expect(applyUnexploredFinalBossCraft(character, "req", 1)).toEqual({ ok: false, error: "insufficient_material" });
    expect(character).toEqual(before);
  });

  it("골드가 모자라면 만들지 않는다", () => {
    const character = { ...ready(), gold: 9_999_999 };
    expect(applyUnexploredFinalBossCraft(character, "req", 1)).toEqual({ ok: false, error: "insufficient_gold" });
  });

  it("탐사망 노드나 흔적 없이 핵 30개와 골드 1,000만으로 만든다", () => {
    const result = applyUnexploredFinalBossCraft(ready(), "req-king", 777);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.idempotent).toBe(false);
    expect(result.character.materials).toEqual({ [CORE]: 1, [STONE]: 1 });
    expect(result.character.gold).toBe(1_000_000);
    expect(result.character.unexplored.achievementIds).toContain("first_summon_stone_craft");
    expect(result.receipt).toEqual({
      requestId: "req-king", bossId: "unreached_king", craftedAt: 777,
      baseGoldCost: 10_000_000, goldCost: 10_000_000, liberationDiscountPct: 0,
    });
  });

  it("같은 요청 id 재시도는 한 번만 만든다", () => {
    const first = applyUnexploredFinalBossCraft(ready(), "req-king", 1);
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    const retry = applyUnexploredFinalBossCraft(first.character, "req-king", 2);
    expect(retry).toMatchObject({ ok: true, idempotent: true, receipt: first.receipt });
    if (!retry.ok) return;
    expect(retry.character.materials).toEqual(first.character.materials);
    expect(retry.character.gold).toBe(first.character.gold);
  });

  it("다른 보스 제작에 쓴 요청 id는 충돌로 거부하고, 반대도 같다", () => {
    const king = applyUnexploredFinalBossCraft({ ...readyCharacter(), gold: 20_000_000, materials: { ...readyCharacter().materials, [CORE]: 30 } }, "shared", 1);
    expect(king.ok).toBe(true);
    if (!king.ok) return;
    expect(applyUnexploredBossCraft(king.character, "tracking_weapon", "shared", 2)).toEqual({ ok: false, error: "request_conflict" });
    const weapon = applyUnexploredBossCraft(readyCharacter(), "tracking_weapon", "shared-2", 1);
    expect(weapon.ok).toBe(true);
    if (!weapon.ok) return;
    expect(applyUnexploredFinalBossCraft({ ...weapon.character, materials: { ...weapon.character.materials, [CORE]: 30 } }, "shared-2", 2)).toEqual({ ok: false, error: "request_conflict" });
  });

  it("장비 해방 제작 할인을 골드에 적용하고 영수증에 남긴다", () => {
    const result = applyUnexploredFinalBossCraft(ready(), "req-discount", 1, 10);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.receipt).toMatchObject({ baseGoldCost: 10_000_000, goldCost: 9_000_000, liberationDiscountPct: 10 });
    expect(result.character.gold).toBe(2_000_000);
  });
});
