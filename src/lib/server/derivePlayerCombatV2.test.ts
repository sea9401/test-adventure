// PR-S1 5배 해상도 — 단위 테스트는 pure 함수 aggregateV2Equipment 만 (db 의존 derive 는 통합/sim).
// expected 값들은 PR-S1 5배 스케일 (옛값 × 5) 로 갱신.

import { describe, expect, it } from "vitest";
import {
  aggregateV2Equipment,
  collectEquipSignatures,
  CRIT_MULT_CEIL,
  CRIT_MULT_SCALE,
  derivePlayerCombatV2,
  derivePlayerCombatV2FromSaves,
  derivePlayerCombatV2Pure,
  MAGIC_ATK_PER_INT,
  stackedDefenseIncreasePct,
  stackedDamageReductionPct,
  stackedMaxHpIncreasePct,
  stackedVitalityIncreasePct,
  v2LevelGrowthHpMp,
  V2_BASE_COMBAT_BONUS,
  VIT_ATK_COEF,
} from "./derivePlayerCombatV2";
import {
  ATK_PER_STR,
  diminishingExtraAttackChancePct,
  HP_PER_VIT,
  MAGIC_DEF_PER_INT,
  MAGIC_DEF_PER_SPI,
} from "./v2CombatCoefficients";
import { CRIT_MULT_BASE } from "@/adventure/data/v2/v2CombatConstants";
import {
  V2_BASE_HP,
  V2_BASE_MP,
  V2_HP_PER_LEVEL,
  V2_MP_PER_LEVEL,
} from "@/adventure/data/v2/v2Stats";
import { V2_EQUIPMENT, type V2EquipmentId } from "@/adventure/data/v2/v2Equipment";
import { V2_JOB_CATALOG } from "@/adventure/data/v2/v2JobCatalog";
import { emptyEquippedLiberationEffects } from "@/adventure/data/v2/equipmentLiberationEffects";

describe("aggregateV2Equipment (PR-4a 위력/무게/옵션)", () => {
  it("빈 장비 → 모든 키 0", () => {
    expect(aggregateV2Equipment({})).toEqual({
      atk: 0,
      magicAtk: 0,
      def: 0,
      magicDef: 0,
      weight: 0,
      crit: 0,
      mp: 0,
      eva: 0,
      accuracy: 0,
      hp: 0,
      critMult: 0,
      spd: 0,
      healPowerPct: 0,
      critResist: 0,
      statusDamageReductionPct: 0,
      basicAttackDamagePct: 0,
      extraBasicAttackDamagePct: 0,
      statusDotDamagePct: 0,
    });
  });

  it("삼재 침식 2·3세트의 주기 피해 보너스는 15%와 40%로 합산된다", () => {
    const two = { armor: "v2_unexplored_triad_decay_armor", gloves: "v2_unexplored_triad_decay_gloves" } as const;
    const three = { ...two, ring: "v2_unexplored_triad_decay_ring" } as const;
    expect(aggregateV2Equipment(two).statusDotDamagePct).toBe(15);
    expect(aggregateV2Equipment(three).statusDotDamagePct).toBe(40);
    const { player } = derivePlayerCombatV2Pure({ level: 50, v2Equipped: three });
    expect(player.statusDotDamagePct).toBe(40);
    expect(player).not.toHaveProperty("poisonDamagePct");
    expect(player).not.toHaveProperty("unexploredSetEffects");
  });

  it("평타·추가 평타 정적 보너스는 일반 시그니처와 분리해서 전달한다", () => {
    const precision = { boots: "v2_unexplored_precision_hunt_boots", ring: "v2_unexplored_precision_hunt_ring" } as const;
    const chain = { boots: "v2_unexplored_chain_drive_boots", ring: "v2_unexplored_chain_drive_ring" } as const;
    expect(aggregateV2Equipment(precision).basicAttackDamagePct).toBe(15);
    expect(derivePlayerCombatV2Pure({ level: 50, v2Equipped: precision }).player.basicAttackDamagePct).toBe(15);
    expect(aggregateV2Equipment(chain).extraBasicAttackDamagePct).toBe(20);
    expect(derivePlayerCombatV2Pure({ level: 50, v2Equipped: chain }).player.extraBasicAttackDamagePct).toBe(20);
    expect(collectEquipSignatures(precision)).toEqual([]);
  });

  it("활성 특화 효과는 2·3단계별로 전달하고 미장착 필드는 생략한다", () => {
    const two = { gloves: "v2_unexplored_freezing_lock_gloves", ring: "v2_unexplored_freezing_lock_ring" } as const;
    const three = { ...two, armor: "v2_unexplored_freezing_lock_armor" } as const;
    expect(derivePlayerCombatV2Pure({ level: 50, v2Equipped: two }).player.unexploredSetEffects).toEqual([
      { kind: "frost_mark", label: "서리 표식" },
    ]);
    expect(derivePlayerCombatV2Pure({ level: 50, v2Equipped: three }).player.unexploredSetEffects).toEqual([
      { kind: "frost_mark", label: "서리 표식" },
      { kind: "freezing_lock", label: "빙점 봉쇄" },
    ]);
    expect(collectEquipSignatures(three)).toEqual([]);
    const plain = derivePlayerCombatV2Pure({ level: 50 }).player;
    for (const key of ["unexploredSetEffects", "basicAttackDamagePct", "extraBasicAttackDamagePct", "statusDotDamagePct"]) {
      expect(plain).not.toHaveProperty(key);
    }
  });

  it("미개척지 보스 고유 효과를 장비 단품으로 전달하고 미장착 필드는 생략한다", () => {
    const equipped = { weapon: "v2_unexplored_toxic_blood_claw", armor: "v2_unexplored_invincible_fortress_armor" } as const;
    expect(derivePlayerCombatV2Pure({ level: 50, v2Equipped: equipped }).player.unexploredBossEffects).toEqual([
      "toxic_claw",
      "invincible_bulwark",
    ]);
    expect(derivePlayerCombatV2Pure({ level: 50 }).player).not.toHaveProperty("unexploredBossEffects");
  });

  it("무통의 성물 상태이상 피해 감소를 전투 스탯으로 전달한다", () => {
    const aggregate = aggregateV2Equipment({
      necklace: "v2_crafted_painless_relic",
    });
    expect(aggregate.statusDamageReductionPct).toBe(65);

    const { player } = derivePlayerCombatV2Pure({
      level: 50,
      v2Equipped: { necklace: "v2_crafted_painless_relic" },
    });
    expect(player.statusDamageReductionPct).toBe(65);
  });

  it("SPI gear 옵션(PR-2) — magicDef 옵션 → acc.magicDef, healPowerPct 옵션 → acc.healPowerPct", () => {
    // 경갑 T3 = magicDef 옵션 14(갑옷 위력은 물방). 목걸이 T3 = healPowerPct 옵션 8(+위력→magicDef).
    const armor = aggregateV2Equipment({ armor: "v2_windweave_cloak" });
    expect(armor.magicDef).toBe(14);
    expect(armor.healPowerPct).toBe(0);
    const neck = aggregateV2Equipment({ necklace: "v2_mana_essence" });
    expect(neck.healPowerPct).toBe(8);
    expect(neck.magicDef).toBeGreaterThan(0); // 목걸이 위력 → magicDef
  });
  it("SPI gear — 장비 healPowerPct 가 healMult 에 곱연산(패시브와 합산 경로)", () => {
    const plain = derivePlayerCombatV2Pure({ level: 50, v2Equipped: {} }).player;
    const geared = derivePlayerCombatV2Pure({
      level: 50,
      v2Equipped: { necklace: "v2_mana_essence" }, // healPowerPct 8
    }).player;
    // 목걸이는 1차 스탯(vit/spi) 무변(PR-4a) → healMult 의 정신/활력항 동일, 회복강화 8%만 곱연산.
    expect(geared.healMult ?? 1).toBeCloseTo((plain.healMult ?? 1) * 1.08, 4);
  });

  it("철검 T1 (위력 → 물공) → atk=무기위력, magicAtk=0, weight=0, 속도 페널티 옵션", () => {
    // 지팡이를 제외한 무기 위력은 물리 공격력에만 먹인다. 위력값은 카탈로그 기준(다이얼 변경에 견고).
    const swordPow = V2_EQUIPMENT.v2_iron_sword.power;
    const a = aggregateV2Equipment({ weapon: "v2_iron_sword" });
    expect(a.atk).toBe(swordPow);
    expect(a.magicAtk).toBe(0);
    expect(a.weight).toBe(0);
    expect(a.spd).toBe(-4);
    expect(a.def).toBe(0);
    expect(a.crit).toBe(0);
  });

  it("지팡이 T1 (위력 → 마공) → magicAtk=무기위력, atk=0", () => {
    const staffPow = V2_EQUIPMENT.v2_oak_staff.power;
    const a = aggregateV2Equipment({ weapon: "v2_oak_staff" });
    expect(a.atk).toBe(0);
    expect(a.magicAtk).toBe(staffPow);
  });

  it("지팡이는 대표 공격력을 마공으로 표시하고 다른 무기는 기존 물공 표시에 폴백한다", () => {
    const staff = derivePlayerCombatV2Pure({
      level: 50,
      v2Equipped: { weapon: "v2_oak_staff" },
    }).player;
    const sword = derivePlayerCombatV2Pure({
      level: 50,
      v2Equipped: { weapon: "v2_iron_sword" },
    }).player;

    expect(staff.displayAttack).toBe("magic");
    expect(sword.displayAttack).toBeUndefined();
    expect(staff.weaponType).toBe("staff");
    expect(sword.weaponType).toBe("greatsword");
    expect(derivePlayerCombatV2Pure({ level: 50, v2Equipped: {} }).player.weaponType).toBeUndefined();
  });

  it("6T 추적 장비의 명중 옵션이 PvE/PvP 공용 accRating에 반영된다", () => {
    const id = "v2_storm_gale_bow" as const;
    const optionAccuracy = V2_EQUIPMENT[id].options?.accuracy ?? 0;
    expect(aggregateV2Equipment({ weapon: id }).accuracy).toBe(optionAccuracy);
    const plain = derivePlayerCombatV2Pure({ level: 50, v2Equipped: {} }).player;
    const geared = derivePlayerCombatV2Pure({
      level: 50,
      v2Equipped: { weapon: id },
    }).player;
    expect((geared.accRating ?? 0) - (plain.accRating ?? 0)).toBe(
      optionAccuracy,
    );
  });

  it("명궁의 안목을 장착하면 무기 종류와 무관하게 적중도 공격력 전환이 적용된다", () => {
    const derive = (
      weapon: "v2_storm_gale_bow" | "v2_iron_sword",
      equipped: boolean,
    ) =>
      derivePlayerCombatV2Pure({
        level: 50,
        allocatedStats: { dex: 300 },
        v2Equipped: { weapon },
        passiveAccuracyPct: 30,
        passiveAccuracyToAtkCoef: equipped ? 0.45 : 0,
      }).player;

    const bowWithAim = derive("v2_storm_gale_bow", true);
    const bowWithoutAim = derive("v2_storm_gale_bow", false);
    const swordWithAim = derive("v2_iron_sword", true);
    const swordWithoutAim = derive("v2_iron_sword", false);
    expect(bowWithAim.atk - bowWithoutAim.atk).toBe(
      Math.floor(Math.max(0, (bowWithAim.accRating ?? 0) - 50) * 0.45),
    );
    expect(swordWithAim.atk).toBeGreaterThan(swordWithoutAim.atk);
    expect(swordWithAim.atk - swordWithoutAim.atk).toBe(
      Math.floor(Math.max(0, (swordWithAim.accRating ?? 0) - 50) * 0.45),
    );
    const belowThreshold = derivePlayerCombatV2Pure({
      level: 1,
      v2Equipped: { weapon: "v2_starter_bow" },
      passiveAccuracyToAtkCoef: 0.45,
    }).player;
    const belowThresholdWithoutAim = derivePlayerCombatV2Pure({
      level: 1,
      v2Equipped: { weapon: "v2_starter_bow" },
    }).player;
    expect(belowThreshold.accRating).toBeLessThanOrEqual(50);
    expect(belowThreshold.atk).toBe(belowThresholdWithoutAim.atk);
  });

  it("근원공명의 정신 전환은 500 초과분만 적중도 증가 패시브 뒤에 더한다 (건의 #1017)", () => {
    const derive = (spi: number, coef?: number) =>
      derivePlayerCombatV2Pure({
        level: 100,
        allocatedStats: { spi },
        v2Equipped: {},
        passiveAccuracyPct: 30,
        passiveAccuracyPerExcessSpiCoef: coef,
      });
    const gain = (spi: number) =>
      (derive(spi, 1).player.accRating ?? 0) - (derive(spi).player.accRating ?? 0);

    // 배분 외 기본 정신이 있으므로 최종 정신으로 기대값을 잡는다.
    const spiOf = (spi: number) => derive(spi).totalStats.spi;
    expect(spiOf(300)).toBeLessThan(500);
    expect(gain(300)).toBe(0);
    expect(gain(1_200)).toBeCloseTo(spiOf(1_200) - 500, 6);
    // 적중도 말고 다른 전투 수치는 그대로다.
    const strip = (combat: ReturnType<typeof derive>) => ({
      ...combat.player, accRating: 0, accuracyPct: 0,
    });
    expect(strip(derive(1_200, 1))).toEqual(strip(derive(1_200)));
  });

  it("속도 비례 공격력 전환은 1,024 아래부터 작동하고 고속에서 점감한다", () => {
    const derive = (allocatedDex: number, maxPct = 0) =>
      derivePlayerCombatV2Pure({
        level: 100,
        allocatedStats: { str: 1_000, dex: allocatedDex },
        v2Equipped: {},
        passiveSpdToAtkMaxPct: maxPct,
      }).player;

    const cases = [
      { allocatedDex: 300, spd: 299.25, expectedAtk: 797 },
      { allocatedDex: 511, spd: 499.7, expectedAtk: 824 },
      { allocatedDex: 1_062, spd: 1_023.15, expectedAtk: 861 },
      { allocatedDex: 2_000, spd: 1_914.25, expectedAtk: 887 },
    ];
    for (const testCase of cases) {
      const base = derive(testCase.allocatedDex);
      const converted = derive(testCase.allocatedDex, 30);
      expect(base.spd).toBe(testCase.spd);
      expect(base.atk).toBe(717);
      expect(converted.atk).toBe(testCase.expectedAtk);
    }
  });

  it("6T 4세트와 다른 2세트를 동시에 조합할 수 있다", () => {
    const signatures = collectEquipSignatures({
      weapon: "v2_storm_wreckage_greatsword",
      armor: "v2_storm_wreckage_armor",
      gloves: "v2_storm_wreckage_gloves",
      boots: "v2_storm_wreckage_boots",
      ring: "v2_storm_sanctuary_ring",
      necklace: "v2_storm_sanctuary_necklace",
    });
    expect(signatures.map((signature) => signature.label)).toEqual([
      "성채 전개",
      "중력 고정",
      "치유 공명",
    ]);
  });

  it("개체 굴림(statRolls) 있으면 카탈로그 대신 굴림값 — 위력·옵션", () => {
    // 철검(무기)에 굴림 {power:10, weight:5} → atk=10, weight 는 무시.
    const sword = aggregateV2Equipment(
      { weapon: "v2_iron_sword" },
      { v2_iron_sword: { power: 10, weight: 5 } },
    );
    expect(sword.atk).toBe(10);
    expect(sword.magicAtk).toBe(0);
    expect(sword.weight).toBe(0);
    expect(sword.spd).toBe(-4);

    // 별노래궁(무기)에 굴림 {power:18, weight:3, crit:3} → weight 는 무시.
    const bow = aggregateV2Equipment(
      { weapon: "v2_starsong_bow" },
      { v2_starsong_bow: { power: 18, weight: 3, options: { crit: 3 } } },
    );
    expect(bow.atk).toBe(18);
    expect(bow.weight).toBe(0);
    expect(bow.crit).toBe(3);
  });

  it("statRolls 에 그 장비 굴림 없으면 카탈로그 그대로(비파괴)", () => {
    const a = aggregateV2Equipment(
      { weapon: "v2_iron_sword" },
      { v2_greatsword: { power: 99, weight: 0 } },
    );
    expect(a.atk).toBe(V2_EQUIPMENT.v2_iron_sword.power);
    expect(a.weight).toBe(0);
  });

  it("슬롯별 분기 (T1) — 무기·갑옷·반지", () => {
    // 철검: 무기 위력 → atk, 속도-4
    // 쇠사슬 갑옷: 위력 4(×2) (갑옷 → def)
    // 은가락지: 위력 4 weight 0 (반지 → magicDef)
    const a = aggregateV2Equipment({
      weapon: "v2_iron_sword",
      armor: "v2_chain_mail",
      ring: "v2_silver_ring",
    });
    expect(a.atk).toBe(V2_EQUIPMENT.v2_iron_sword.power);
    expect(a.magicAtk).toBe(0);
    expect(a.def).toBe(4); // 갑옷만(반지는 마방)
    expect(a.magicDef).toBe(4); // 반지 위력
    expect(a.weight).toBe(0);
    expect(a.spd).toBe(-4);
  });

  it("경갑 장갑·신발 위력 → 회피도 (+ 옵션 crit·eva·spd)", () => {
    const a = aggregateV2Equipment({
      gloves: "v2_windweave_gloves",
      boots: "v2_windweave_boots",
    });
    expect(a.def).toBe(0);
    expect(a.magicDef).toBe(0);
    expect(a.crit).toBe(12);
    expect(a.eva).toBe(4 + 4 + 12);
    expect(a.spd).toBe(14);
  });

  it("옵션 (crit/eva/mp/hp) 합산 + 위력 분기 — T5 풀", () => {
    // 별노래궁: 무기 위력, crit 2, 속도-4
    // 바람 망토: 위력 6, eva 3 hp 80 (갑옷 축: 방어+HP)
    // 마나의 정수 T3: 위력 7 weight 0 mp 48 + eva 3 (목걸이 → 마방, 워드 갈래)
    const a = aggregateV2Equipment({
      weapon: "v2_starsong_bow",
      armor: "v2_windweave_cloak",
      necklace: "v2_mana_essence",
    });
    expect(a.atk).toBe(V2_EQUIPMENT.v2_starsong_bow.power);
    expect(a.magicAtk).toBe(0);
    expect(a.def).toBe(0);
    expect(a.magicDef).toBe(7 + 14); // 목걸이 위력 7 + 바람망토 magicDef 옵션 14(SPI gear PR-2)
    expect(a.healPowerPct).toBe(8); // 마나의 정수 healPowerPct 옵션(SPI gear PR-2)
    expect(a.weight).toBe(0);
    expect(a.spd).toBe(-4);
    expect(a.crit).toBe(2);
    expect(a.eva).toBe(12); // 망토 위력 6 + 옵션 3 + 목걸이 옵션 3
    expect(a.hp).toBe(80);
    expect(a.mp).toBe(48);
  });

  it("중갑 페널티 — 미스릴 갑옷 T5 = def 18(×2), 속도 -8", () => {
    const a = aggregateV2Equipment({ armor: "v2_mithril_plate" });
    expect(a.def).toBe(18);
    expect(a.weight).toBe(0);
    expect(a.spd).toBe(-8);
    expect(a.magicDef).toBe(0); // 방어구는 마방 안 줌
  });

  it("반지·목걸이 위력은 마방만(물방 X), 무게 0", () => {
    // 운명의 반지 T3: 위력 7 weight 0 critMult 26(+0.26×) + spd 7 → 마방 + 치명피해(반지 축) + 속공 갈래.
    const a = aggregateV2Equipment({ ring: "v2_fate_ring" });
    expect(a.def).toBe(0); // 반지는 물방 안 줌
    expect(a.magicDef).toBe(7);
    expect(a.weight).toBe(0);
    expect(a.critMult).toBe(26);
    expect(a.spd).toBe(7);
    expect(a.crit).toBe(0);
  });

  it("luck 컨셉 반지는 critMult 1차 축 보유 (2차 축은 갈래별 다양)", () => {
    // 2026-06-08 다양화: 반지=치명피해 1차 축 유지 + 2차 축(crit/spd 등)으로 아키타입 갈래.
    //   단일 축 강제(critMult 만)는 폐지 — 슬롯 시그니처는 1차 축으로만 보존.
    for (const id of [
      "v2_silver_ring",
      "v2_lucky_charm",
      "v2_fate_ring",
    ] as const) {
      const item = V2_EQUIPMENT[id as V2EquipmentId];
      expect(item.power, `${id}.power`).toBeGreaterThanOrEqual(1);
      expect(
        item.options?.critMult ?? 0,
        `${id} 는 반지 1차 축(critMult) 보유`,
      ).toBeGreaterThan(0);
    }
  });

});

describe("derivePlayerCombatV2Pure 스탯 저점/한계치", () => {
  it("저점이 기본 한계치보다 높아도 스탯과 한계치를 끌어올리지 않는다", () => {
    const d = derivePlayerCombatV2Pure({
      level: 1,
      allocatedStats: { str: 45 },
      statFloors: { str: 72 },
      statCaps: {},
      v2Equipped: {},
    });

    expect(d.baseAllocatedStats.str).toBe(60);
  });
});

describe("derivePlayerCombatV2Pure maxMp (V2_BASE_MP 가산)", () => {
  it("기본 int 15 신캐 (빈 장비) → maxMp = V2_BASE_MP + 15×2", () => {
    const d = derivePlayerCombatV2Pure({
      level: 1,
      v2Equipped: {},
    });
    expect(d.totalStats.int).toBe(15); // 기본 int 15
    expect(d.player.maxMp).toBe(V2_BASE_MP + 15 * 2); // 50 + 30 = 80
  });

  it("INT 투자 시 추가 (V2_BASE_MP + int × 2)", () => {
    // 기본 15 + 할당 25 = 40 → maxMp = 50 + 40 × 2 = 130.
    const d = derivePlayerCombatV2Pure({
      level: 1,
      allocatedStats: { str: 0, dex: 0, vit: 0, luk: 0, int: 25 },
      v2Equipped: {},
    });
    expect(d.totalStats.int).toBe(40);
    expect(d.player.maxMp).toBe(V2_BASE_MP + 40 * 2);
  });

  it("mana 목걸이 mp 옵션 가산 (스탯 token 없음 — PR-4a)", () => {
    // 마나의 정수 T3: power 2, mp 옵션 48(+eva 3). 장비는 int token 안 줌.
    // maxMp = V2_BASE_MP(50) + mp 48 + INT(기본15)×2 = 128.
    const d = derivePlayerCombatV2Pure({
      level: 1,
      v2Equipped: { necklace: "v2_mana_essence" },
    });
    expect(d.totalStats.int).toBe(15); // 기본 int (장비 token 없음)
    expect(d.player.maxMp).toBe(V2_BASE_MP + 48 + 15 * 2);
  });

  it("레벨 성장 — Lv100 → maxMp += (level−1)×V2_MP_PER_LEVEL", () => {
    // Lv100 빈 장비(int 15) → 50 + 99×V2_MP_PER_LEVEL + 15×2.
    const d = derivePlayerCombatV2Pure({ level: 100, v2Equipped: {} });
    expect(d.player.maxMp).toBe(V2_BASE_MP + 99 * V2_MP_PER_LEVEL + 15 * 2);
  });
});

describe("derivePlayerCombatV2Pure 생애 자원 굴림", () => {
  const lifeResourceGrowth = {
    version: 1 as const,
    rolledLevel: 100,
    baseHp: 140,
    baseMp: 80,
    gainedHp: 900,
    gainedMp: 400,
  };

  const storedLevel100 = {
    rolledLevel: 100,
    baseHp: 150,
    baseMp: 100,
    gainedHp: 1_000,
    gainedMp: 1_188,
  };

  it("버전 2만 훈련한 지능·정신을 MP에 더하고 버전 1과 HP는 보존한다", () => {
    const common = {
      level: 100,
      statFloors: { int: 60, spi: 60 },
      statCaps: {},
      v2Equipped: {},
    } as const;
    const version1 = derivePlayerCombatV2Pure({
      ...common,
      lifeResourceGrowth: { version: 1, ...storedLevel100 },
    });
    const version2 = derivePlayerCombatV2Pure({
      ...common,
      lifeResourceGrowth: { version: 2, ...storedLevel100 },
    });

    expect(version1.player.maxMp).toBe(1_288);
    expect(version2.player.maxMp).toBe(1_378);
    expect(version2.maxHp).toBe(version1.maxHp);
  });

  it("직업·플랫·퍼센트로 불어난 지능·정신은 버전 2 MP를 바꾸지 않는다", () => {
    const common = {
      level: 100,
      lifeResourceGrowth: { version: 2 as const, ...storedLevel100 },
      statFloors: { int: 60, spi: 60 },
      statCaps: {},
      v2Equipped: {},
    };
    const trainedOnly = derivePlayerCombatV2Pure(common);
    const amplified = derivePlayerCombatV2Pure({
      ...common,
      playerClass: "mage",
      classTier: 4,
      jobBonus: { int: 100, spi: 100 },
      statPct: { int: 100, spi: 100 },
    });

    expect(trainedOnly.player.maxMp).toBe(1_378);
    expect(amplified.totalStats.int).toBeGreaterThan(trainedOnly.totalStats.int);
    expect(amplified.totalStats.spi).toBeGreaterThan(trainedOnly.totalStats.spi);
    expect(amplified.player.maxMp).toBe(trainedOnly.player.maxMp);
  });

  it("버전 2도 장비 MP를 더한 뒤 maxMpPct를 적용한다", () => {
    const derived = derivePlayerCombatV2Pure({
      level: 100,
      lifeResourceGrowth: { version: 2, ...storedLevel100 },
      statFloors: { int: 60, spi: 60 },
      statCaps: {},
      v2Equipped: { necklace: "v2_mana_essence" },
      maxMpPct: 10,
    });

    expect(derived.player.maxMp).toBe(Math.floor((1_378 + 48) * 1.1));
  });

  it("기록된 MP는 레벨과 최종 INT·INT% 변화에 재계산되지 않는다", () => {
    const base = derivePlayerCombatV2Pure({
      level: 100,
      lifeResourceGrowth,
      v2Equipped: {},
    });
    const amplifiedInt = derivePlayerCombatV2Pure({
      level: 100,
      lifeResourceGrowth,
      allocatedStats: { int: 100 },
      statPct: { int: 100 },
      v2Equipped: {},
    });

    expect(base.player.maxMp).toBe(480);
    expect(amplifiedInt.player.maxMp).toBe(base.player.maxMp);
  });

  it("장비 MP와 maxMpPct는 신형 생애 MP에도 기존 순서로 적용한다", () => {
    const equipped = derivePlayerCombatV2Pure({
      level: 100,
      lifeResourceGrowth,
      v2Equipped: { necklace: "v2_mana_essence" },
      maxMpPct: 10,
    });

    expect(equipped.player.maxMp).toBe(Math.floor((480 + 48) * 1.1));
  });

  it("신형 HP는 확정 생애 HP 위에 최종 STR·VIT 효과를 계속 더한다", () => {
    const base = derivePlayerCombatV2Pure({
      level: 100,
      lifeResourceGrowth,
      v2Equipped: {},
    });
    const statPct = derivePlayerCombatV2Pure({
      level: 100,
      lifeResourceGrowth,
      statPct: { str: 100, vit: 100 },
      v2Equipped: {},
    });

    expect(base.maxHp).toBe(1_100);
    expect(statPct.maxHp).toBeGreaterThan(base.maxHp);
  });

  it("신형 HP에도 maxHpPct를 적용하고 장비 고정 HP는 증폭하지 않는다", () => {
    const plain = derivePlayerCombatV2Pure({
      level: 100,
      lifeResourceGrowth,
      v2Equipped: {},
      maxHpPct: 20,
    });
    const geared = derivePlayerCombatV2Pure({
      level: 100,
      lifeResourceGrowth,
      v2Equipped: { armor: "v2_windweave_cloak" },
      maxHpPct: 20,
    });

    expect(plain.maxHp).toBe(Math.floor(1_100 * 1.2));
    expect(geared.maxHp - plain.maxHp).toBe(80);
  });

  it("현재 HP·MP는 신형 최대치로 클램프한다", () => {
    const derived = derivePlayerCombatV2Pure({
      level: 100,
      lifeResourceGrowth,
      hp: 999_999,
      mp: 999_999,
      v2Equipped: {},
    });

    expect(derived.player.hp).toBe(derived.maxHp);
    expect(derived.player.mp).toBe(derived.player.maxMp);
  });

  it("저장 래퍼가 proficiency의 생애 기록을 순수 파생식에 전달한다", () => {
    const derived = derivePlayerCombatV2FromSaves({
      character: { level: 100 },
      equipmentSave: {},
      proficiencyRaw: { lifeResourceGrowth },
      skillsRaw: {},
    });

    expect(derived?.player.maxMp).toBe(480);
    expect(derived?.maxHp).toBe(1_100);
  });

  it("음식의 고정 HP·MP는 신형 생애 자원 위에도 그대로 가산한다", () => {
    const derived = derivePlayerCombatV2FromSaves({
      character: {
        level: 100,
        activeFoodBuff: {
          recipeId: "flame_corn_stew",
          recipeName: "불꽃 옥수수 스튜",
          effect: { combatFlat: { maxHp: 300, maxMp: 70 } },
          quality: "normal",
          expiresAt: Date.now() + 60_000,
        },
      },
      equipmentSave: {},
      proficiencyRaw: { lifeResourceGrowth },
      skillsRaw: {},
    });

    expect(derived?.maxHp).toBe(1_400);
    expect(derived?.player.maxMp).toBe(550);
  });

  it("음식의 지능·정신 플랫과 퍼센트는 버전 2 훈련 MP에 포함하지 않는다", () => {
    const saves = {
      character: {
        level: 100,
        activeFoodBuff: {
          recipeId: "flame_corn_stew",
          recipeName: "불꽃 옥수수 스튜",
          effect: {
            primaryFlat: { int: 100, spi: 100 },
            primaryPct: { int: 100, spi: 100 },
          },
          quality: "normal",
          expiresAt: Date.now() + 60_000,
        },
      },
      equipmentSave: {},
      proficiencyRaw: {
        growthScaleVersion: 1,
        grown: { int: 45, spi: 45 },
        lifeResourceGrowth: { version: 2, ...storedLevel100 },
      },
      skillsRaw: {},
    } as const;
    const withFood = derivePlayerCombatV2FromSaves(saves);
    const withoutFood = derivePlayerCombatV2FromSaves({
      ...saves,
      includeCookingBuff: false,
    });

    expect(withoutFood?.player.maxMp).toBe(1_378);
    expect(withFood?.totalStats.int).toBeGreaterThan(
      withoutFood?.totalStats.int ?? 0,
    );
    expect(withFood?.totalStats.spi).toBeGreaterThan(
      withoutFood?.totalStats.spi ?? 0,
    );
    expect(withFood?.player.maxMp).toBe(withoutFood?.player.maxMp);
  });
});

describe("derivePlayerCombatV2Pure 마나 실드", () => {
  it("INT만 투자해서는 생기지 않고 마나 실드 패시브 장착 시 내구도·흡수율을 만든다", () => {
    const base = derivePlayerCombatV2Pure({ level: 1, v2Equipped: {} }).player;
    const invested = derivePlayerCombatV2Pure({
      level: 1,
      allocatedStats: { str: 0, dex: 0, vit: 0, luk: 0, int: 300 },
      v2Equipped: {},
    }).player;
    const shielded = derivePlayerCombatV2Pure({
      level: 1,
      allocatedStats: { str: 0, dex: 0, vit: 0, luk: 0, int: 300 },
      v2Equipped: {},
      passiveMagicBarrier: true,
    }).player;

    expect(base.magicBarrierMax).toBeUndefined();
    expect(invested.magicBarrierMax).toBeUndefined();
    expect(shielded.magicBarrierMax).toBe(1_008);
    expect(shielded.magicBarrierAbsorbPct).toBeCloseTo(24.5455, 3);
    expect(shielded.magicBarrierPvpAbsorbPct).toBeCloseTo(16.3636, 3);
    expect(shielded.magicBarrierEfficiencyPct).toBeCloseTo(12.0574, 3);
    expect(shielded.magicBarrierPvpEfficiencyPct).toBeCloseTo(8.0383, 3);
    expect(shielded.mp).toBe(shielded.maxMp);
  });
});

describe("derivePlayerCombatV2Pure magicAtk (PR-magic — INT 환산 마법 공격력)", () => {
  it("기본 INT와 SPI가 함께 마법 공격력 베이스라인을 만든다", () => {
    const d = derivePlayerCombatV2Pure({
      level: 50,
      allocatedStats: { str: 245, dex: 0, vit: 0, luk: 0, int: 0 },
      v2Equipped: {},
    });
    expect(d.totalStats.int).toBe(15); // 기본 int 15 (할당 0)
    expect(d.player.magicAtk).toBe(
      Math.floor(15 * MAGIC_ATK_PER_INT + 15 * 0.1) +
        V2_BASE_COMBAT_BONUS,
    );
  });

  it("INT 투자 → magicAtk = floor(int × MAGIC_ATK_PER_INT) (STR 대칭)", () => {
    // 기본 15 + 할당 100 = 115.
    const d = derivePlayerCombatV2Pure({
      level: 50,
      allocatedStats: { str: 0, dex: 0, vit: 0, luk: 0, int: 100 },
      v2Equipped: {},
    });
    expect(d.totalStats.int).toBe(115);
    expect(d.player.magicAtk).toBe(
      Math.floor(115 * MAGIC_ATK_PER_INT + 15 * 0.1) +
        V2_BASE_COMBAT_BONUS,
    );
  });

  it("지팡이 위력 → magicAtk 만 증가, 물리 atk 보정 없음 (int token 없음)", () => {
    // 별빛 지팡이: 무기 위력 → magicAtk. 일반 공격은 여전히 물리 atk 를 사용한다.
    const staffPow = V2_EQUIPMENT.v2_starlit_staff.power;
    const d = derivePlayerCombatV2Pure({
      level: 50,
      v2Equipped: { weapon: "v2_starlit_staff" },
    });
    expect(d.totalStats.int).toBe(15); // 기본 int (장비 token 없음)
    expect(d.player.magicAtk).toBe(
      Math.floor(15 * MAGIC_ATK_PER_INT + 15 * 0.1) +
        staffPow +
        V2_BASE_COMBAT_BONUS,
    );
    expect(d.player.atk).toBe(
      Math.floor(15 * ATK_PER_STR + 15 * VIT_ATK_COEF) + V2_BASE_COMBAT_BONUS,
    );
  });

  it("같은 100포인트 투자에서 활력은 공격력 10과 방어력 35를 더한다", () => {
    const base = derivePlayerCombatV2Pure({
      level: 50,
      v2Equipped: {},
    }).player;
    const invested = derivePlayerCombatV2Pure({
      level: 50,
      allocatedStats: { vit: 100 },
      v2Equipped: {},
    }).player;

    expect(invested.atk - base.atk).toBe(10);
    expect(invested.def - base.def).toBe(35);
    expect(invested.maxHp - base.maxHp).toBe(300);
  });

  it("기본 int 물리빌드도 지팡이 위력만큼 magicAtk — 마법스킬 없으면 무용", () => {
    // 참나무 지팡이 위력만큼 magicAtk 합산(물리 빌드는 마법스킬 없어 실제론 무용이나 derive 합산은 정상).
    const staffPow = V2_EQUIPMENT.v2_oak_staff.power;
    const d = derivePlayerCombatV2Pure({
      level: 50,
      allocatedStats: { str: 0, dex: 0, vit: 0, luk: 0, int: 0 },
      v2Equipped: { weapon: "v2_oak_staff" },
    });
    expect(d.player.magicAtk).toBe(
      Math.floor(15 * MAGIC_ATK_PER_INT + 15 * 0.1) +
        staffPow +
        V2_BASE_COMBAT_BONUS,
    );
  });

  it("SPI 전체와 INT를 초과한 SPI가 마공으로 전환되고, 유리할 때 평타도 마법으로 전환된다", () => {
    const d = derivePlayerCombatV2Pure({
      level: 50,
      allocatedStats: { str: 0, dex: 0, vit: 0, luk: 0, int: 0, spi: 200 },
      v2Equipped: {},
    });
    const excessSpi = Math.max(0, d.totalStats.spi - d.totalStats.int);
    expect(d.player.magicAtk).toBe(
      Math.floor(
        d.totalStats.int * MAGIC_ATK_PER_INT +
          d.totalStats.spi * 0.1 +
          excessSpi * 0.6,
      ) + V2_BASE_COMBAT_BONUS,
    );
    expect(d.player.magicAtk).toBeGreaterThan(d.player.atk);
    expect(d.player.passiveMagicBasicAttack).toBe(true);
  });

  it("SPI가 INT 이하이어도 정신 1당 마법 공격력 0.1을 제공한다", () => {
    const d = derivePlayerCombatV2Pure({
      level: 50,
      allocatedStats: { int: 200, spi: 100 },
      v2Equipped: {},
    });
    expect(d.player.magicAtk).toBe(
      Math.floor(
        d.totalStats.int * MAGIC_ATK_PER_INT + d.totalStats.spi * 0.1,
      ) + V2_BASE_COMBAT_BONUS,
    );
  });

  it("정신이 지능 이하여도 마법 공격력이 물리 공격력보다 높으면 평타가 마법으로 전환된다", () => {
    const d = derivePlayerCombatV2Pure({
      level: 50,
      allocatedStats: { int: 200 },
      v2Equipped: {},
    });
    expect(d.totalStats.spi).toBeLessThanOrEqual(d.totalStats.int);
    expect(d.player.magicAtk).toBeGreaterThan(d.player.atk);
    expect(d.player.passiveMagicBasicAttack).toBe(true);
  });

  it("마법 공격력이 물리 공격력 이하이면 지팡이를 들어도 평타는 물리로 남는다", () => {
    const d = derivePlayerCombatV2Pure({
      level: 50,
      allocatedStats: { str: 200 },
      v2Equipped: { weapon: "v2_oak_staff" },
    });
    expect(d.player.magicAtk).toBeLessThanOrEqual(d.player.atk);
    expect(d.player.passiveMagicBasicAttack).toBeUndefined();
  });

  it("SPI가 INT를 넘은 뒤에는 정신 100당 마법 공격력 70을 유지한다", () => {
    const boundary = derivePlayerCombatV2Pure({
      level: 50,
      allocatedStats: { int: 100, spi: 100 },
      v2Equipped: {},
    }).player;
    const excess = derivePlayerCombatV2Pure({
      level: 50,
      allocatedStats: { int: 100, spi: 200 },
      v2Equipped: {},
    }).player;

    expect(excess.magicAtk! - boundary.magicAtk!).toBe(70);
  });

  it("물리·마법 스킬 최소 피해는 담당 스탯만 반영한다", () => {
    const base = derivePlayerCombatV2Pure({
      level: 50,
      v2Equipped: {},
    }).player;
    const strBuild = derivePlayerCombatV2Pure({
      level: 50,
      allocatedStats: { str: 100 },
      v2Equipped: {},
    }).player;
    const vitBuild = derivePlayerCombatV2Pure({
      level: 50,
      allocatedStats: { vit: 100 },
      v2Equipped: {},
    }).player;
    const intBuild = derivePlayerCombatV2Pure({
      level: 50,
      allocatedStats: { int: 100 },
      v2Equipped: {},
    }).player;
    const spiBuild = derivePlayerCombatV2Pure({
      level: 50,
      allocatedStats: { spi: 100 },
      v2Equipped: {},
    }).player;

    expect(strBuild.minDamage! - base.minDamage!).toBe(15);
    expect(vitBuild.minDamage! - base.minDamage!).toBe(5);
    expect(intBuild.minDamage).toBe(base.minDamage);
    expect(spiBuild.minDamage).toBe(base.minDamage);

    expect(strBuild.magicMinDamage).toBe(base.magicMinDamage);
    expect(vitBuild.magicMinDamage).toBe(base.magicMinDamage);
    expect(intBuild.magicMinDamage! - base.magicMinDamage!).toBe(15);
    expect(spiBuild.magicMinDamage! - base.magicMinDamage!).toBe(8);
  });
});

describe("derivePlayerCombatV2Pure 힘·지능 파생 효율", () => {
  it("힘 100 투자는 공격력 70과 최대 HP 100을 더한다", () => {
    const base = derivePlayerCombatV2Pure({
      level: 50,
      allocatedStats: { str: 0 },
      v2Equipped: {},
    });
    const invested = derivePlayerCombatV2Pure({
      level: 50,
      allocatedStats: { str: 100 },
      v2Equipped: {},
    });

    expect(invested.player.atk - base.player.atk).toBe(70);
    expect(invested.maxHp - base.maxHp).toBe(100);
  });

  it("지능 100 투자는 마법 공격력 70을 더한다", () => {
    const base = derivePlayerCombatV2Pure({
      level: 50,
      allocatedStats: { int: 0 },
      v2Equipped: {},
    });
    const invested = derivePlayerCombatV2Pure({
      level: 50,
      allocatedStats: { int: 100 },
      v2Equipped: {},
    });

    expect(invested.player.magicAtk! - base.player.magicAtk!).toBe(70);
  });

  it("레벨업 결과 HP는 레벨·힘·활력 성장분을 모두 합산한다", () => {
    expect(
      v2LevelGrowthHpMp({
        levelsGained: 2,
        strGained: 4,
        vitGained: 3,
        intGained: 2,
      }),
    ).toEqual({ hp: 33, mp: 10 });
  });
});

describe("속도 기반 추가 공격 점감", () => {
  it("100%까지는 선형이고 이후 증가분은 200% 미만으로 점근한다", () => {
    expect(diminishingExtraAttackChancePct(80)).toBe(80);
    expect(diminishingExtraAttackChancePct(100)).toBe(100);
    expect(diminishingExtraAttackChancePct(300)).toBeCloseTo(163.212, 3);
    expect(diminishingExtraAttackChancePct(1_000)).toBeLessThan(200);
  });
});

describe("받는 피해 감소 중첩 점감", () => {
  it("20%까지는 보존하고 이후 증가분만 40% 반영한다", () => {
    expect(stackedDamageReductionPct(15)).toBe(15);
    expect(stackedDamageReductionPct(20)).toBe(20);
    expect(stackedDamageReductionPct(25)).toBe(22);
    expect(stackedDamageReductionPct(100)).toBe(30);
  });
});

describe("생존 패시브 중첩 점감", () => {
  it("단일 패시브 구간은 보존하고 다중 중첩분만 완만하게 반영한다", () => {
    expect(stackedVitalityIncreasePct(30)).toBe(30);
    expect(stackedVitalityIncreasePct(72)).toBeCloseTo(52.8, 5);
    expect(stackedMaxHpIncreasePct(66)).toBeCloseTo(42.6, 5);
    expect(stackedDefenseIncreasePct(58)).toBeCloseTo(41.2, 5);
  });

  it("최대 HP 비율은 소프트캡 뒤에도 하드캡 없이 계속 증가한다", () => {
    expect(stackedMaxHpIncreasePct(30)).toBe(30);
    expect(stackedMaxHpIncreasePct(124)).toBeCloseTo(62.9, 5);
  });

  it("방어력 비율도 소프트캡 뒤에 계속 증가한다", () => {
    expect(stackedDefenseIncreasePct(30)).toBe(30);
    expect(stackedDefenseIncreasePct(86)).toBeCloseTo(52.4, 5);
    expect(stackedDefenseIncreasePct(136)).toBeCloseTo(72.4, 5);
  });

  it("고중첩 최대 HP 패시브를 해제하면 실제 최대 HP도 감소한다", () => {
    const full = derivePlayerCombatV2Pure({
      level: 100,
      v2Equipped: {},
      maxHpPct: 124,
    });
    const reduced = derivePlayerCombatV2Pure({
      level: 100,
      v2Equipped: {},
      maxHpPct: 90,
    });

    expect(full.maxHp).toBeGreaterThan(reduced.maxHp);
  });

  it("고중첩 방어력 패시브를 더 장착하면 실제 방어력도 증가한다", () => {
    const full = derivePlayerCombatV2Pure({
      level: 100,
      allocatedStats: { vit: 1_000 },
      v2Equipped: {},
      passiveDefPct: 136,
    });
    const reduced = derivePlayerCombatV2Pure({
      level: 100,
      allocatedStats: { vit: 1_000 },
      v2Equipped: {},
      passiveDefPct: 86,
    });

    expect(full.player.def).toBeGreaterThan(reduced.player.def);
  });
});

describe("derivePlayerCombatV2Pure magicDef (마법형 몬스터 대응축)", () => {
  it("정신이 마법 방어 주축, 지능은 보조로 환산된다", () => {
    const d = derivePlayerCombatV2Pure({
      level: 50,
      allocatedStats: { spi: 100, int: 40 },
      v2Equipped: {},
    });
    expect(d.player.magicDef).toBe(
      Math.floor(
        d.totalStats.spi * MAGIC_DEF_PER_SPI +
          d.totalStats.int * MAGIC_DEF_PER_INT,
      ) + V2_BASE_COMBAT_BONUS,
    );
  });

  it("결계술 패시브는 magicDef 를 비율로 올리고 초반 마법 피해 감소 필드를 전달한다", () => {
    const base = derivePlayerCombatV2Pure({ level: 50, v2Equipped: {} }).player;
    const warded = derivePlayerCombatV2Pure({
      level: 50,
      v2Equipped: {},
      passiveMagicDefPct: 15,
      passiveOpeningMagicDamageReductionPct: 10,
      passiveOpeningMagicDamageReductionPhases: 3,
    }).player;

    expect(warded.magicDef).toBe(Math.floor((base.magicDef ?? 0) * 1.15));
    expect(warded.passiveOpeningMagicDamageReductionPct).toBe(10);
    expect(warded.passiveOpeningMagicDamageReductionPhases).toBe(3);
  });
});

describe("derivePlayerCombatV2Pure critMult (점감 곡선 — LUK 크리 데미지)", () => {
  // 점감 곡선: critMult = CEIL − (CEIL − BASE) × exp(−bonus / SCALE).
  //   bonus = luk×0.007 + str×0.002 + 장비 + 맹공. bonus=0 → BASE, bonus↑ → CEIL 점근(하드캡 없음).
  const curve = (bonus: number) =>
    CRIT_MULT_CEIL - (CRIT_MULT_CEIL - CRIT_MULT_BASE) * Math.exp(-bonus / CRIT_MULT_SCALE);

  it("luk 미투자(물리빌드) → 곡선 바닥 ≈ base (+ 베이스 luk 15)", () => {
    const d = derivePlayerCombatV2Pure({
      level: 1,
      allocatedStats: { str: 0, dex: 0, vit: 0, luk: 0, int: 0 },
      v2Equipped: {},
    });
    expect(d.totalStats.luk).toBe(15);
    expect(d.player.critMult).toBeCloseTo(curve(15 * 0.007 + 15 * 0.002));
  });

  it("luk 투자 → 곡선값(투자 비례 크리 데미지, 점감)", () => {
    const d = derivePlayerCombatV2Pure({
      level: 50,
      allocatedStats: { str: 0, dex: 0, vit: 0, luk: 200, int: 0 },
      v2Equipped: {},
    });
    // 베이스 15 + 투자 200 = 215. bonus = 215×0.007 + str 15×0.002.
    expect(d.totalStats.luk).toBe(215);
    expect(d.player.critMult).toBeCloseTo(curve(215 * 0.007 + 15 * 0.002));
  });

  it("극단 luk → CEIL 로 점근하되 절대 도달X(하드캡 없음·죽은 투자 없음)", () => {
    const hi = derivePlayerCombatV2Pure({
      level: 100,
      allocatedStats: { str: 0, dex: 0, vit: 0, luk: 1000, int: 0 },
      v2Equipped: {},
    });
    const mid = derivePlayerCombatV2Pure({
      level: 50,
      allocatedStats: { str: 0, dex: 0, vit: 0, luk: 200, int: 0 },
      v2Equipped: {},
    });
    expect(hi.player.critMult).toBeCloseTo(curve(1015 * 0.007 + 15 * 0.002));
    expect(hi.player.critMult).toBeLessThan(CRIT_MULT_CEIL); // 천장 미도달
    expect(hi.player.critMult ?? 0).toBeGreaterThan(mid.player.critMult ?? 0); // 단조 증가(투자 의미 유지)
  });
});

describe("derivePlayerCombatV2Pure critResistPct (SPI PR-3b — 정신 치명저항)", () => {
  it("정신·장비·해방 치명저항을 50%p에서 자르지 않고 합산한다", () => {
    // spi 200 → 20%p.
    const mid = derivePlayerCombatV2Pure({
      level: 60,
      allocatedStats: { spi: 200 },
      v2Equipped: {},
    }).player;
    expect(mid.critResistPct).toBeCloseTo((200 + 15) * 0.1, 5); // 기본 spi 15 포함

    const liberationEffects = emptyEquippedLiberationEffects();
    liberationEffects.combat.critResistPp = 25;
    const heavy = derivePlayerCombatV2Pure({
      level: 60,
      allocatedStats: { spi: 1000 },
      v2Equipped: { ring: "v2_crafted_oblivion_ring" },
      liberationEffects,
    }).player;
    expect(heavy.critResistPct).toBeCloseTo(101.5 + 45 + 25, 5);
  });
});

describe("derivePlayerCombatV2Pure maxHp (V2_BASE_HP + 레벨 성장 + str + vit)", () => {
  it("Lv1 신캐는 STR 1당 HP 1과 VIT 1당 HP 3을 얻는다", () => {
    const d = derivePlayerCombatV2Pure({
      level: 1,
      v2Equipped: {},
    });
    expect(d.totalStats.vit).toBe(15);
    expect(d.maxHp).toBe(V2_BASE_HP + 15 + 15 * HP_PER_VIT);
  });

  it("레벨 성장 — Lv100 = V2_BASE_HP + 99×10 + vit", () => {
    const d = derivePlayerCombatV2Pure({
      level: 100,
      v2Equipped: {},
    });
    expect(d.maxHp).toBe(
      V2_BASE_HP + 99 * V2_HP_PER_LEVEL + 15 + 15 * HP_PER_VIT,
    );
  });

  it("VIT 투자분에도 HP_PER_VIT를 적용한다", () => {
    const d = derivePlayerCombatV2Pure({
      level: 1,
      allocatedStats: { str: 0, dex: 0, vit: 50, luk: 0, int: 0 },
      v2Equipped: {},
    });
    expect(d.totalStats.vit).toBe(65);
    expect(d.maxHp).toBe(V2_BASE_HP + 15 + 65 * HP_PER_VIT);
  });
});

describe("derivePlayerCombatV2Pure — 상위 직업 % 패시브(statPct/maxHpPct/maxMpPct)", () => {
  it("passes passive MP cost reduction into combat", () => {
    const { player } = derivePlayerCombatV2Pure({
      level: 1,
      passiveMpCostReductionPct: 20,
    });
    expect(player.mpCostReductionPct).toBe(20);
  });

  it("statPct — 플랫 가산 뒤 곱 적용(근력 II 힘 +15%)", () => {
    const base = derivePlayerCombatV2Pure({
      level: 1,
      allocatedStats: { str: 100, dex: 0, vit: 0, luk: 0, int: 0 },
      v2Equipped: {},
    });
    const withPct = derivePlayerCombatV2Pure({
      level: 1,
      allocatedStats: { str: 100, dex: 0, vit: 0, luk: 0, int: 0 },
      v2Equipped: {},
      statPct: { str: 15 },
    });
    expect(withPct.totalStats.str).toBe(Math.floor(base.totalStats.str * 1.15));
  });

  it("플랫 jobBonus + statPct — 가산 후 % (순서)", () => {
    const alloc = { str: 100, dex: 0, vit: 0, luk: 0, int: 0 } as const;
    // 플랫만 적용한 기준(가산 후) → 거기에 % 곱이 붙어야 한다(곱이 가산 뒤 순서).
    const flatOnly = derivePlayerCombatV2Pure({
      level: 1,
      allocatedStats: alloc,
      v2Equipped: {},
      jobBonus: { str: 10 },
    });
    const d = derivePlayerCombatV2Pure({
      level: 1,
      allocatedStats: alloc,
      v2Equipped: {},
      jobBonus: { str: 10 },
      statPct: { str: 15 },
    });
    expect(d.totalStats.str).toBe(Math.floor(flatOnly.totalStats.str * 1.15));
  });

  it("maxHpPct — 최대 HP 비례 증가(체력 +12%)", () => {
    const base = derivePlayerCombatV2Pure({ level: 50, v2Equipped: {} });
    const withPct = derivePlayerCombatV2Pure({
      level: 50,
      v2Equipped: {},
      maxHpPct: 12,
    });
    expect(withPct.maxHp).toBe(Math.floor(base.maxHp * 1.12));
  });

  it("maxHpPct는 장비 고정 HP를 다시 증폭하지 않는다", () => {
    const equipment = { armor: "v2_windweave_cloak" } as const;
    const plain = derivePlayerCombatV2Pure({ level: 50, v2Equipped: {} });
    const geared = derivePlayerCombatV2Pure({ level: 50, v2Equipped: equipment });
    const plainPct = derivePlayerCombatV2Pure({
      level: 50,
      v2Equipped: {},
      maxHpPct: 20,
    });
    const gearedPct = derivePlayerCombatV2Pure({
      level: 50,
      v2Equipped: equipment,
      maxHpPct: 20,
    });
    expect(geared.maxHp - plain.maxHp).toBe(80);
    expect(gearedPct.maxHp - plainPct.maxHp).toBe(80);
  });

  it("maxMpPct — 최대 MP 비례 증가(마나 +12%)", () => {
    const base = derivePlayerCombatV2Pure({ level: 50, v2Equipped: {} });
    const withPct = derivePlayerCombatV2Pure({
      level: 50,
      v2Equipped: {},
      maxMpPct: 12,
    });
    expect(withPct.player.maxMp).toBe(Math.floor((base.player.maxMp ?? 0) * 1.12));
  });

  it("미지정(flag off/sim) → 무변경(byte-identical)", () => {
    const base = derivePlayerCombatV2Pure({ level: 50, v2Equipped: {} });
    const same = derivePlayerCombatV2Pure({
      level: 50,
      v2Equipped: {},
      statPct: undefined,
      maxHpPct: undefined,
      maxMpPct: undefined,
    });
    expect(same.maxHp).toBe(base.maxHp);
    expect(same.player.maxMp).toBe(base.player.maxMp);
    expect(same.totalStats).toEqual(base.totalStats);
  });
});

describe("derivePlayerCombatV2Pure — 장비 해방", () => {
  it("음식%와 해방%를 패시브 계산 후 기초 능력치 기준으로 각각 절삭해 더한다", () => {
    const liberationEffects = emptyEquippedLiberationEffects();
    liberationEffects.baseStatPct.str = 10;

    const derived = derivePlayerCombatV2Pure({
      level: 1,
      allocatedStats: { str: 85 },
      jobBonus: { str: 10 },
      statPct: { str: 100 },
      foodPrimaryPct: { str: 10 },
      liberationEffects,
    });

    expect(derived.baseAllocatedStats.str).toBe(100);
    expect(derived.totalStats.str).toBe(240);
  });

  it("해방 고정 HP·MP를 최대치 비율 계산 전에 더한다", () => {
    const liberationEffects = emptyEquippedLiberationEffects();
    liberationEffects.flat.maxHp = 500;
    liberationEffects.flat.maxMp = 500;
    liberationEffects.pct.maxHp = 10;

    const base = derivePlayerCombatV2Pure({ level: 1 });
    const derived = derivePlayerCombatV2Pure({
      level: 1,
      maxMpPct: 10,
      liberationEffects,
    });

    expect(derived.maxHp).toBe(Math.floor((base.maxHp + 500) * 1.1));
    expect(derived.player.maxMp).toBe(
      Math.floor(((base.player.maxMp ?? 0) + 500) * 1.1),
    );
  });

  it("현재 재전직 주기에 누적된 해방 HP·MP 성장도 최대치 비율 전에 더한다", () => {
    const base = derivePlayerCombatV2Pure({ level: 1 });
    const derived = derivePlayerCombatV2Pure({
      level: 1,
      maxHpPct: 10,
      maxMpPct: 10,
      liberationCycleGrowth: { hp: 300, mp: 60 },
    });

    expect(derived.maxHp).toBe(Math.floor((base.maxHp + 300) * 1.1));
    expect(derived.player.maxMp).toBe(
      Math.floor(((base.player.maxMp ?? 0) + 60) * 1.1),
    );
  });

  it("전투 해방 옵션을 기존 최종 전투 축에 한 번씩 반영한다", () => {
    const liberationEffects = emptyEquippedLiberationEffects();
    liberationEffects.flat.atk = 100;
    liberationEffects.flat.magicAtk = 80;
    liberationEffects.flat.physicalDef = 60;
    liberationEffects.flat.magicDef = 40;
    liberationEffects.flat.accuracy = 30;
    liberationEffects.flat.evasion = 20;
    liberationEffects.flat.speed = 10;
    liberationEffects.pct.atk = 9;
    liberationEffects.pct.magicAtk = 8;
    liberationEffects.pct.physicalDef = 7;
    liberationEffects.pct.magicDef = 6;
    liberationEffects.pct.allDamage = 5;
    liberationEffects.combat.critChancePp = 4;
    liberationEffects.combat.critDamagePp = 20;
    liberationEffects.combat.skillCritDamagePp = 12;
    liberationEffects.combat.critResistPp = 3;
    liberationEffects.combat.statusDamageReductionPct = 5;
    liberationEffects.combat.physicalPenetrationPct = 6;
    liberationEffects.combat.magicPenetrationPct = 7;
    liberationEffects.combat.bossDamagePct = 4;
    liberationEffects.combat.damageTakenReductionPct = 5;
    liberationEffects.combat.shieldMaxHpPct = 8;
    liberationEffects.combat.receivedHealingPct = 10;
    liberationEffects.combat.healingOutputPct = 15;
    liberationEffects.combat.skillMpCostReductionPct = 6;
    liberationEffects.combat.finalEvasionEffectPp = 4;

    const base = derivePlayerCombatV2Pure({ level: 1 }).player;
    const player = derivePlayerCombatV2Pure({ level: 1, liberationEffects }).player;

    expect(player.atk).toBe(Math.floor((base.atk + 100) * 1.09 * 1.05));
    expect(player.magicAtk).toBe(
      Math.floor(((base.magicAtk ?? 0) + 80) * 1.08 * 1.05),
    );
    expect(player.def).toBe(Math.floor((base.def + 60) * 1.07));
    expect(player.magicDef).toBe(Math.floor(((base.magicDef ?? 0) + 40) * 1.06));
    expect(player.accRating).toBe((base.accRating ?? 0) + 30);
    expect(player.evaRating).toBe((base.evaRating ?? 0) + 20);
    expect(player.spd).toBe(base.spd + 10);
    expect(player.critChancePct).toBe((base.critChancePct ?? 0) + 4);
    expect(player.critMult).toBeGreaterThan(base.critMult ?? 0);
    expect(player.skillCritDmgPct).toBe(12);
    expect(player.critResistPct).toBe((base.critResistPct ?? 0) + 3);
    expect(player.statusDamageReductionPct).toBe(5);
    expect(player.enemyPhysicalDefReductionPct).toBe(6);
    expect(player.enemyMagicDefReductionPct).toBe(7);
    expect(player.enchantBreakerBossBonusPct).toBe(4);
    expect(player.passiveDamageTakenReductionPct).toBe(5);
    expect(player.enchantBarrierPctMaxHp).toBe(8);
    expect(player.receivedHealMult).toBe(1.1);
    expect(player.healMult).toBeCloseTo((base.healMult ?? 1) * 1.15, 8);
    expect(player.mpCostReductionPct).toBe(6);
    expect(player.finalEvasionReductionPctAdd).toBe(4);
  });
});

describe("derivePlayerCombatV2Pure weaponElement (무기 속성 폐지 — 항상 neutral)", () => {
  it("무기 속성 폐지 → 어떤 무기든 weaponElement = neutral", () => {
    // 속성 무기가 더는 없음 → 평타 속성은 캐릭터 선택으로(hunt/arena 가 weaponElement!==neutral 분기).
    const d = derivePlayerCombatV2Pure({
      level: 50,
      v2Equipped: { weapon: "v2_starsong_bow" },
    });
    expect(d.weaponElement).toBe("neutral");
  });

  it("무속성 무기/미장착 → neutral", () => {
    // 철검 = element 미지정.
    expect(
      derivePlayerCombatV2Pure({
        level: 50,
        v2Equipped: { weapon: "v2_iron_sword" },
      }).weaponElement,
    ).toBe("neutral");
    // 무기 없음.
    expect(
      derivePlayerCombatV2Pure({ level: 50, v2Equipped: {} }).weaponElement,
    ).toBe("neutral");
  });

});

describe("P4 — 구 직업 패시브 은퇴 + 차수 앵커 보정", () => {
  const STATS = { str: 40, dex: 40, vit: 40, int: 40, spi: 40, luk: 40 };

  it("구 직업 패시브 필드는 (스킬 학습해도) 미설정 — 은퇴", () => {
    const warrior = derivePlayerCombatV2Pure({
      level: 50,
      allocatedStats: STATS,
      playerClass: "warrior",
      learnedSkillIds: ["v2_skill_strike"],
    }).player;
    expect(warrior.passiveTurnHealPctMaxHp).toBeUndefined();
    expect(warrior.passiveDefPenetrationPct).toBeUndefined();
    expect(warrior.passiveCounterChancePct).toBeUndefined();
    expect(warrior.passiveMagicBasicAttack).toBeUndefined();

    const mage = derivePlayerCombatV2Pure({
      level: 50,
      allocatedStats: STATS,
      playerClass: "mage",
      learnedSkillIds: ["v2c_mage_boltcast"],
    }).player;
    const mageWithoutSkill = derivePlayerCombatV2Pure({
      level: 50,
      allocatedStats: STATS,
      playerClass: "mage",
    }).player;
    // 마법 평타는 스킬이 아니라 공격력 비교로만 정해진다.
    expect(mage.passiveMagicBasicAttack).toBe(mageWithoutSkill.passiveMagicBasicAttack);
  });

  it("차수 앵커 보정 — 전사 STR: 1차 +10%, 4차 +35% (차수가 prof.tier 에서 옴)", () => {
    const none = derivePlayerCombatV2Pure({
      level: 50,
      allocatedStats: STATS,
      playerClass: "none",
      classTier: 1,
    }).totalStats.str; // 보정 없음 = floor(=base+40)
    const t1 = derivePlayerCombatV2Pure({
      level: 50,
      allocatedStats: STATS,
      playerClass: "warrior",
      classTier: 1,
    }).totalStats.str;
    const t4 = derivePlayerCombatV2Pure({
      level: 50,
      allocatedStats: STATS,
      playerClass: "warrior",
      classTier: 4,
    }).totalStats.str;
    expect(t1).toBe(Math.floor(none * 1.1));
    expect(t4).toBe(Math.floor(none * 1.35));
    expect(t4).toBeGreaterThan(t1);
  });

  it("classTier 미지정 = 1차 보정", () => {
    const t1 = derivePlayerCombatV2Pure({
      level: 50,
      allocatedStats: STATS,
      playerClass: "warrior",
      classTier: 1,
    }).totalStats.str;
    const dflt = derivePlayerCombatV2Pure({
      level: 50,
      allocatedStats: STATS,
      playerClass: "warrior",
    }).totalStats.str;
    expect(dflt).toBe(t1);
  });
});

describe("세트 보너스 (aggregateV2Equipment — 전 조각 장착 시 후-가산)", () => {
  // 마른땅 갑주(dry_canyon, 중갑 3종) — 3종 다 착용 시 crit+5·HP+30.
  // (들가죽 세트는 2026-06-08 대장간 제작 콘텐츠 제거와 함께 삭제 → 잔존 세트로 메커니즘 검증.)
  // 개별 조각 수치에 비의존: "풀세트 집계 − 조각별 집계 합 = 세트 보너스" 델타로만 검증.
  const FULL = {
    armor: "v2_canyon_set_armor" as const,
    gloves: "v2_canyon_set_gloves" as const,
    boots: "v2_canyon_set_boots" as const,
  };

  it("3종 다 착용 → 세트 보너스 적용 (개별 합 대비 델타 = crit+5·critMult+30·hp+30)", () => {
    const full = aggregateV2Equipment(FULL);
    const a = aggregateV2Equipment({ armor: FULL.armor });
    const g = aggregateV2Equipment({ gloves: FULL.gloves });
    const b = aggregateV2Equipment({ boots: FULL.boots });
    expect(full.crit - (a.crit + g.crit + b.crit)).toBe(5);
    expect(full.critMult - (a.critMult + g.critMult + b.critMult)).toBe(30);
    expect(full.hp - (a.hp + g.hp + b.hp)).toBe(30);
  });

  it("일부(2종)만 착용 → 세트 보너스 없음 (개별 합과 동일)", () => {
    const partial = aggregateV2Equipment({ armor: FULL.armor, gloves: FULL.gloves });
    const a = aggregateV2Equipment({ armor: FULL.armor });
    const g = aggregateV2Equipment({ gloves: FULL.gloves });
    expect(partial.crit).toBe(a.crit + g.crit);
    expect(partial.hp).toBe(a.hp + g.hp);
  });

  it("태그 세트 — 같은 setTags 2/3개 장착 시 단계 보너스 누적 적용", () => {
    const two = aggregateV2Equipment({
      armor: "v2_throne_black_armor",
      gloves: "v2_throne_black_gloves",
    });
    const armor = aggregateV2Equipment({ armor: "v2_throne_black_armor" });
    const gloves = aggregateV2Equipment({ gloves: "v2_throne_black_gloves" });
    expect(two.hp - (armor.hp + gloves.hp)).toBe(100);
    expect(two.magicDef - (armor.magicDef + gloves.magicDef)).toBe(10);
    expect(two.critResist).toBe(0);

    const three = aggregateV2Equipment({
      armor: "v2_throne_black_armor",
      gloves: "v2_throne_black_gloves",
      boots: "v2_throne_black_boots",
    });
    const boots = aggregateV2Equipment({ boots: "v2_throne_black_boots" });
    expect(three.hp - (armor.hp + gloves.hp + boots.hp)).toBe(260);
    expect(three.magicDef - (armor.magicDef + gloves.magicDef + boots.magicDef)).toBe(28);
    expect(three.critResist).toBe(8);
  });
});

describe("derivePlayerCombatV2FromSaves (사냥 라우트 dedup용 — select 래퍼와 동등)", () => {
  // 모든 필드 optional 인 SavedCharacterV2 구조에 맞는 픽스처(변수로 둬 excess-property 회피).
  const character = {
    level: 50,
    hp: 500,
    mp: 100,
    class: "warrior",
    selectedStance: null,
    specChoice: null,
  };

  it("명궁의 안목을 장착해야 무기 공통 전환이 적용되고 기존 조준만으로는 발동하지 않는다", () => {
    const saves = {
      character: { ...character, class: "rogue", specChoice: "marksman" },
      equipmentSave: {
        owned: [{ iid: "bow-1", id: "v2_storm_gale_bow" }],
        equipped: { weapon: "bow-1" },
      },
      proficiencyRaw: { grown: { dex: 300 } },
      skillsRaw: {
        learned: ["v2c_marksman_aim", "v2c_marksman_insight"],
        equipped: ["v2c_marksman_aim", "v2c_marksman_insight"],
      },
    };
    const withInsight = derivePlayerCombatV2FromSaves(saves)!;
    const aimOnly = derivePlayerCombatV2FromSaves({
      ...saves,
      skillsRaw: { ...saves.skillsRaw, equipped: ["v2c_marksman_aim"] },
    })!;
    const expectedBonus = Math.floor(
      Math.max(0, (withInsight.player.accRating ?? 0) - 50) * 0.45,
    );
    expect(expectedBonus).toBeGreaterThan(0);
    expect(withInsight.player.atk - aimOnly.player.atk).toBe(expectedBonus);

    const swordSaves = {
      ...saves,
      equipmentSave: {
        owned: [{ iid: "sword-1", id: "v2_iron_sword" }],
        equipped: { weapon: "sword-1" },
      },
    };
    const swordWithInsight = derivePlayerCombatV2FromSaves(swordSaves)!;
    const swordAimOnly = derivePlayerCombatV2FromSaves({
      ...swordSaves,
      skillsRaw: { ...saves.skillsRaw, equipped: ["v2c_marksman_aim"] },
    })!;
    expect(swordWithInsight.player.atk).toBeGreaterThan(swordAimOnly.player.atk);
    expect(swordWithInsight.player.atk - swordAimOnly.player.atk).toBe(
      Math.floor(
        Math.max(0, (swordWithInsight.player.accRating ?? 0) - 50) * 0.45,
      ),
    );
  });

  it("character 없으면 null (래퍼와 동일)", () => {
    expect(
      derivePlayerCombatV2FromSaves({
        character: undefined,
        equipmentSave: {},
        proficiencyRaw: {},
        skillsRaw: {},
      }),
    ).toBeNull();
  });

  it("광기 배타 패시브의 최고 단계를 전투 상태로 파생하고 제거된 범용 보너스는 되살리지 않는다", () => {
    const ranks = [
      ["v2c_berserker_madness3", 1],
      ["v2c_warlord_slaughter", 2],
      ["v2c_overlord_throne", 3],
      ["v2c_hegemon_dominion", 4],
    ] as const;

    for (const [skillId, rank] of ranks) {
      const derived = derivePlayerCombatV2FromSaves({
        character,
        equipmentSave: { owned: [], equipped: {} },
        proficiencyRaw: {},
        skillsRaw: { learned: [skillId], equipped: [skillId] },
      })!;
      expect(derived.player.berserkerMadnessRank, skillId).toBe(rank);
      expect(derived.player.berserkAtkPctPerLostHpPct, skillId).toBeUndefined();
      expect(derived.player, skillId).not.toHaveProperty(
        "reflectDamageTakenReductionPct",
      );
    }

    const corrupted = ranks.map(([skillId]) => skillId);
    const highest = derivePlayerCombatV2FromSaves({
      character,
      equipmentSave: { owned: [], equipped: {} },
      proficiencyRaw: {},
      skillsRaw: { learned: corrupted, equipped: corrupted },
    })!;
    expect(highest.player.berserkerMadnessRank).toBe(4);
  });

  it("4 save → derive: select 래퍼(derivePlayerCombatV2)와 byte-동일 결과", async () => {
    const saves = {
      character,
      equipmentSave: { owned: [], equipped: {} },
      proficiencyRaw: {},
      skillsRaw: { learned: [], equipped: [] },
    };
    // 래퍼는 4개 row 를 select 후 FromSaves 호출 — mock executor 로 그 row 들을 돌려준다.
    const rows = [
      { key: "character.v2", value: saves.character },
      { key: "equipment.v2", value: saves.equipmentSave },
      { key: "proficiency.v2", value: saves.proficiencyRaw },
      { key: "skills.v2", value: saves.skillsRaw },
    ];
    const mockExecutor = {
      select: () => ({ from: () => ({ where: async () => rows }) }),
    } as never;

    const viaWrapper = await derivePlayerCombatV2("u1", mockExecutor);
    const viaSaves = derivePlayerCombatV2FromSaves(saves);
    expect(viaWrapper).not.toBeNull();
    expect(viaWrapper).toEqual(viaSaves); // 리팩터 동등성 — 래퍼 = select + FromSaves
    expect(viaSaves!.player.atk).toBeGreaterThan(0);
  });

  it("applies v2 food primary and flat combat effects only in PvE", () => {
    const saves = {
      character: {
        ...character,
        activeFoodBuff: {
          recipeId: "flame_corn_stew",
          recipeName: "불꽃 옥수수 스튜",
          effect: {
            primaryFlat: { str: 10 },
            primaryPct: { str: 5 },
            combatFlat: { atk: 100, def: 50, maxHp: 300 },
          },
          quality: "normal",
          expiresAt: Date.now() + 60_000,
        },
      },
      equipmentSave: { owned: [], equipped: {} },
      proficiencyRaw: {},
      skillsRaw: { learned: [], equipped: [] },
    };
    const pve = derivePlayerCombatV2FromSaves(saves)!;
    const pvp = derivePlayerCombatV2FromSaves({ ...saves, includeCookingBuff: false })!;
    // 음식 5%는 기초 STR 15 기준으로 별도 절삭되어 0, 고정 STR +10만 더해진다.
    expect(pve.totalStats.str).toBe(pvp.totalStats.str + 10);
    expect(pve.player.atk).toBeGreaterThanOrEqual(pvp.player.atk + 100);
    expect(pve.player.def).toBe(pvp.player.def + 50);
    expect(pve.maxHp).toBe(
      pvp.maxHp + 300 + (pve.totalStats.str - pvp.totalStats.str),
    );
  });

  it("2차 마법사는 마나 실드를 장착한 경우에만 장벽을 전개한다", () => {
    const saves = {
      character: {
        ...character,
        class: "mage",
        specChoice: "arcane",
      },
      equipmentSave: { owned: [], equipped: {} },
      proficiencyRaw: {},
      skillsRaw: {
        learned: ["v2c_caster_acumen"],
        equipped: ["v2c_caster_acumen"],
      },
    };

    const equipped = derivePlayerCombatV2FromSaves(saves)!;
    const unequipped = derivePlayerCombatV2FromSaves({
      ...saves,
      skillsRaw: { ...saves.skillsRaw, equipped: [] },
    })!;

    expect(equipped.player.magicBarrierMax).toBeGreaterThan(0);
    expect(equipped.player.magicBarrierAbsorbPct).toBeGreaterThan(0);
    expect(unequipped.player.magicBarrierMax).toBeUndefined();
  });

  it("원초 증폭 장착 여부를 save 집계에서 전투 상태까지 전달한다", () => {
    const skillsRaw = {
      learned: ["v2c_primordialmage_amplification"],
      equipped: ["v2c_primordialmage_amplification"],
    };
    const equipped = derivePlayerCombatV2FromSaves({
      character: { ...character, class: "mage", specChoice: "primordialmage" },
      equipmentSave: { owned: [], equipped: {} },
      proficiencyRaw: {},
      skillsRaw,
    })!;
    const unequipped = derivePlayerCombatV2FromSaves({
      character: { ...character, class: "mage", specChoice: "primordialmage" },
      equipmentSave: { owned: [], equipped: {} },
      proficiencyRaw: {},
      skillsRaw: { ...skillsRaw, equipped: [] },
    })!;

    expect(equipped.player).toHaveProperty("equipmentMagicSkillCritDmgPct", 0);
    expect(unequipped.player).not.toHaveProperty(
      "equipmentMagicSkillCritDmgPct",
    );
  });

  it("맹독 네 단계와 만독지배를 장착하면 중독 피해 증폭 122.4%를 전투 캐릭터에 전달한다", () => {
    const poisonSkills = [
      "v2c_venomist_virulence",
      "v2c_venomancer_virulence2",
      "v2c_venomlord_virulence3",
      "v2c_plaguebringer_virulence4",
      "v2c_myriadvenom_body",
    ];
    const derived = derivePlayerCombatV2FromSaves({
      character: { ...character, class: "rogue", specChoice: "myriadvenom" },
      equipmentSave: { owned: [], equipped: {} },
      proficiencyRaw: {},
      skillsRaw: { learned: poisonSkills, equipped: poisonSkills },
    })!;

    expect(derived.player.poisonDamagePct).toBeCloseTo(122.4);
  });

  it("마법사도 장착한 변이 패시브를 그대로 전투 캐릭터에 전달한다", () => {
    const mutationPassives = [
      "v2c_mutant_adaptation",
      "v2c_beastkin_bloodscent",
      "v2c_golem_stoneskin",
    ];
    const derived = derivePlayerCombatV2FromSaves({
      character: { ...character, class: "mage", specChoice: null },
      equipmentSave: { owned: [], equipped: {} },
      proficiencyRaw: {},
      skillsRaw: {
        learned: mutationPassives,
        equipped: mutationPassives,
      },
    })!;

    expect(derived.player.statusDamageReductionPct).toBe(8);
    expect(derived.player.bleedPhysicalSkillDamagePctPerStack).toBe(2);
    expect(derived.player.stoneskinDefPctPerWeight).toBe(6);
  });
});

describe("derivePlayerCombatV2 preloaded (사냥 배치 char/equip 중복 select 제거)", () => {
  const character = {
    level: 50, hp: 500, mp: 100, class: "warrior",
    selectedStance: null, specChoice: null,
  };
  const equipmentSave = { owned: [], equipped: {} };
  const profVal = {};
  const skillsVal = { learned: [], equipped: [] };

  it("preloaded char+equip → prof/skills 만 select 해도 full derive 와 동일", async () => {
    // full: 4-key select.
    const fullRows = [
      { key: "character.v2", value: character },
      { key: "equipment.v2", value: equipmentSave },
      { key: "proficiency.v2", value: profVal },
      { key: "skills.v2", value: skillsVal },
    ];
    const fullExec = {
      select: () => ({ from: () => ({ where: async () => fullRows }) }),
    } as never;
    const baseline = await derivePlayerCombatV2("u", fullExec);

    // preloaded: char/equip 안 넘어옴 → select 는 prof/skills 만 반환(2-key) 시뮬.
    const partialRows = [
      { key: "proficiency.v2", value: profVal },
      { key: "skills.v2", value: skillsVal },
    ];
    const partialExec = {
      select: () => ({ from: () => ({ where: async () => partialRows }) }),
    } as never;
    const viaPreloaded = await derivePlayerCombatV2("u", partialExec, {
      character,
      equipmentSave,
    });

    expect(baseline).not.toBeNull();
    expect(viaPreloaded).toEqual(baseline); // char/equip 재select 없이 동일 결과
  });

  it("preloaded 5개 모두(char+equip+prof+skills+룬) → select 0회 + full derive 와 동일", async () => {
    // baseline — 4-key select.
    const fullRows = [
      { key: "character.v2", value: character },
      { key: "equipment.v2", value: equipmentSave },
      { key: "proficiency.v2", value: profVal },
      { key: "skills.v2", value: skillsVal },
    ];
    const baseline = await derivePlayerCombatV2("u", {
      select: () => ({ from: () => ({ where: async () => fullRows }) }),
    } as never);

    // 4개 모두 preload → keys 빈 배열 → executor.select 호출 0(사냥 라우트 경로). select 가
    // 호출되면 throw 하는 executor 로 "왕복 0" 을 강제 검증.
    let selectCalls = 0;
    const noQueryExec = {
      select: () => {
        selectCalls++;
        throw new Error("preloaded 5개면 select 가 호출되면 안 된다");
      },
    } as never;
    const viaAllPreloaded = await derivePlayerCombatV2("u", noQueryExec, {
      character,
      equipmentSave,
      proficiencyRaw: profVal,
      skillsRaw: skillsVal,
      skillSecretsRaw: {},
    });

    expect(selectCalls).toBe(0); // DB 왕복 0
    expect(viaAllPreloaded).not.toBeNull();
    expect(viaAllPreloaded).toEqual(baseline); // 재select 없이 동일 결과
  });

  it("룬 저장을 preload 하지 않으면 그 키만 읽어 낀 룬을 싣는다", async () => {
    const poison = "v2c_rogue_poison";
    const secretsVal = {
      items: [{ iid: "s1", kindId: "samchim", grade: "low", value: 33, bound: true, locked: false, obtainedAt: "", seen: true }],
      slots: ["s1", null, null],
    };
    let requestedKeys: unknown = null;
    const exec = {
      select: () => ({
        from: () => ({
          where: async (condition: unknown) => {
            requestedKeys = condition;
            return [{ key: "skill-secrets.v1", value: secretsVal }];
          },
        }),
      }),
    } as never;
    const derived = await derivePlayerCombatV2("u", exec, {
      character,
      equipmentSave,
      proficiencyRaw: profVal,
      skillsRaw: { learned: [poison], equipped: [poison] },
    });
    expect(requestedKeys).not.toBeNull();
    expect(derived?.player.skillSecrets).toEqual([{ kindId: "samchim", value: 33, skillId: "v2c_rogue_poison" }]);
  });
});

describe("derivePlayerCombatV2Pure jobBonus (PR-4 직업 보너스 플랫 주입)", () => {
  const base = () => derivePlayerCombatV2Pure({ level: 50, v2Equipped: {} });

  it("미지정/빈 객체 = 무변경(byte-identical, flag off·sim 호환)", () => {
    const b = base();
    const undef = derivePlayerCombatV2Pure({
      level: 50,
      v2Equipped: {},
      jobBonus: undefined,
    });
    const empty = derivePlayerCombatV2Pure({
      level: 50,
      v2Equipped: {},
      jobBonus: {},
    });
    expect(undef.totalStats).toEqual(b.totalStats);
    expect(empty.totalStats).toEqual(b.totalStats);
    expect(empty.player.atk).toBe(b.player.atk);
  });

  it("플랫 보너스가 totalStats 에 가산되고 파생 스탯에 흐른다", () => {
    const b = base();
    const boosted = derivePlayerCombatV2Pure({
      level: 50,
      v2Equipped: {},
      jobBonus: { str: 100, vit: 100 },
    });
    expect(boosted.totalStats.str).toBe(b.totalStats.str + 100);
    expect(boosted.totalStats.vit).toBe(b.totalStats.vit + 100);
    // str → atk, vit → maxHp·def 로 자연 반영.
    expect(boosted.player.atk).toBeGreaterThan(b.player.atk);
    expect(boosted.maxHp).toBeGreaterThan(b.maxHp);
    expect(boosted.player.def).toBeGreaterThan(b.player.def);
  });

  it("카탈로그 jobBonus(내장 보너스) 연동 — 견습 기사(squire) 카탈로그값 그대로 가산", () => {
    const b = base();
    const bonus = V2_JOB_CATALOG.squire.jobBonus;
    const squire = derivePlayerCombatV2Pure({
      level: 50,
      v2Equipped: {},
      jobBonus: bonus,
    });
    // 하드코딩 회피 — 카탈로그 값을 그대로 검증(다이얼 변경에 견고).
    expect(squire.totalStats.str).toBe(b.totalStats.str + (bonus.str ?? 0));
    expect(squire.totalStats.dex).toBe(b.totalStats.dex + (bonus.dex ?? 0));
    expect(bonus.str ?? 0).toBeGreaterThan(0); // 내장 보너스 존재(0으로 비지 않게)
  });
});

describe("derivePlayerCombatV2Pure jobPassiveEffect (직업 킷 — 효과 패시브)", () => {
  it("spdPctAdd 주입 시 spd 증가(견습 도적), 미지정은 무변경", () => {
    const base = derivePlayerCombatV2Pure({
      level: 50,
      allocatedStats: { dex: 100 },
      v2Equipped: {},
    });
    const boosted = derivePlayerCombatV2Pure({
      level: 50,
      allocatedStats: { dex: 100 },
      v2Equipped: {},
      jobPassiveEffect: { spdPctAdd: 15 },
    });
    expect(boosted.player.spd).toBeGreaterThan(base.player.spd);
  });
});

describe("derivePlayerCombatV2Pure atkPerDexCoef (예기 — 패시브 스킬)", () => {
  it("atkPerDexCoef 주입 시 DEX가 공격력 보조", () => {
    const noCoef = derivePlayerCombatV2Pure({
      level: 50,
      allocatedStats: { dex: 200 },
      v2Equipped: {},
      playerClass: "warrior",
      atkPerDexCoef: 0, // 예기 미장착
    });
    const withCoef = derivePlayerCombatV2Pure({
      level: 50,
      allocatedStats: { dex: 200 },
      v2Equipped: {},
      playerClass: "warrior",
      atkPerDexCoef: 0.08, // 예기 장착
    });
    expect(withCoef.player.atk).toBeGreaterThan(noCoef.player.atk);
  });

  it("미지정(undefined)이면 도적 직군 베이스라인 폴백(flag off 호환)", () => {
    const rogue = derivePlayerCombatV2Pure({
      level: 50,
      allocatedStats: { dex: 200 },
      v2Equipped: {},
      playerClass: "rogue", // atkPerDexCoef 미지정 → 도적 베이스라인 dex→atk
    });
    const warrior = derivePlayerCombatV2Pure({
      level: 50,
      allocatedStats: { dex: 200 },
      v2Equipped: {},
      playerClass: "warrior", // 미지정 → 0
    });
    expect(rogue.player.atk).toBeGreaterThan(warrior.player.atk);
  });
});

describe("derivePlayerCombatV2Pure 다양성 패시브(A 메타 — 장착 패시브 → 전투 레버)", () => {
  const base = { level: 50, v2Equipped: {}, playerClass: "warrior" as const };
  it("치명확률/치명피해/회피/흡혈이 derive 레버에 가산된다", () => {
    const plain = derivePlayerCombatV2Pure({ ...base }).player;
    const buffed = derivePlayerCombatV2Pure({
      ...base,
      passiveCritPct: 8,
      passiveCritDmgPct: 30, // +0.30×
      passiveEvasionPct: 10,
      passiveLifestealPct: 4,
    }).player;
    expect((buffed.critChancePct ?? 0) - (plain.critChancePct ?? 0)).toBeCloseTo(
      8,
      5,
    );
    // 맹공(critDmgPct) → critMult 점감 곡선에 가산(wired + 정확 magnitude). flat 아님.
    //   역곡선으로 bonus 복원 — passiveCritDmgPct 30 → bonus 정확히 +0.30(drop/double-count 가드).
    expect(buffed.critMult ?? 0).toBeGreaterThan(plain.critMult ?? 0);
    const invCurve = (m: number) =>
      -CRIT_MULT_SCALE *
      Math.log((CRIT_MULT_CEIL - m) / (CRIT_MULT_CEIL - CRIT_MULT_BASE));
    expect(invCurve(buffed.critMult ?? 0) - invCurve(plain.critMult ?? 0)).toBeCloseTo(
      30 / 100,
      5,
    );
    expect(plain.evaRating).toBe(0);
    const invested = derivePlayerCombatV2Pure({
      ...base,
      allocatedStats: { dex: 20 },
    }).player;
    const investedBuffed = derivePlayerCombatV2Pure({
      ...base,
      allocatedStats: { dex: 20 },
      passiveEvasionPct: 10,
    }).player;
    expect(invested.evaRating).toBeCloseTo(10, 5);
    expect(investedBuffed.evaRating).toBeCloseTo((invested.evaRating ?? 0) * 1.1, 5);
    // 장착 패시브 흡혈은 별빛 흡혈과 분리하여 스킬에도 전달한다.
    expect(plain.enchantLifestealPct ?? 0).toBe(0);
    expect(buffed.passiveLifestealPct).toBe(4);
    expect(buffed.enchantLifestealPct ?? 0).toBe(0);
  });

  it("방어%/명중(다양성 2차)이 derive 레버에 적용된다 (PvE/PvP 공용)", () => {
    const plain = derivePlayerCombatV2Pure({ ...base }).player;
    const buffed = derivePlayerCombatV2Pure({
      ...base,
      passiveDefPct: 20,
      passiveAccuracyPct: 12,
    }).player;
    // 방어% — def/magicDef 곱연산(철벽·결계 공통 방어축).
    expect(buffed.def).toBe(Math.floor(plain.def * 1.2));
    expect(buffed.magicDef).toBe(Math.floor((plain.magicDef ?? 0) * 1.2));
    expect(buffed.accRating).toBeCloseTo((plain.accRating ?? 0) * 1.12, 5);
  });

  it("광전 패시브는 잃은 HP 비례 공격력 레버로 노출된다", () => {
    const plain = derivePlayerCombatV2Pure({ ...base }).player;
    const berserker = derivePlayerCombatV2Pure({
      ...base,
      passiveBerserkAtkPctPerLostHpPct: 0.45,
    }).player;
    expect(plain.berserkAtkPctPerLostHpPct).toBeUndefined();
    expect(berserker.berserkAtkPctPerLostHpPct).toBe(0.45);
  });

  it("마법취약 패시브는 스킬 적중 취약 누적 레버로 노출된다", () => {
    const plain = derivePlayerCombatV2Pure({ ...base }).player;
    const shaman = derivePlayerCombatV2Pure({
      ...base,
      passiveEnemyMagicVulnPctPerStack: 5,
      passiveEnemyMagicVulnApplyChancePct: 70,
    }).player;
    expect(plain.enemyMagicVulnPctPerStack).toBeUndefined();
    expect(plain.enemyMagicVulnApplyChancePct).toBeUndefined();
    expect(shaman.enemyMagicVulnPctPerStack).toBe(5);
    expect(shaman.enemyMagicVulnApplyChancePct).toBe(70);
  });

  it("마법 스킬 피해 패시브는 전투 레버로 노출된다", () => {
    const plain = derivePlayerCombatV2Pure({ ...base }).player;
    const archmage = derivePlayerCombatV2Pure({
      ...base,
      passiveMagicSkillDamagePct: 12,
    }).player;
    expect(plain.magicSkillDamagePct).toBeUndefined();
    expect(archmage.magicSkillDamagePct).toBe(12);
  });

  it("일검필살 패시브는 단일 타격 물리 스킬 피해 레버로 노출된다", () => {
    const plain = derivePlayerCombatV2Pure({ ...base }).player;
    const swordSaint = derivePlayerCombatV2Pure({
      ...base,
      passiveSingleHitPhysicalSkillDamagePct: 30,
    }).player;
    expect(plain.singleHitPhysicalSkillDamagePct).toBeUndefined();
    expect(swordSaint.singleHitPhysicalSkillDamagePct).toBe(30);
  });

  it("성도 조준의 스킬 치명타 피해는 별도 전투 레버로 노출된다", () => {
    const plain = derivePlayerCombatV2Pure({ ...base }).player;
    const heavenlyBow = derivePlayerCombatV2Pure({
      ...base,
      passiveSkillCritDmgPct: 30,
    }).player;
    expect(plain.skillCritDmgPct).toBeUndefined();
    expect(heavenlyBow.skillCritDmgPct).toBe(30);
  });

  it("원초 증폭은 장비 치명타 배율만 마법 스킬 치명타 배율로 변환한다", () => {
    const withoutPassive = derivePlayerCombatV2Pure({
      ...base,
      v2Equipped: { ring: "v2_silver_ring" },
      v2StatRolls: {
        v2_silver_ring: {
          power: 4,
          weight: 0,
          options: { critMult: 100 },
        },
      },
    }).player;
    const amplified = derivePlayerCombatV2Pure({
      ...base,
      v2Equipped: { ring: "v2_silver_ring" },
      v2StatRolls: {
        v2_silver_ring: {
          power: 4,
          weight: 0,
          options: { critMult: 100 },
        },
      },
      passiveEquipmentMagicSkillCritConversion: true,
    }).player;
    const withNonEquipmentCritDamage = derivePlayerCombatV2Pure({
      ...base,
      allocatedStats: { luk: 500 },
      v2Equipped: { ring: "v2_silver_ring" },
      v2StatRolls: {
        v2_silver_ring: {
          power: 4,
          weight: 0,
          options: { critMult: 100 },
        },
      },
      passiveCritDmgPct: 100,
      passiveSkillCritDmgPct: 30,
      passiveEquipmentMagicSkillCritConversion: true,
    }).player;

    expect(withoutPassive).not.toHaveProperty("equipmentMagicSkillCritDmgPct");
    expect(amplified.equipmentMagicSkillCritDmgPct).toBeCloseTo(
      29.5102005,
      6,
    );
    expect(withNonEquipmentCritDamage.equipmentMagicSkillCritDmgPct).toBe(
      amplified.equipmentMagicSkillCritDmgPct,
    );
  });

  it("원초 증폭은 일반 세트와 태그 세트의 활성 치명타 배율도 포함한다", () => {
    const ordinarySet = derivePlayerCombatV2Pure({
      ...base,
      v2Equipped: {
        armor: "v2_canyon_set_armor",
        gloves: "v2_canyon_set_gloves",
        boots: "v2_canyon_set_boots",
      },
      passiveEquipmentMagicSkillCritConversion: true,
    }).player;
    const tagSet = derivePlayerCombatV2Pure({
      ...base,
      v2Equipped: {
        gloves: "v2_crafted_spark_gloves",
        boots: "v2_crafted_fury_boots",
      },
      passiveEquipmentMagicSkillCritConversion: true,
    }).player;

    expect(ordinarySet.equipmentMagicSkillCritDmgPct).toBeCloseTo(
      10.4469018,
      6,
    );
    expect(tagSet.equipmentMagicSkillCritDmgPct).toBeCloseTo(
      27.1778886,
      6,
    );
  });

  it("원초 증폭을 장착했지만 장비 치명타 배율이 없으면 표시용 0을 보존한다", () => {
    const amplified = derivePlayerCombatV2Pure({
      ...base,
      passiveEquipmentMagicSkillCritConversion: true,
    }).player;
    expect(amplified).toHaveProperty("equipmentMagicSkillCritDmgPct", 0);
  });

  it("흑월지배 패시브는 회피 후 스킬 치명타 레버로 노출된다", () => {
    const plain = derivePlayerCombatV2Pure({ ...base }).player;
    const blackmoon = derivePlayerCombatV2Pure({
      ...base,
      passiveSkillCritAfterEvade: true,
    }).player;
    expect(plain.skillCritAfterEvade).toBeUndefined();
    expect(blackmoon.skillCritAfterEvade).toBe(true);
  });

  it("흑월지배의 행운 속도 환산은 최종 LUK에만 비례해 행동 속도를 올린다", () => {
    const plain = derivePlayerCombatV2Pure({
      ...base,
      allocatedStats: { luk: 100 },
    }).player;
    const blackmoon = derivePlayerCombatV2Pure({
      ...base,
      allocatedStats: { luk: 100 },
      passiveSpdPerLukCoef: 0.75,
    }).player;
    expect(blackmoon.spd - plain.spd).toBeCloseTo(115 * 0.75);
  });

  it("흑월지배의 행운 공격 환산은 최종 LUK에 비례해 물리 공격력을 올린다", () => {
    const plain = derivePlayerCombatV2Pure({
      ...base,
      allocatedStats: { luk: 100 },
    }).player;
    const blackmoon = derivePlayerCombatV2Pure({
      ...base,
      allocatedStats: { luk: 100 },
      atkPerLukCoef: 0.95,
    }).player;
    expect(blackmoon.atk - plain.atk).toBeGreaterThanOrEqual(Math.floor(115 * 0.95));
    expect(blackmoon.atk - plain.atk).toBeLessThanOrEqual(Math.ceil(115 * 0.95));
  });

  it("흑월지배의 행운 공격 환산은 마법 공격력에도 같은 양을 올린다", () => {
    const plain = derivePlayerCombatV2Pure({
      ...base,
      allocatedStats: { luk: 100 },
    }).player;
    const blackmoon = derivePlayerCombatV2Pure({
      ...base,
      allocatedStats: { luk: 100 },
      atkPerLukCoef: 0.95,
    }).player;
    const magicGain = (blackmoon.magicAtk ?? 0) - (plain.magicAtk ?? 0);
    expect(magicGain).toBeGreaterThanOrEqual(Math.floor(115 * 0.95));
    expect(magicGain).toBeLessThanOrEqual(Math.ceil(115 * 0.95));
    expect(magicGain).toBe(blackmoon.atk - plain.atk);
  });

  it("미지정/0 이면 무영향 (byte-identical 레버)", () => {
    const a = derivePlayerCombatV2Pure({ ...base }).player;
    const b = derivePlayerCombatV2Pure({
      ...base,
      passiveCritPct: 0,
      passiveCritDmgPct: 0,
      passiveEvasionPct: 0,
      passiveLifestealPct: 0,
      passiveDefPct: 0,
      passiveAccuracyPct: 0,
      passiveBerserkAtkPctPerLostHpPct: 0,
      passiveEnemyMagicVulnPctPerStack: 0,
      passiveEnemyMagicVulnApplyChancePct: 0,
      passiveMagicSkillDamagePct: 0,
      passiveSkillCritAfterEvade: false,
    }).player;
    expect(b.critChancePct ?? 0).toBe(a.critChancePct ?? 0);
    expect(b.critMult ?? 0).toBe(a.critMult ?? 0);
    expect(b.evasionPct ?? 0).toBe(a.evasionPct ?? 0);
    expect(b.enchantLifestealPct ?? 0).toBe(0);
    expect(b.def).toBe(a.def);
    expect(b.magicDef).toBe(a.magicDef);
    expect(b.accuracyPct ?? 0).toBe(a.accuracyPct ?? 0);
    expect(b.berserkAtkPctPerLostHpPct).toBeUndefined();
    expect(b.enemyMagicVulnPctPerStack).toBeUndefined();
    expect(b.enemyMagicVulnApplyChancePct).toBeUndefined();
    expect(b.magicSkillDamagePct).toBeUndefined();
  });
});

describe("derivePlayerCombatV2Pure healMult (SPI 부활 PR-1 — 정신 주력 힐 + 회복강화)", () => {
  const base = { level: 50, v2Equipped: {}, playerClass: "warrior" as const };
  it("정신(spi)이 힐 주축 — +0.006/스탯, vit(+0.004)보다 큰 기여", () => {
    const plain = derivePlayerCombatV2Pure({ ...base }).player; // 기본 spi 15·vit 15
    const spiBuild = derivePlayerCombatV2Pure({
      ...base,
      allocatedStats: { spi: 100 },
    }).player;
    const vitBuild = derivePlayerCombatV2Pure({
      ...base,
      allocatedStats: { vit: 100 },
    }).player;
    // spi +100 → healMult +0.6, vit +100 → +0.4. 정신이 더 큰 힐 스탯.
    expect((spiBuild.healMult ?? 1) - (plain.healMult ?? 1)).toBeCloseTo(0.6, 5);
    expect((vitBuild.healMult ?? 1) - (plain.healMult ?? 1)).toBeCloseTo(0.4, 5);
    expect(spiBuild.healMult ?? 1).toBeGreaterThan(vitBuild.healMult ?? 1);
  });
  it("회복강화 패시브(passiveHealPowerPct) — healMult 곱연산 ×(1+%/100)", () => {
    const plain = derivePlayerCombatV2Pure({ ...base }).player;
    const boosted = derivePlayerCombatV2Pure({
      ...base,
      passiveHealPowerPct: 25,
    }).player;
    expect(boosted.healMult ?? 1).toBeCloseTo((plain.healMult ?? 1) * 1.25, 5);
  });
  it("passiveHealPowerPct 0/미지정 = 무영향(byte-identical)", () => {
    const a = derivePlayerCombatV2Pure({ ...base }).player;
    const b = derivePlayerCombatV2Pure({
      ...base,
      passiveHealPowerPct: 0,
    }).player;
    expect(b.healMult ?? 1).toBe(a.healMult ?? 1);
  });
});

describe("derivePlayerCombatV2Pure thornsFlatFromDef (수호자 가시 방벽)", () => {
  it("passiveThornsDefPct 100 → thornsFlatFromDef = def (방어 계수만큼)", () => {
    const p = derivePlayerCombatV2Pure({
      level: 50,
      v2Equipped: {},
      passiveThornsDefPct: 100,
    }).player;
    expect(p.thornsDefPct).toBe(100);
    expect(p.thornsFlatFromDef).toBe(p.def);
  });

  it("passiveThornsDefPct 50 → def 의 50%(floor)", () => {
    const p = derivePlayerCombatV2Pure({
      level: 50,
      v2Equipped: {},
      passiveThornsDefPct: 50,
    }).player;
    expect(p.thornsFlatFromDef).toBe(Math.floor(p.def * 0.5));
  });

  it("미지정 → thornsFlatFromDef 미설정(inert·byte-identical)", () => {
    const p = derivePlayerCombatV2Pure({ level: 50, v2Equipped: {} }).player;
    expect(p.thornsDefPct).toBeUndefined();
    expect(p.thornsFlatFromDef).toBeUndefined();
  });
});

describe("derivePlayerCombatV2 빙결 강화", () => {
  it("Pure 입력의 빙결 피해·지연·잔류를 PlayerCombat에 전달하고 0은 생략한다", () => {
    const mastered = derivePlayerCombatV2Pure({
      level: 50,
      v2Equipped: {},
      passiveFreezeDamagePct: 85,
      passiveFreezeDelayPct: 50,
      passiveFreezeRetainStacks: 1,
    }).player;
    const plain = derivePlayerCombatV2Pure({ level: 50, v2Equipped: {} }).player;

    expect(mastered).toMatchObject({
      freezeDamagePct: 85,
      freezeDelayPct: 50,
      freezeRetainStacks: 1,
    });
    expect(plain.freezeDamagePct).toBeUndefined();
    expect(plain.freezeDelayPct).toBeUndefined();
    expect(plain.freezeRetainStacks).toBeUndefined();
  });

  it("빙점 지배와 영구동토 장착값을 save 집계에서 전투 상태까지 전달한다", () => {
    const base = {
      character: {
        level: 50,
        hp: 500,
        mp: 100,
        class: "mage",
        selectedStance: null,
        specChoice: "cryomancer",
      },
      equipmentSave: { owned: [], equipped: {} },
      proficiencyRaw: {},
      skillsRaw: {
        learned: [
          "v2c_cryomancer_freezingpoint",
          "v2c_frostsovereign_permafrost",
        ],
        equipped: [
          "v2c_cryomancer_freezingpoint",
          "v2c_frostsovereign_permafrost",
        ],
      },
    };
    const equipped = derivePlayerCombatV2FromSaves(base)!;
    const unequipped = derivePlayerCombatV2FromSaves({
      ...base,
      skillsRaw: { ...base.skillsRaw, equipped: [] },
    })!;

    expect(equipped.player).toMatchObject({
      freezeDamagePct: 85,
      freezeDelayPct: 50,
      freezeRetainStacks: 1,
    });
    expect(unequipped.player.freezeDamagePct).toBeUndefined();
    expect(unequipped.player.freezeDelayPct).toBeUndefined();
    expect(unequipped.player.freezeRetainStacks).toBeUndefined();
  });
});

describe("derivePlayerCombatV2Pure 성채기사 충격 파생 속성", () => {
  it("충격 획득·스택 피해·방어력 직접 공격 계수를 PlayerCombat에 전달한다", () => {
    const p = derivePlayerCombatV2Pure({
      level: 50,
      v2Equipped: {},
      passiveFortressImpactOnHit: true,
      passiveFortressImpactDamagePctPerStack: 20,
      passiveFortressDefSkillStatCoefPct: 15,
    }).player;

    expect(p.fortressImpactOnHit).toBe(true);
    expect(p.fortressImpactDamagePctPerStack).toBe(20);
    expect(p.fortressDefSkillStatCoefPct).toBe(15);
  });

  it("미지정이면 성채기사 전투 속성을 만들지 않는다", () => {
    const p = derivePlayerCombatV2Pure({ level: 50, v2Equipped: {} }).player;
    expect(p.fortressImpactOnHit).toBeUndefined();
    expect(p.fortressImpactDamagePctPerStack).toBeUndefined();
    expect(p.fortressDefSkillStatCoefPct).toBeUndefined();
  });
});

describe("collectEquipSignatures + equipSignatures 배선 (고유 시그니처 Phase 2)", () => {
  it("신규 6T HARD 3부위 세트는 2·3세트 시그니처와 정적 보너스를 단계적으로 집계한다", () => {
    const catastropheTwo = {
      gloves: "v2_boss_catastrophe_gloves",
      boots: "v2_boss_catastrophe_boots",
    } as const;
    expect(collectEquipSignatures(catastropheTwo as never)).toContainEqual({
      trigger: "direct_skill_hit",
      label: "재앙독 주입",
      poisonChancePct: 25,
      poisonStacks: 1,
    });
    expect(
      collectEquipSignatures(catastropheTwo as never).some(
        (signature) => signature.label === "맹독 추격",
      ),
    ).toBe(false);
    const catastropheThree = {
      ...catastropheTwo,
      ring: "v2_boss_catastrophe_ring",
    } as const;
    expect(collectEquipSignatures(catastropheThree as never)).toContainEqual({
      trigger: "direct_skill_hit",
      label: "맹독 추격",
      poisonedTargetDamagePct: 10,
    });
    expect(aggregateV2Equipment(catastropheThree as never).spd).toBe(
      aggregateV2Equipment(catastropheTwo as never).spd +
        (V2_EQUIPMENT.v2_boss_catastrophe_ring.options?.spd ?? 0) +
        8,
    );

    const frozenTwo = {
      armor: "v2_boss_frozen_lake_armor",
      boots: "v2_boss_frozen_lake_boots",
    } as const;
    expect(collectEquipSignatures(frozenTwo as never)).toContainEqual({
      trigger: "battle_start",
      label: "빙호수호",
      battleStartShieldPctMaxHp: 8,
    });
    expect(aggregateV2Equipment(frozenTwo as never).statusDamageReductionPct).toBe(
      (V2_EQUIPMENT.v2_boss_frozen_lake_armor.options?.statusDamageReductionPct ?? 0) +
        (V2_EQUIPMENT.v2_boss_frozen_lake_boots.options?.statusDamageReductionPct ?? 0) +
        10,
    );
    expect(
      collectEquipSignatures({
        ...frozenTwo,
        necklace: "v2_boss_frozen_lake_necklace",
      } as never),
    ).toContainEqual({
      trigger: "tracked_shield_break",
      label: "빙호 해방",
      trackedShieldPctMaxHp: 8,
      cleanseHarmfulStatuses: true,
      damageTakenReductionPct: 15,
      buffActions: 2,
    });
  });

  it("시그니처 없음 → 빈 배열", () => {
    expect(collectEquipSignatures({})).toEqual([]);
    // 일반 장비(시그니처 없는 흔한템)만 → 빈 배열.
    expect(
      collectEquipSignatures({ weapon: "v2_iron_sword" } as never),
    ).toEqual([]);
  });

  it("마퀴 단품(봉인된 반지) 장착 → on_action_evasion 시그니처", () => {
    const sigs = collectEquipSignatures({
      ring: "v2_sanctum_sig_sealed_ring",
    } as never);
    expect(sigs).toHaveLength(1);
    expect(sigs[0].trigger).toBe("on_action_evasion");
    expect(sigs[0].label).toBe("봉인");
    expect(sigs[0].lostHpHealPct).toBe(4);
  });

  it("제작 독샘 단검 장착 → 적중 시 중독 시그니처", () => {
    const sigs = collectEquipSignatures({
      weapon: "v2_crafted_venom_gland_dagger",
    } as never);
    expect(sigs).toContainEqual({
      trigger: "on_hit",
      label: "독샘",
      poisonChancePct: 25,
      poisonStacks: 1,
    });
  });

  it("몬스터 소재 개량 장비 9종 장착 → 각 장비의 고유 시그니처", () => {
    const cases = [
      {
        equipped: { weapon: "v2_crafted_fracture_blade" },
        signature: {
          trigger: "on_hit",
          label: "골절",
          bleedChancePct: 25,
          bleedStacks: 1,
        },
      },
      {
        equipped: { armor: "v2_crafted_pulsestone_guard" },
        signature: {
          trigger: "on_hit_taken",
          label: "맥동석",
          defGainOnHitPct: 30,
        },
      },
      {
        equipped: { gloves: "v2_crafted_thundercoil_gloves" },
        signature: {
          trigger: "on_hit",
          label: "뇌침",
          shockChancePct: 10,
        },
      },
      {
        equipped: { weapon: "v2_crafted_thunder_oracle_grimoire" },
        signature: {
          trigger: "on_skill_cast",
          label: "천뢰예언",
          mpRefundPctOfCost: 22,
        },
      },
      {
        equipped: { necklace: "v2_crafted_trench_hymn_necklace" },
        signature: {
          trigger: "on_heal",
          label: "해구성가",
          healToShieldPct: 24,
        },
      },
      {
        equipped: { weapon: "v2_crafted_veinbreaker_bow" },
        signature: {
          trigger: "on_crit",
          label: "심맥파쇄",
          enemyDefDebuffPct: 16,
          buffActions: 2,
        },
      },
      {
        equipped: { necklace: "v2_crafted_luminous_aegis_necklace" },
        signature: {
          trigger: "on_heal",
          label: "성광수호",
          healToShieldPct: 18,
        },
      },
      {
        equipped: { gloves: "v2_crafted_toxic_mist_gloves" },
        signature: {
          trigger: "on_hit",
          label: "독무응축",
          poisonChancePct: 30,
          poisonStacks: 1,
        },
      },
      {
        equipped: { boots: "v2_crafted_voidstep_boots" },
        signature: {
          trigger: "on_dodge",
          label: "공허추적",
          spdBuffPct: 20,
          buffActions: 2,
        },
      },
    ] as const;

    for (const { equipped, signature } of cases) {
      expect(collectEquipSignatures(equipped as never)).toContainEqual(
        signature,
      );
    }
  });

  it("세트(성물) 전 조각 장착 → low_hp 시그니처, 부분 장착 → 없음", () => {
    const full = collectEquipSignatures({
      armor: "v2_sanctum_sig_priest_armor",
      necklace: "v2_sanctum_sig_priest_necklace",
    } as never);
    expect(full.some((s) => s.trigger === "low_hp" && s.label === "성물")).toBe(
      true,
    );
    // 한 조각만 → 세트 미완성 → 성물 시그니처 없음(그 조각 단품 시그니처도 없음).
    const partial = collectEquipSignatures({
      armor: "v2_sanctum_sig_priest_armor",
    } as never);
    expect(partial).toEqual([]);
  });

  it("연격각인 6세트 → 3회 적중마다 추가 기본 공격 시그니처", () => {
    const sigs = collectEquipSignatures({
      weapon: "v2_crafted_combo_bow",
      armor: "v2_crafted_combo_coat",
      gloves: "v2_crafted_combo_gloves",
      boots: "v2_crafted_combo_boots",
      ring: "v2_crafted_combo_ring",
      necklace: "v2_crafted_combo_necklace",
    } as never);
    expect(sigs).toContainEqual({
      trigger: "every_n_hits",
      label: "연격각인",
      everyNHits: 3,
    });
  });

  it("부식각인 4세트는 중독, 6세트는 방어 감소까지 활성화", () => {
    const four = collectEquipSignatures({
      weapon: "v2_crafted_corrosion_dagger",
      armor: "v2_crafted_corrosion_armor",
      gloves: "v2_crafted_corrosion_gloves",
      boots: "v2_crafted_corrosion_boots",
    } as never);
    expect(four).toContainEqual({
      trigger: "on_hit",
      label: "부식독",
      poisonChancePct: 15,
      poisonStacks: 1,
    });
    expect(four.some((sig) => sig.label === "갑주부식")).toBe(false);

    const full = collectEquipSignatures({
      weapon: "v2_crafted_corrosion_dagger",
      armor: "v2_crafted_corrosion_armor",
      gloves: "v2_crafted_corrosion_gloves",
      boots: "v2_crafted_corrosion_boots",
      ring: "v2_crafted_corrosion_ring",
      necklace: "v2_crafted_corrosion_necklace",
    } as never);
    expect(full).toContainEqual({
      trigger: "on_crit",
      label: "갑주부식",
      enemyDefDebuffPct: 10,
      buffActions: 2,
    });
  });

  it("derive → 시그니처 없으면 player.equipSignatures 미설정(byte-identical), 있으면 채움", () => {
    const none = derivePlayerCombatV2Pure({ level: 50, v2Equipped: {} }).player;
    expect(none.equipSignatures).toBeUndefined();
    const withSig = derivePlayerCombatV2Pure({
      level: 50,
      v2Equipped: { ring: "v2_sanctum_sig_sealed_ring" } as never,
    }).player;
    expect(withSig.equipSignatures?.[0]?.trigger).toBe("on_action_evasion");
  });
});


describe("불사의 순교·불사마혈의 장착 흡혈", () => {
  it.each([
    ["v2c_bloodlord_martyrdom", 2],
    ["v2c_blooddemon_immortalblood", 4],
  ] as const)("%s의 흡혈 %i를 별도 전투 필드로 전달한다", (skillId, pct) => {
    const derived = derivePlayerCombatV2FromSaves({
      character: { level: 50, hp: 500, mp: 100, class: "warrior" },
      equipmentSave: { owned: [], equipped: {} },
      proficiencyRaw: {},
      skillsRaw: { learned: [skillId], equipped: [skillId] },
    })!;
    expect(derived.player.passiveLifestealPct).toBe(pct);
    expect(derived.player.enchantLifestealPct ?? 0).toBe(0);
  });
});

describe("전투 준비물", () => {
  const base = { equipmentSave: {}, proficiencyRaw: {}, skillsRaw: {} };
  const future = Date.now() + 60_000;
  const prep = { weapon: { itemId: "v2_prep_whetstone_3", expiresAt: future }, armor: { itemId: "v2_prep_brace_3", expiresAt: future } };

  it("숫돌·보강재의 고정 수치를 더한다", () => {
    const plain = derivePlayerCombatV2FromSaves({ ...base, character: { level: 100 } })!;
    const buffed = derivePlayerCombatV2FromSaves({ ...base, character: { level: 100, activeBattlePreps: prep } })!;
    expect(buffed.player.atk - plain.player.atk).toBe(130);
    expect((buffed.player.magicAtk ?? 0) - (plain.player.magicAtk ?? plain.player.atk)).toBe(130);
    expect(buffed.player.def - plain.player.def).toBe(65);
    expect((buffed.player.magicDef ?? 0) - (plain.player.magicDef ?? 0)).toBe(65);
    expect(buffed.maxHp - plain.maxHp).toBe(1_000);
    expect(buffed.player.maxHp).toBe(buffed.maxHp);
  });

  it("음식과 함께 켜면 둘 다 더해진다", () => {
    const food = { recipeId: "flame_corn_stew", recipeName: "불꽃 옥수수 스튜", quality: "normal", effect: { combatFlat: { maxHp: 300 } }, expiresAt: future };
    const plain = derivePlayerCombatV2FromSaves({ ...base, character: { level: 100 } })!;
    const both = derivePlayerCombatV2FromSaves({ ...base, character: { level: 100, activeFoodBuff: food, activeBattlePreps: prep } })!;
    expect(both.maxHp - plain.maxHp).toBe(1_300);
  });

  it("음식을 제외하는 전투에서는 준비물도 빠지고, 만료된 칸은 무시한다", () => {
    const plain = derivePlayerCombatV2FromSaves({ ...base, character: { level: 100 } })!;
    expect(derivePlayerCombatV2FromSaves({ ...base, character: { level: 100, activeBattlePreps: prep }, includeCookingBuff: false })).toEqual(plain);
    const expired = { weapon: { itemId: "v2_prep_whetstone_3", expiresAt: Date.now() - 1 } };
    expect(derivePlayerCombatV2FromSaves({ ...base, character: { level: 100, activeBattlePreps: expired } })).toEqual(plain);
  });

  it("어유는 최대 MP만 올리고 음식 최대 MP와 함께 더해진다", () => {
    const vigor = { vigor: { itemId: "v2_prep_fishoil_3", expiresAt: future } };
    const plain = derivePlayerCombatV2FromSaves({ ...base, character: { level: 100 } })!;
    const oiled = derivePlayerCombatV2FromSaves({ ...base, character: { level: 100, activeBattlePreps: vigor } })!;
    expect((oiled.player.maxMp ?? 0) - (plain.player.maxMp ?? 0)).toBe(800);
    expect(oiled.player.atk).toBe(plain.player.atk);
    expect(oiled.player.def).toBe(plain.player.def);
    expect(oiled.maxHp).toBe(plain.maxHp);
    const food = { recipeId: "flame_corn_stew", recipeName: "불꽃 옥수수 스튜", quality: "normal", effect: { combatFlat: { maxMp: 100 } }, expiresAt: future };
    const both = derivePlayerCombatV2FromSaves({ ...base, character: { level: 100, activeFoodBuff: food, activeBattlePreps: vigor } })!;
    expect((both.player.maxMp ?? 0) - (plain.player.maxMp ?? 0)).toBe(900);
  });

  it("어유도 음식을 제외하는 전투에서 빠지고 만료되면 무시한다", () => {
    const plain = derivePlayerCombatV2FromSaves({ ...base, character: { level: 100 } })!;
    const vigor = { vigor: { itemId: "v2_prep_fishoil_master", expiresAt: future } };
    expect(derivePlayerCombatV2FromSaves({ ...base, character: { level: 100, activeBattlePreps: vigor }, includeCookingBuff: false })).toEqual(plain);
    const expired = { vigor: { itemId: "v2_prep_fishoil_master", expiresAt: Date.now() - 1 } };
    expect(derivePlayerCombatV2FromSaves({ ...base, character: { level: 100, activeBattlePreps: expired } })).toEqual(plain);
  });

  // 건의 #862 — 늘어난 최대치까지 채운 저장값이 준비물을 더하기 전 최대치로 잘리면 안 된다.
  it("늘어난 최대 MP·HP까지 채운 현재값을 그대로 유지한다", () => {
    const vigor = { vigor: { itemId: "v2_prep_fishoil_2", expiresAt: future } };
    const plain = derivePlayerCombatV2FromSaves({ ...base, character: { level: 100 } })!;
    const fullMp = (plain.player.maxMp ?? 0) + 500;
    const oiled = derivePlayerCombatV2FromSaves({ ...base, character: { level: 100, mp: fullMp, activeBattlePreps: vigor } })!;
    expect(oiled.player.maxMp).toBe(fullMp);
    expect(oiled.player.mp).toBe(fullMp);

    const fullHp = plain.maxHp + 1_000;
    const braced = derivePlayerCombatV2FromSaves({ ...base, character: { level: 100, hp: fullHp, activeBattlePreps: prep } })!;
    expect(braced.player.hp).toBe(fullHp);

    const food = { recipeId: "flame_corn_stew", recipeName: "불꽃 옥수수 스튜", quality: "normal", effect: { combatFlat: { maxMp: 100 } }, expiresAt: future };
    const fed = derivePlayerCombatV2FromSaves({ ...base, character: { level: 100, mp: fullMp, activeFoodBuff: food } })!;
    expect(fed.player.mp).toBe((plain.player.maxMp ?? 0) + 100);
  });

  it("현재값 저장이 없는 캐릭터는 늘어난 최대치로 가득 찬 상태로 본다", () => {
    const vigor = { vigor: { itemId: "v2_prep_fishoil_2", expiresAt: future } };
    const oiled = derivePlayerCombatV2FromSaves({ ...base, character: { level: 100, activeBattlePreps: { ...prep, ...vigor } } })!;
    expect(oiled.player.mp).toBe(oiled.player.maxMp);
    expect(oiled.player.hp).toBe(oiled.maxHp);
  });

  it("최대치보다 낮은 현재값은 준비물을 켜도 바뀌지 않는다", () => {
    const vigor = { vigor: { itemId: "v2_prep_fishoil_2", expiresAt: future } };
    const oiled = derivePlayerCombatV2FromSaves({ ...base, character: { level: 100, hp: 10, mp: 7, activeBattlePreps: { ...prep, ...vigor } } })!;
    expect(oiled.player.mp).toBe(7);
    expect(oiled.player.hp).toBe(10);
  });
});
