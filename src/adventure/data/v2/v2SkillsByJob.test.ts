import { describe, it, expect } from "vitest";
import {
  V2_SKILLS_BY_JOB,
  grantCoreStarterSkill,
  skillsForJob,
} from "./v2SkillsByJob";
import { V2_JOB_PASSIVES, jobPassive } from "./v2JobPassives";
import {
  V2_SKILLS,
  aggregateEquippedPassives,
  equippedCookingBonuses,
  equippedFarmBonuses,
  equippedProfPerKillBonus,
  skillPowerScore,
  spCostOf,
  type V2SkillId,
} from "./v2Skills";
import { V2_JOB_LIST } from "./v2JobCatalog";
import {
  TIER7_COMBAT_JOB_PREREQS,
  validateTier7Package,
} from "./tier7SkillMechanics";

const directCoef = (skillId: V2SkillId): number =>
  V2_SKILLS[skillId].effects.reduce(
    (sum, effect) => sum + (effect.kind === "damage" ? effect.statCoef : 0),
    0,
  );

const directFlat = (skillId: V2SkillId): number =>
  V2_SKILLS[skillId].effects.reduce(
    (sum, effect) =>
      sum + (effect.kind === "damage" ? (effect.baseFlat ?? 0) : 0),
    0,
  );

describe("7차 전투 패키지", () => {
  const packages = {
    shadowblade: [
      "v2c_shadowblade_afterimage",
      "v2c_shadowblade_traceless",
      "v2c_shadowblade_swordshadow",
    ],
    ruinblade: [
      "v2c_ruinblade_limitstrike",
      "v2c_ruinblade_oneintent",
      "v2c_ruinblade_ruinsword",
    ],
    skyascendant: [
      "v2c_skyascendant_fallingstar",
      "v2c_skyascendant_voidbreak",
      "v2c_skyascendant_crossover",
    ],
    primordialsage: [
      "v2c_primordialsage_greatorb",
      "v2c_primordialsage_optimization",
      "v2c_primordialsage_completeformula",
    ],
  } as const satisfies Record<string, readonly V2SkillId[]>;

  it("maps the approved names, prerequisites, and discounted SP packages", () => {
    expect(TIER7_COMBAT_JOB_PREREQS).toEqual({
      shadowblade: ["swordsaint", "blackmoon"],
      ruinblade: ["swordsaint", "hegemon"],
      skyascendant: ["heavenlybow", "celestialdragon"],
      primordialsage: ["archmage", "primordialmage"],
      dreadnought: ["fortressknight", "vajraarhat"],
      paragon: ["grandchampion", "absolute"],
      aegis: ["fortressknight", "lawguardian"],
      seraphim: ["savior", "dawnpaladin"],
      dragonlord: ["dragonsovereign", "infernomancer"],
      tempest: ["stormbringer", "frostsovereign"],
      titan: ["tectomancer", "eternal"],
      runelord: ["lawweaver", "archmage"],
      bloodheaven: ["blooddemon", "absolute"],
      behemoth: ["primalpredator", "celestialdragon"],
      abaddon: ["myriadvenom", "doomprophet"],
      thunderblade: ["spellswordemperor", "thundersovereign"],
    });
    expect(packages.shadowblade.map((id) => V2_SKILLS[id].name)).toEqual([
      "잔영",
      "무흔",
      "검영",
    ]);
    expect(packages.ruinblade.map((id) => V2_SKILLS[id].name)).toEqual([
      "극한일격",
      "일념",
      "멸검",
    ]);
    expect(packages.skyascendant.map((id) => V2_SKILLS[id].name)).toEqual([
      "낙성",
      "파공",
      "교차",
    ]);
    expect(packages.primordialsage.map((id) => V2_SKILLS[id].name)).toEqual([
      "대마력구",
      "마력 최적화",
      "완전식",
    ]);

    for (const [jobId, ids] of Object.entries(packages)) {
      expect(skillsForJob(jobId)).toEqual(ids);
      const defs = ids.map((id) => V2_SKILLS[id]);
      expect(defs.map(spCostOf).reduce((sum, cost) => sum + cost, 0)).toBe(
        jobId === "primordialsage" || jobId === "skyascendant" ? 42 : 46,
      );
      expect(() =>
        validateTier7Package(
          defs,
          skillPowerScore,
          // 멸검 3회·24 SP 유지로 패키지 점수 25.34, 효율 약 0.551을 허용한다.
          jobId === "ruinblade"
            ? { maxEfficiency: 0.56, maxScore: 26 }
            // #683: 기본 피해 보완 후 명목 46 SP 기준 점수 19.28, 효율 0.419.
            : jobId === "skyascendant"
              ? { maxEfficiency: 0.42, maxScore: 19.3 }
              : undefined,
        ),
      ).not.toThrow();
    }
  });

  it("공개된 네 7차의 선택 가능한 직업 풀에 패키지를 연결한다", () => {
    const selectableSkills = new Set(
      V2_JOB_LIST.flatMap((job) => skillsForJob(job.id)),
    );
    for (const ids of Object.values(packages)) {
      for (const id of ids) expect(selectableSkills.has(id)).toBe(true);
    }
  });

  it("200시드로 확정한 검성 계열 7차 직접 피해를 고정한다", () => {
    expect(directCoef("v2c_shadowblade_afterimage")).toBe(2.282);
    expect(directFlat("v2c_shadowblade_afterimage")).toBe(540);
    expect(directCoef("v2c_shadowblade_traceless")).toBeCloseTo(2.23, 6);
    expect(directFlat("v2c_shadowblade_traceless")).toBe(745);
    expect(directCoef("v2c_ruinblade_limitstrike")).toBe(6.73);
    expect(directFlat("v2c_ruinblade_limitstrike")).toBe(1063);
    expect(directCoef("v2c_ruinblade_ruinsword")).toBe(6.5);
    expect(directFlat("v2c_ruinblade_ruinsword")).toBe(1537);
    expect(V2_SKILLS.v2c_shadowblade_afterimage.tier7Mechanic).toMatchObject({
      pvpDirectDamagePct: 92.2,
    });
    expect(V2_SKILLS.v2c_shadowblade_swordshadow.tier7Mechanic).toMatchObject({
      inheritedRecordPct: 10,
      pvpScalePct: 92.2,
    });
    expect(V2_SKILLS.v2c_ruinblade_limitstrike.tier7Mechanic).toMatchObject({
      missingHpBonusCapPct: 22.2,
      pvpDirectDamagePct: 95,
    });
    expect(V2_SKILLS.v2c_ruinblade_ruinsword.tier7Mechanic).toMatchObject({
      pvpDirectDamagePct: 100,
    });

    // 태초현자의 승인된 기준은 이번 물리 7차 조정과 무관하다. 대마력구는 비전 붕괴의 85%이며,
    // 비전 붕괴가 공격력·지능 계수를 직접 지정하게 된 뒤로는 두 계수 모두 85%를 따른다(건의 #915).
    const collapse = V2_SKILLS.v2c_archmage_collapse.effects.find(
      (effect) => effect.kind === "damage",
    );
    const greatOrb = V2_SKILLS.v2c_primordialsage_greatorb.effects.find(
      (effect) => effect.kind === "damage",
    );
    if (collapse?.kind !== "damage" || greatOrb?.kind !== "damage") {
      throw new Error("비전 붕괴·대마력구 직접 피해 효과 없음");
    }
    expect(greatOrb.attackCoef).toBeCloseTo((collapse.attackCoef ?? 0) * 0.85, 1);
    expect(greatOrb.primaryStatCoef).toBeCloseTo(
      (collapse.primaryStatCoef ?? 0) * 0.85,
      1,
    );
  });

  it("비천무신은 두 액티브의 연계 장착 부담을 각각 11 SP로 줄인다", () => {
    expect(spCostOf(V2_SKILLS.v2c_skyascendant_fallingstar)).toBe(11);
    expect(spCostOf(V2_SKILLS.v2c_skyascendant_voidbreak)).toBe(11);
  });

  it("aggregates the approved tier 7 ordinary passive stats", () => {
    expect(
      aggregateEquippedPassives(["v2c_ruinblade_oneintent"]),
    ).toMatchObject({ statPct: { str: 18 }, accuracyPct: 15 });
    expect(
      aggregateEquippedPassives(["v2c_skyascendant_crossover"]),
    ).toMatchObject({
      statPct: { dex: 20, str: 12 },
      critPct: 8,
      accuracyPct: 20,
    });
    expect(
      aggregateEquippedPassives(["v2c_primordialsage_optimization"]),
    ).toMatchObject({ maxMpPct: 20, mpCostReductionPct: 20 });
    expect(
      aggregateEquippedPassives(["v2c_primordialsage_completeformula"]),
    ).toMatchObject({
      statPct: { int: 20, spi: 10 },
      magicSkillDamagePct: 24,
    });
  });
});

describe("직업 킷 — 스킬셋", () => {
  it("변이자와 수인·골렘은 수집 가능한 변이 스킬 8개만 제공한다", () => {
    expect(skillsForJob("mutant")).toEqual([
      "v2c_mutant_morphstrike",
      "v2c_mutant_adaptation",
    ]);
    expect(skillsForJob("beastkin")).toEqual([
      "v2c_beastkin_rend",
      "v2c_beastkin_clawflurry",
      "v2c_beastkin_bloodscent",
    ]);
    expect(skillsForJob("golem")).toEqual([
      "v2c_golem_rocksmash",
      "v2c_golem_tectoniccollapse",
      "v2c_golem_stoneskin",
    ]);
    expect("slime" in V2_SKILLS_BY_JOB).toBe(false);
    expect("v2c_slime_split" in V2_SKILLS).toBe(false);
    expect("v2c_slime_barrage" in V2_SKILLS).toBe(false);
    expect("v2c_slime_fusioncrash" in V2_SKILLS).toBe(false);
  });

  it("변이 패시브는 장착 스킬만으로 집계되어 현재 직업과 독립적이다", () => {
    expect(aggregateEquippedPassives(["v2c_mutant_adaptation"])).toMatchObject({
      statusDamageReductionPct: 8,
    });
    expect(aggregateEquippedPassives(["v2c_beastkin_bloodscent"])).toMatchObject({
      bleedPhysicalSkillDamagePctPerStack: 2,
    });
    expect(aggregateEquippedPassives(["v2c_golem_stoneskin"])).toMatchObject({
      stoneskinDefPctPerWeight: 6,
    });
  });

  it("변이 액티브는 출혈·중량 계약을 카탈로그에 선언한다", () => {
    expect(V2_SKILLS.v2c_beastkin_rend.effects).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ kind: "dot", tag: "bleed", stacks: 1 }),
      ]),
    );
    expect(V2_SKILLS.v2c_beastkin_clawflurry.effects.filter(
      (effect) => effect.kind === "damage",
    )).toHaveLength(3);
    expect(V2_SKILLS.v2c_beastkin_clawflurry.effects).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ kind: "dot", tag: "bleed", stacks: 2 }),
      ]),
    );
    expect(V2_SKILLS.v2c_golem_rocksmash.mutationWeightGain).toBe(1);
    expect(V2_SKILLS.v2c_golem_tectoniccollapse.mutationWeightConsumePctPerStack).toBe(20);
  });

  it("마법사 코어 기본기는 누락된 경우에만 지급해 수동 해제를 보존한다", () => {
    const granted = grantCoreStarterSkill({ learned: [], equipped: [] }, "mage");
    expect(granted).toEqual({
      learned: ["v2c_mage_boltcast"],
      equipped: ["v2c_mage_boltcast"],
    });

    const manuallyUnequipped = {
      learned: ["v2c_mage_boltcast" as const],
      equipped: [],
    };
    expect(grantCoreStarterSkill(manuallyUnequipped, "mage")).toBe(
      manuallyUnequipped,
    );
    expect(grantCoreStarterSkill({ learned: [], equipped: [] }, "warrior")).toEqual({
      learned: [],
      equipped: [],
    });
  });

  it("기본 직업 = 핵심 액티브 1 + 패시브 스킬 1, 마법사는 비상 회복기·생존자는 생활 패시브 추가", () => {
    expect(skillsForJob("warrior")).toEqual([
      "v2c_warrior_strike",
      "v2c_warrior_might",
    ]); // 강타 + 근력
    expect(skillsForJob("martial")).toEqual([
      "v2c_martial_steelguard",
      "v2c_martial_fortitude",
    ]); // 하급 권법 + 강건
    expect(skillsForJob("mage")).toEqual([
      "v2c_mage_boltcast",
      "v2c_mage_acumen",
      "v2c_mage_meditate",
    ]); // 마력탄 + 총명 + 명상
    expect(skillsForJob("rogue")).toEqual([
      "v2c_rogue_poison",
      "v2c_rogue_finesse",
    ]); // 독침 + 예기
    expect(skillsForJob("survivor")).toEqual([
      "v2c_survivor_firstaid",
      "v2c_survivor_knowledge",
      "v2c_survivor_baitcraft",
    ]); // 응급 처치 + 생존 지식 + 미끼 고르기

    expect(V2_SKILLS.v2c_mage_meditate).toMatchObject({
      tier: 1,
      mpCost: 0,
      effects: [{ kind: "manaRestore", pctMaxMp: 6 }],
    });
    expect(V2_SKILLS.v2c_mage_meditate.oncePerBattle).not.toBe(true);
    expect(V2_SKILLS.v2c_caster_acumen).toMatchObject({
      name: "마나 실드",
      category: "passive",
      passive: { statPct: { int: 20 }, magicBarrier: true },
    });
    expect(spCostOf(V2_SKILLS.v2c_caster_acumen)).toBe(3);
  });

  it("모든 직업 스킬 id 가 전투 카탈로그(V2_SKILLS)에 존재", () => {
    for (const [job, ids] of Object.entries(V2_SKILLS_BY_JOB)) {
      for (const id of ids) {
        expect(id in V2_SKILLS, `${job}:${id}`).toBe(true);
      }
    }
  });

  it("상위 직업 = 핵심 액티브 1 + 고유 % 패시브 1", () => {
    const UPPER: Record<string, readonly V2SkillId[]> = {
      shieldman: ["v2c_shieldman_bash", "v2c_shieldman_vitality"],
      squire: ["v2c_squire_cleave", "v2c_squire_might"],
      boxer: ["v2c_boxer_combo", "v2c_boxer_fortitude"],
      monk: ["v2c_monk_palm", "v2c_monk_spirit"],
      caster: ["v2c_caster_bolt", "v2c_caster_acumen"],
      acolyte: ["v2c_acolyte_smite", "v2c_acolyte_mana"],
      warder: ["v2c_warder_barrier", "v2c_warder_ward"],
      assassin: ["v2c_assassin_ambush", "v2c_assassin_fortune"],
      archer: ["v2c_archer_volley", "v2c_archer_agility"],
      venomist: [
        "v2c_venomist_toxiccloud",
        "v2c_venomist_corrosion",
        "v2c_venomist_virulence",
      ],
      camper: ["v2c_camper_camp", "v2c_camper_ration"],
      ironman: ["v2c_ironman_brace", "v2c_ironman_body"],
    };
    for (const [job, kit] of Object.entries(UPPER)) {
      expect(skillsForJob(job), job).toEqual(kit);
      const [active, passive] = kit;
      // 액티브 = 비(非)패시브(공격/힐/버프 등 — 역할 다양화로 사제는 heal). 패시브 = passive.
      expect(V2_SKILLS[active].category, active).not.toBe("passive");
      expect(V2_SKILLS[passive].category, passive).toBe("passive");
    }
    // 역할 다양화 1차: 사제 = 자힐(heal), 방패병 = 방어력 기반 데미지.
    expect(V2_SKILLS.v2c_acolyte_smite.category).toBe("heal");
    expect(V2_SKILLS.v2c_acolyte_smite.effects[0]).toMatchObject({ kind: "heal" });
    expect(V2_SKILLS.v2c_warder_barrier.category).toBe("buff");
    expect(V2_SKILLS.v2c_warder_barrier.effects[0]).toMatchObject({
      kind: "shield",
      pctMaxHp: 8,
    });
    expect(V2_SKILLS.v2c_warder_ward.passive).toMatchObject({
      magicDefPct: 15,
      openingMagicDamageReductionPct: 10,
      openingMagicDamageReductionPhases: 3,
    });
    expect(V2_SKILLS.v2c_shieldman_bash.effects[0]).toMatchObject({
      kind: "damage",
      scaling: "def",
    });
    // 역할 다양화 2차: 수도승 = 철포(받피감 버프), 자객 = 처형, 궁수 = 딜+취약.
    expect(V2_SKILLS.v2c_monk_palm.effects[0]).toMatchObject({
      kind: "selfBuffPct",
      target: "damageReduction",
    });
    expect(V2_SKILLS.v2c_warden_aegis.effects).toEqual([]);
    expect(V2_SKILLS.v2c_warden_aegis.cooldown).toBe(3);
    expect(V2_SKILLS.v2c_warden_aegis.provokeImmediateBasicAttacks).toBe(2);
    expect(V2_SKILLS.v2c_ironknight_guard.effects).toEqual([]);
    expect(V2_SKILLS.v2c_ironknight_guard.ironWallReflect).toEqual({
      charges: 3,
      damageReductionPct: 30,
      reflectDefPct: 180,
    });
    expect(V2_SKILLS.v2c_assassin_ambush.effects[0]).toMatchObject({
      kind: "executeDamage",
    });
    expect(
      V2_SKILLS.v2c_archer_volley.effects.some((e) => e.kind === "enemyVuln"),
    ).toBe(true);
    expect(
      V2_SKILLS.v2c_venomist_toxiccloud.effects.some((e) => e.kind === "dot" && e.tag === "poison"),
    ).toBe(true);
    expect(
      V2_SKILLS.v2c_venomist_toxiccloud.effects.some((e) => e.kind === "stackPayoffDamage" && e.tag === "poison"),
    ).toBe(true);
    expect(V2_SKILLS.v2c_venomist_corrosion.passive?.poisonedEnemyDefReductionPct).toBe(6);
    expect(V2_SKILLS.v2c_survivor_firstaid.effects[0]).toMatchObject({
      kind: "heal",
      pctLostHp: 20,
    });
    expect(V2_SKILLS.v2c_survivor_firstaid.mpCost).toBe(0);
    expect(V2_SKILLS.v2c_survivor_firstaid.oncePerBattle).toBe(true);
    expect(V2_SKILLS.v2c_survivor_knowledge.passive?.maxHpPct).toBe(10);
    expect(V2_SKILLS.v2c_survivor_baitcraft.passive?.fishingSizeBonusPct).toBe(4);
    expect(V2_SKILLS.v2c_camper_camp.effects[0]).toMatchObject({
      kind: "heal",
      pctLostHp: 25,
    });
    expect(V2_SKILLS.v2c_camper_camp.mpCost).toBe(0);
    expect(V2_SKILLS.v2c_camper_camp.oncePerBattle).toBe(true);
    expect(V2_SKILLS.v2c_camper_ration.passive).toMatchObject({
      healPowerPct: 10,
      maxHpPct: 5,
    });
    expect(V2_SKILLS.v2c_ironman_brace.effects[0]).toMatchObject({
      kind: "shield",
      pctMaxHp: 10,
    });
    expect(V2_SKILLS.v2c_ironman_body.passive?.maxHpPct).toBe(15);
  });

  it("낚시 생활 직업 라인은 장착형 낚시 패시브만 배운다", () => {
    expect(skillsForJob("fisher")).toEqual(["v2c_camper_tidereading"]);
    expect(skillsForJob("angler")).toEqual(["v2c_angler_pointreading"]);
    expect(skillsForJob("masterangler")).toEqual([
      "v2c_masterangler_bigcatchsense",
    ]);
    expect(skillsForJob("fullcatchking")).toEqual([
      "v2c_fullcatchking_bountyhaul",
    ]);
    expect(skillsForJob("seagod")).toEqual(["v2c_seagod_deepcurrent"]);
    for (const jobId of [
      "fisher",
      "angler",
      "masterangler",
      "fullcatchking",
      "seagod",
    ]) {
      for (const id of skillsForJob(jobId)) {
        expect(V2_SKILLS[id].category, id).toBe("passive");
      }
    }
    expect(V2_SKILLS.v2c_camper_tidereading.passive?.fishingSpecialWeightPct).toBe(25);
    expect(V2_SKILLS.v2c_angler_pointreading.passive?.fishingRareSizeBonusPct).toBe(3);
    expect(
      V2_SKILLS.v2c_masterangler_bigcatchsense.passive?.fishingBigCatchSizeBonusPct,
    ).toBe(2);
    expect(V2_SKILLS.v2c_fullcatchking_bountyhaul.passive).toMatchObject({
      fishingSizeBonusPct: 3,
      fishingBigCatchSizeBonusPct: 2,
    });
    expect(V2_SKILLS.v2c_seagod_deepcurrent.passive).toMatchObject({
      fishingSpecialWeightPct: 20,
      fishingRareSizeBonusPct: 4,
    });
  });

  it("헬스 트레이너 생활 직업 라인은 학습 즉시 적용되는 훈련장 패시브를 배운다", () => {
    expect(skillsForJob("healthtrainer")).toEqual([
      "v2c_healthtrainer_routine",
    ]);
    expect(skillsForJob("physicalcoach")).toEqual([
      "v2c_physicalcoach_conditioning",
    ]);
    expect(skillsForJob("mastertrainer")).toEqual([
      "v2c_mastertrainer_elitetraining",
    ]);
    expect(skillsForJob("championmaker")).toEqual([
      "v2c_championmaker_championprogram",
    ]);
    expect(skillsForJob("legendarytrainer")).toEqual([
      "v2c_legendarytrainer_mentorship",
    ]);
    for (const jobId of [
      "healthtrainer",
      "physicalcoach",
      "mastertrainer",
      "championmaker",
      "legendarytrainer",
    ]) {
      for (const id of skillsForJob(jobId)) {
        expect(V2_SKILLS[id].category, id).toBe("passive");
      }
    }
    expect(V2_SKILLS.v2c_healthtrainer_routine.passive?.guildTrainingRewardBonusPct).toBe(3);
    expect(V2_SKILLS.v2c_healthtrainer_routine.passive?.guildTrainingWeeklyBonusMastery).toBe(3);
    expect(V2_SKILLS.v2c_physicalcoach_conditioning.passive?.guildTrainingRewardBonusPct).toBe(5);
    expect(V2_SKILLS.v2c_physicalcoach_conditioning.passive?.guildTrainingWeeklyBonusMastery).toBe(5);
    expect(V2_SKILLS.v2c_mastertrainer_elitetraining.passive?.guildTrainingRewardBonusPct).toBe(6);
    expect(V2_SKILLS.v2c_mastertrainer_elitetraining.passive?.guildTrainingWeeklyBonusMastery).toBe(7);
    expect(V2_SKILLS.v2c_championmaker_championprogram.passive).toMatchObject({
      guildTrainingRewardBonusPct: 7,
      guildTrainingWeeklyBonusMastery: 10,
    });
    expect(V2_SKILLS.v2c_legendarytrainer_mentorship.passive).toMatchObject({
      guildTrainingRewardBonusPct: 9,
      guildTrainingWeeklyBonusMastery: 15,
    });
  });

  it("농부 생활 직업 라인은 장착형 농장 패시브를 배운다", () => {
    expect(skillsForJob("farmer")).toEqual(["v2c_farmer_seedselection"]);
    expect(skillsForJob("horticulturist")).toEqual([
      "v2c_horticulturist_soilreading",
    ]);
    expect(skillsForJob("masterfarmer")).toEqual([
      "v2c_masterfarmer_composting",
    ]);
    expect(skillsForJob("harvestking")).toEqual([
      "v2c_harvestking_abundance",
    ]);
    expect(skillsForJob("earthartisan")).toEqual([
      "v2c_earthartisan_landcare",
    ]);
    for (const jobId of [
      "farmer",
      "horticulturist",
      "masterfarmer",
      "harvestking",
      "earthartisan",
    ]) {
      for (const id of skillsForJob(jobId)) {
        expect(V2_SKILLS[id].category, id).toBe("passive");
      }
    }
    expect(
      equippedFarmBonuses([
        "v2c_farmer_seedselection",
        "v2c_horticulturist_soilreading",
        "v2c_masterfarmer_composting",
      ]),
    ).toEqual({ yieldBonusPct: 18, rareChancePct: 5 });
  });

  it("요리사 생활 직업 라인은 차수별 장착형 요리 패시브를 배운다", () => {
    expect(skillsForJob("cook")).toEqual(["v2c_cook_prepwork"]);
    expect(skillsForJob("professionalcook")).toEqual([
      "v2c_professionalcook_seasoning",
    ]);
    expect(skillsForJob("headchef")).toEqual([
      "v2c_headchef_batchcooking",
    ]);
    expect(skillsForJob("masterchef")).toEqual([
      "v2c_masterchef_heatcontrol",
    ]);
    expect(skillsForJob("legendarychef")).toEqual([
      "v2c_legendarychef_secretrecipe",
    ]);
    for (const jobId of [
      "cook",
      "professionalcook",
      "headchef",
      "masterchef",
      "legendarychef",
    ]) {
      for (const id of skillsForJob(jobId)) {
        expect(V2_SKILLS[id].category, id).toBe("passive");
      }
    }
    expect(
      equippedCookingBonuses([
        "v2c_cook_prepwork",
        "v2c_professionalcook_seasoning",
        "v2c_headchef_batchcooking",
        "v2c_masterchef_heatcontrol",
        "v2c_legendarychef_secretrecipe",
      ]),
    ).toEqual({
      xpBonusPct: 5,
      carefulChancePct: 8,
      materialReductionPct: 10,
      masterpieceChancePct: 5,
      rareIngredientSaveChancePct: 25,
    });
  });

  it("나무꾼 계열은 차수별 장착형 벌목 패시브를 배운다", () => {
    expect(skillsForJob("lumberjack")).toEqual(["v2c_lumberjack_woodreading"]);
    expect(skillsForJob("foresttechnician")).toEqual([
      "v2c_foresttechnician_axecare",
    ]);
    expect(skillsForJob("masterlumberjack")).toEqual([
      "v2c_masterlumberjack_recoverycut",
    ]);
    expect(skillsForJob("forestmaster")).toEqual([
      "v2c_forestmaster_efficientwork",
    ]);
    expect(skillsForJob("legendarylumberjack")).toEqual([
      "v2c_legendarylumberjack_bountifulcut",
    ]);
    expect(V2_SKILLS.v2c_lumberjack_woodreading).toMatchObject({
      category: "passive",
      passive: { woodcuttingFailureReductionPct: 20 },
    });
  });

  it("광부 계열은 차수별 장착형 채광 패시브를 배운다", () => {
    expect(skillsForJob("miner")).toEqual(["v2c_miner_veinreading"]);
    expect(skillsForJob("miningtechnician")).toEqual([
      "v2c_miningtechnician_toolcare",
    ]);
    expect(skillsForJob("masterminer")).toEqual([
      "v2c_masterminer_recoverystroke",
    ]);
    expect(skillsForJob("minemaster")).toEqual([
      "v2c_minemaster_efficientmining",
    ]);
    expect(skillsForJob("legendaryminer")).toEqual([
      "v2c_legendaryminer_richvein",
    ]);
    expect(V2_SKILLS.v2c_miner_veinreading).toMatchObject({
      category: "passive",
      passive: { miningFailureReductionPct: 20 },
    });
  });

  it("도적 직군 스케일링: 자객 처단=LUK 비례, 궁사 연사=DEX 비례", () => {
    // 도적 정체성 — 데미지가 str-atk 가 아니라 행운/민첩 직접 비례(scaling). 원시스탯이 커서 계수 작음.
    const assassin = V2_SKILLS.v2c_assassin_ambush.effects[0];
    expect(assassin).toMatchObject({ kind: "executeDamage", scaling: "luk" });
    const ranger = V2_SKILLS.v2c_ranger_ambush.effects[0];
    expect(ranger).toMatchObject({ kind: "damage", scaling: "dex" });
  });

  it("LUK 비례 도적 계보는 2차 시작과 6차 최종 패시브에서만 행운을 올린다", () => {
    expect(V2_SKILLS.v2c_assassin_fortune.passive?.statPct?.luk).toBe(10);
    expect(V2_SKILLS.v2c_venomist_corrosion.passive?.statPct?.luk).toBe(10);
    expect(V2_SKILLS.v2c_blackmoon_dominion.passive?.statPct?.luk).toBe(22);
    expect(V2_SKILLS.v2c_myriadvenom_body.passive?.statPct?.luk).toBe(22);

    const intermediatePassives = [
      "v2c_shadow_lethality3",
      "v2c_venomancer_corrosion3",
      "v2c_darkpriest_blessing",
      "v2c_phantom_stealth",
      "v2c_venomlord_sovereign",
      "v2c_nightshade_cloak",
      "v2c_plaguebringer_decay",
    ] as const;
    for (const passiveId of intermediatePassives) {
      expect(V2_SKILLS[passiveId].passive?.statPct?.luk, passiveId).toBeUndefined();
    }
  });

  it("상위 직업 패시브는 서로 다른 축/효과(고유 — 순회 메리트)", () => {
    const passiveIds = [
      "v2c_shieldman_vitality", "v2c_squire_might", "v2c_boxer_fortitude",
      "v2c_monk_spirit", "v2c_caster_acumen", "v2c_acolyte_mana",
      "v2c_assassin_fortune", "v2c_archer_agility", "v2c_venomist_corrosion",
      "v2c_camper_ration", "v2c_ironman_body",
    ] as const;
    // 각 패시브가 건드리는 "축/효과"를 키로 직렬화 → 9개 모두 유일해야 한다.
    //   다양성 확장(A 메타): 스탯%뿐 아니라 회피·치명·흡혈 등 비(非)스탯 효과도 포함해 직렬화.
    const axes = passiveIds.map((id) => {
      const p = V2_SKILLS[id].passive!;
      const keys: string[] = [];
      for (const k of Object.keys(p.statPct ?? {})) keys.push(`statPct.${k}`);
      if (p.maxHpPct) keys.push("maxHpPct");
      if (p.maxMpPct) keys.push("maxMpPct");
      if (p.critPct) keys.push("critPct");
      if (p.critDmgPct) keys.push("critDmgPct");
      if (p.evasionPct) keys.push("evasionPct");
      if (p.lifestealPct) keys.push("lifestealPct");
      if (p.defPct) keys.push("defPct"); // 방패병 방벽(방어%) — 고유 축
      if (p.atkPerDexCoef) keys.push("atkPerDexCoef");
      if (p.healPowerPct) keys.push("healPowerPct");
      if (p.poisonedEnemyDefReductionPct) keys.push("poisonedEnemyDefReductionPct");
      return keys.sort().join(",");
    });
    expect(new Set(axes).size).toBe(passiveIds.length);
  });

  it("고차 4직업(tier 3) = 액티브 1(강) + 패시브 1(다양성: 일부는 비스탯 효과)", () => {
    // 다양성 2차: brawler/magus/ranger 는 직군 축 % 유지(증폭·각 +20%), paladin 만 비스탯 효과로
    //   리스킨(공방 균형, PvP-안전). 트리 오르며 효과가 갈린다.
    const ACTIVES: Record<string, V2SkillId> = {
      paladin: "v2c_paladin_cleave",
      brawler: "v2c_brawler_combo",
      magus: "v2c_magus_bolt",
      shaman: "v2c_shaman_hex",
      ranger: "v2c_ranger_ambush",
      fieldmedic: "v2c_fieldmedic_treatment",
      extremesurvivor: "v2c_extremesurvivor_struggle",
    };
    const PASSIVE: Record<string, V2SkillId> = {
      paladin: "v2c_paladin_might3",
      brawler: "v2c_brawler_fortitude3",
      magus: "v2c_magus_acumen3",
      shaman: "v2c_shaman_omen3",
      ranger: "v2c_ranger_finesse3",
      fieldmedic: "v2c_fieldmedic_training",
      extremesurvivor: "v2c_extremesurvivor_adaptation",
    };
    for (const job of Object.keys(ACTIVES)) {
      expect(skillsForJob(job), job).toEqual([ACTIVES[job], PASSIVE[job]]);
      expect(V2_SKILLS[ACTIVES[job]].category, ACTIVES[job]).not.toBe("passive");
      expect(V2_SKILLS[ACTIVES[job]].tier, ACTIVES[job]).toBe(3);
      expect(V2_SKILLS[PASSIVE[job]].category, PASSIVE[job]).toBe("passive");
    }
    // magus/ranger = 직군 축 % 증폭. ranger 는 궁수 민첩(dex+10%)의 상위판 "민첩 II".
    //   brawler 는 무인 재설계로 회피(보법 II)로 전환 — 격투가 회피 갈래.
    expect(V2_SKILLS.v2c_brawler_fortitude3.passive?.evasionPct).toBe(12);
    expect(V2_SKILLS.v2c_magus_acumen3.passive?.statPct?.int).toBe(30);
    expect(V2_SKILLS.v2c_shaman_omen3.passive?.enemyMagicVulnPctPerStack).toBe(5);
    expect(V2_SKILLS.v2c_shaman_omen3.passive?.enemyMagicVulnApplyChancePct).toBe(70);
    expect(V2_SKILLS.v2c_shaman_omen3.description).toBe(
      "장착 중 직접 피해 스킬 적중 시 70% 확률로 마법취약 +1스택(최대 12). 스택당 대상이 받는 스킬 피해 +5%. 10스택을 넘긴 몫은 마법 피해에만 적용된다.",
    );
    expect(V2_SKILLS.v2c_ranger_finesse3.passive?.statPct?.dex).toBe(20);
    expect(V2_SKILLS.v2c_ranger_finesse3.passive?.accuracyPct).toBeUndefined();
    // paladin(기사) = 공방 균형(힘 10% + 방어 10%, 각 낮게). 가디언(방어 20%)·견습기사(힘 15%)와 차별.
    expect(V2_SKILLS.v2c_paladin_might3.passive?.statPct?.str).toBe(10);
    expect(V2_SKILLS.v2c_paladin_might3.passive?.defPct).toBe(10);
    expect(V2_SKILLS.v2c_fieldmedic_treatment.effects[0]).toMatchObject({
      kind: "heal",
      pctLostHp: 35,
    });
    expect(V2_SKILLS.v2c_fieldmedic_treatment.mpCost).toBe(0);
    expect(V2_SKILLS.v2c_fieldmedic_treatment.oncePerBattle).toBe(true);
    expect(V2_SKILLS.v2c_fieldmedic_training.passive).toMatchObject({
      healPowerPct: 15,
      maxHpPct: 8,
    });
    expect(
      V2_SKILLS.v2c_extremesurvivor_struggle.effects.some(
        (e) => e.kind === "shield" && e.pctMaxHp === 8,
      ),
    ).toBe(true);
    expect(V2_SKILLS.v2c_extremesurvivor_adaptation.passive).toMatchObject({
      maxHpPct: 20,
      damageTakenReductionPct: 5,
    });
  });

  it("고차 두 번째 갈래(tier 3) = 액티브 1 + 고유 패시브(형제와 다른 축)", () => {
    const KIT: Record<
      string,
      readonly [V2SkillId, V2SkillId] | readonly [V2SkillId, V2SkillId, V2SkillId]
    > = {
      guardian: ["v2c_guardian_bash", "v2c_guardian_bulwark3"],
      berserker: ["v2c_berserker_bloodslash", "v2c_berserker_madness3"],
      warmonk: ["v2c_warmonk_kick", "v2c_warmonk_evasion3"],
      bishop: ["v2c_bishop_heal", "v2c_bishop_blessing3"],
      ritualist: ["v2c_ritualist_guardingarray", "v2c_ritualist_wardcraft"],
      shadow: ["v2c_shadow_assassinate", "v2c_shadow_lethality3"],
      venomancer: [
        "v2c_venomancer_miasma",
        "v2c_venomancer_corrosion3",
        "v2c_venomancer_virulence2",
      ],
    };
    for (const [job, [active, ...passives]] of Object.entries(KIT)) {
      const expected = job === "shadow"
        ? [active, "v2c_shadow_shadowstep", ...passives]
        : [active, ...passives];
      expect(skillsForJob(job), job).toEqual(expected);
      expect(V2_SKILLS[active], active).toBeDefined();
      for (const passive of passives) {
        expect(V2_SKILLS[passive].category, passive).toBe("passive");
        expect(V2_SKILLS[passive].tier, passive).toBe(3);
      }
    }
    // 형제(기사/격투가/마도사/궁사)와 다른 축: 방어%(순수)·활력(무승 강건 III)·회복강화·치명피해.
    expect(V2_SKILLS.v2c_guardian_bulwark3.passive?.defPct).toBe(20);
    expect(V2_SKILLS.v2c_berserker_madness3.passive).toEqual({});
    expect(V2_SKILLS.v2c_warmonk_evasion3.passive?.statPct?.vit).toBe(30);
    expect(V2_SKILLS.v2c_bishop_blessing3.passive?.healPowerPct).toBe(30);
    expect(V2_SKILLS.v2c_shadow_lethality3.passive?.critDmgPct).toBe(25); // 크리축 차수 단조(3차)
    expect(
      V2_SKILLS.v2c_venomancer_corrosion3.passive
        ?.poisonedEnemyDefReductionPct,
    ).toBe(7);
    // 대사제 액티브 = 자힐(heal), 그림자 액티브 = 처형(executeDamage).
    expect(V2_SKILLS.v2c_bishop_heal.category).toBe("heal");
    expect(V2_SKILLS.v2c_shadow_assassinate.effects[0].kind).toBe("executeDamage");
    expect(V2_SKILLS.v2c_shadow_shadowstep).toMatchObject({
      category: "buff",
      oncePerBattle: true,
      effects: [{ kind: "guaranteedEvade", count: 1 }],
    });
    expect(V2_SKILLS.v2c_berserker_bloodslash.effects[0]).toMatchObject({
      kind: "missingHpDamage",
      selfCurrentHpCostPct: 10,
      missingHpCoef: 0.4,
    });
    expect(
      V2_SKILLS.v2c_venomancer_miasma.effects.some(
        (e) => e.kind === "stackPayoffDamage" && e.tag === "poison",
      ),
    ).toBe(true);
  });

  it("심화 직업(tier 4) = 액티브 1(강) + 패시브(직군마다 다른 효과)", () => {
    // 권룡(sensei)은 아래에서 연격형 공격 킷을 별도 검증한다.
    const KIT: Record<
      string,
      | readonly [V2SkillId, V2SkillId]
      | readonly [V2SkillId, V2SkillId, V2SkillId]
    > = {
      veteran: [
        "v2c_veteran_cleave",
        "v2c_veteran_lethal",
        "v2c_veteran_armorinsight",
      ],
      warlord: ["v2c_warlord_bloodbath", "v2c_warlord_slaughter"],
      sage: [
        "v2c_sage_bolt",
        "v2c_sage_insight",
        "v2c_sage_magicdismantle",
      ],
      firemage: ["v2c_firemage_inferno", "v2c_firemage_ember"],
      frostmage: ["v2c_frostmage_glacier", "v2c_frostmage_frozenheart"],
      lightningmage: ["v2c_lightningmage_thunderbolt", "v2c_lightningmage_overcharge"],
      windmage: ["v2c_windmage_tempest", "v2c_windmage_flow"],
      earthmage: ["v2c_earthmage_tectonic", "v2c_earthmage_bedrock"],
      runecaster: ["v2c_runecaster_grandsigil", "v2c_runecaster_circuit"],
      archshaman: ["v2c_archshaman_rite", "v2c_archshaman_curse"],
      archbishop: ["v2c_archbishop_sanctuary", "v2c_archbishop_grace"],
      spellsealer: ["v2c_spellsealer_sealingfield", "v2c_spellsealer_greatward"],
      chief: ["v2c_chief_strike", "v2c_chief_afterimage"],
      phantom: [
        "v2c_phantom_ambush",
        "v2c_phantom_stealth",
        "v2c_phantom_weakpoint",
      ],
      venomlord: [
        "v2c_venomlord_plague",
        "v2c_venomlord_sovereign",
        "v2c_venomlord_virulence3",
      ],
      rescueexpert: ["v2c_rescueexpert_rescue", "v2c_rescueexpert_support"],
      returner: ["v2c_returner_survive", "v2c_returner_undying"],
      crusader: ["v2c_crusader_judgment", "v2c_crusader_oath"],
      runeknight: ["v2c_runeknight_carve", "v2c_runeknight_inscription"],
      crimsontemplar: ["v2c_crimsontemplar_judgment", "v2c_crimsontemplar_oath"],
    };
    for (const [job, [active, ...passives]] of Object.entries(KIT)) {
      expect(skillsForJob(job), job).toEqual([active, ...passives]);
      expect(V2_SKILLS[active].category, active).not.toBe("passive");
      for (const passive of passives) {
        expect(V2_SKILLS[passive].category, passive).toBe("passive");
      }
    }
    // 심화 패시브 = 라인 비포화 효과(기존 어휘 재사용, PvP-안전).
    expect(V2_SKILLS.v2c_veteran_lethal.passive?.critDmgPct).toBe(30); // 크리축 차수 단조 — 4차 최상
    expect(V2_SKILLS.v2c_warlord_slaughter.passive).toEqual({});
    expect(V2_SKILLS.v2c_sensei_ironbody.passive?.statPct?.str).toBe(20); // 근력 III(힘%·옛 철신서 전환·무인 재설계)
    expect(V2_SKILLS.v2c_sage_insight.passive?.critPct).toBe(10); // 크리축 차수 단조 — 4차 > 2차 자객(8)
    expect(V2_SKILLS.v2c_runecaster_grandsigil.equippedSynergies?.map((s) => s.requiredSkillId)).toEqual([
      "v2c_mage_acumen",
      "v2c_caster_acumen",
      "v2c_magus_acumen3",
    ]);
    expect(V2_SKILLS.v2c_runecaster_circuit.passive).toMatchObject({
      maxMpPct: 12,
      critPct: 5,
    });
    expect(V2_SKILLS.v2c_archshaman_curse.passive?.enemyMagicVulnPctPerStack).toBe(8);
    expect(V2_SKILLS.v2c_archshaman_curse.passive?.enemyMagicVulnApplyChancePct).toBe(85);
    expect(V2_SKILLS.v2c_archbishop_sanctuary.effects).toEqual([
      { kind: "heal", pctLostHp: 2.24, statCoef: 0.192, baseFlatByTier: [32, 32, 32], scaling: "spi" },
      { kind: "selfBuffPct", target: "damageReduction", pct: 8, turns: 3 },
    ]);
    expect(V2_SKILLS.v2c_archbishop_grace.passive).toMatchObject({
      healPowerPct: 12,
      maxHpPct: 8,
    });
    expect(V2_SKILLS.v2c_spellsealer_sealingfield.effects).toEqual([
      { kind: "enemyDamageDown", pct: 12, turns: 3 },
      { kind: "enemySkillProcDown", pct: 22, turns: 3 },
    ]);
    expect(V2_SKILLS.v2c_spellsealer_greatward.passive).toMatchObject({
      magicDefPct: 35,
      openingMagicDamageReductionPct: 20,
      openingMagicDamageReductionPhases: 5,
    });
    expect(V2_SKILLS.v2c_chief_afterimage.passive?.accuracyPct).toBe(30); // 매의 눈 — 명중(궁수 라인 정점)
    expect(V2_SKILLS.v2c_phantom_stealth.passive?.evasionPct).toBe(16); // 은신 — 회피(암살자·tier4 유일 회피축)
    expect(
      V2_SKILLS.v2c_venomlord_sovereign.passive
        ?.poisonedEnemyDefReductionPct,
    ).toBe(9); // 부식 III — 곱연산 누적과 높은 SP 비용을 고려한 단계 수치
    expect(V2_SKILLS.v2c_rescueexpert_rescue.effects[0]).toMatchObject({
      kind: "heal",
      pctLostHp: 45,
    });
    expect(V2_SKILLS.v2c_rescueexpert_rescue.mpCost).toBe(0);
    expect(V2_SKILLS.v2c_rescueexpert_rescue.oncePerBattle).toBe(true);
    expect(V2_SKILLS.v2c_rescueexpert_support.passive).toMatchObject({
      healPowerPct: 20,
      maxHpPct: 10,
    });
    expect(V2_SKILLS.v2c_returner_survive.effects[0]).toMatchObject({
      kind: "heal",
      pctLostHp: 35,
    });
    expect(V2_SKILLS.v2c_returner_survive.mpCost).toBe(0);
    expect(V2_SKILLS.v2c_returner_survive.oncePerBattle).toBe(true);
    expect(V2_SKILLS.v2c_returner_undying.passive).toMatchObject({
      maxHpPct: 25,
      damageTakenReductionPct: 8,
    });
    expect(V2_SKILLS.v2c_crusader_judgment.effects.map((e) => e.kind)).toEqual([
      "damage",
      "heal",
      "selfBuffPct",
    ]);
    expect(V2_SKILLS.v2c_crusader_oath.passive).toMatchObject({
      defPct: 14,
      healPowerPct: 14,
      damageTakenReductionPct: 4,
    });
    expect(V2_SKILLS.v2c_runeknight_carve.effects.map((e) => e.kind)).toEqual([
      "damage",
      "damage",
      "enemyVuln",
    ]);
    expect(V2_SKILLS.v2c_runeknight_carve.effects[1]).toMatchObject({
      kind: "damage",
      scaling: "magic",
    });
    expect(V2_SKILLS.v2c_runeknight_inscription.passive).toMatchObject({
      statPct: { str: 14, int: 14 },
      critPct: 5,
    });
    expect(V2_SKILLS.v2c_crimsontemplar_judgment.effects.map((e) => e.kind)).toEqual([
      "damage",
      "enemyHealReduce",
      "selfBuffPct",
    ]);
    expect(V2_SKILLS.v2c_crimsontemplar_judgment.effects[0]).toMatchObject({
      kind: "damage",
      scaling: "def",
      statCoef: 1.51,
    });
    expect(V2_SKILLS.v2c_crimsontemplar_judgment.effects).not.toContainEqual(
      expect.objectContaining({ kind: "hpCostDamage" }),
    );
    expect(V2_SKILLS.v2c_crimsontemplar_oath.passive).toMatchObject({
      maxHpPct: 12,
      defPct: 10,
      damageTakenReductionPct: 6,
    });
    // 신궁 액티브 관통사 = 관통(방어 무시) 추가타.
    expect(V2_SKILLS.v2c_chief_strike.effects[0]).toMatchObject({ kind: "damage", pierceDamagePct: 20 });
    // 정예 기사 액티브 왕실 검술 = 처형딜, 적 HP 15%↓ 에서 ×2(오너 하향, 옛 30%).
    expect(V2_SKILLS.v2c_veteran_cleave.effects[0]).toMatchObject({
      kind: "executeDamage",
      hpThresholdPct: 15,
      bonusMult: 2.0,
    });
    // 광왕 액티브 혈전 = 현재 HP를 걸고 필살을 준비하는 잃은 HP 비례 강타.
    expect(V2_SKILLS.v2c_warlord_bloodbath.effects[0]).toMatchObject({
      kind: "missingHpDamage",
      selfCurrentHpCostPct: 15,
      missingHpCoef: 0.7,
    });
    // 대주술사 액티브 금단 의식 = 마법취약 스택 페이오프.
    expect(
      V2_SKILLS.v2c_archshaman_rite.effects.some(
        (e) => e.kind === "stackPayoffDamage" && e.tag === "magicVuln",
      ),
    ).toBe(true);
    expect(V2_SKILLS.v2c_archshaman_rite.description).toContain(
      "누적된 마법취약 스택 수에 따라 추가 피해",
    );
    // 암살자 액티브 기습 = 처형의 역(풀피 보너스·LUK 비례) 오프너.
    expect(V2_SKILLS.v2c_phantom_ambush.effects[0]).toMatchObject({ kind: "ambushDamage", scaling: "luk" });
    // 독왕 액티브 독왕진 = 중독 누적 + 중독 스택 페이오프.
    expect(
      V2_SKILLS.v2c_venomlord_plague.effects.some(
        (e) => e.kind === "dot" && e.tag === "poison",
      ),
    ).toBe(true);
    expect(
      V2_SKILLS.v2c_venomlord_plague.effects.some(
        (e) => e.kind === "stackPayoffDamage" && e.tag === "poison",
      ),
    ).toBe(true);
  });

  it("5차 직업 = 액티브 1 + 패시브 1", () => {
    expect(skillsForJob("grandwarder")).toEqual([
      "v2c_grandwarder_eightgate",
      "v2c_grandwarder_tripleward",
    ]);
    expect(V2_SKILLS.v2c_grandwarder_eightgate).toMatchObject({
      name: "팔문금쇄진",
      category: "buff",
      fixedMpCost: 160,
      procChance: 100,
      learnCost: 8000,
    });
    expect(V2_SKILLS.v2c_grandwarder_eightgate.effects).toEqual([
      { kind: "shield", pctMaxHp: 18, turns: 3 },
      { kind: "selfBuffPct", target: "damageReduction", pct: 14, turns: 3 },
    ]);
    expect(V2_SKILLS.v2c_grandwarder_tripleward).toMatchObject({
      name: "삼중결계",
      category: "passive",
      exclusiveGroup: "triple_ward",
      exclusiveRank: 1,
      passive: { tripleWardRank: 1 },
    });
    const KIT: Record<
      string,
      | readonly [V2SkillId, V2SkillId]
      | readonly [V2SkillId, V2SkillId, V2SkillId]
    > = {
      swordmaster: [
        "v2c_swordmaster_cut",
        "v2c_swordmaster_focus",
        "v2c_swordmaster_armorinsight2",
      ],
      ironknight: ["v2c_ironknight_guard", "v2c_ironknight_wall"],
      overlord: ["v2c_overlord_ruin", "v2c_overlord_throne"],
      arcanist: [
        "v2c_arcanist_burst",
        "v2c_arcanist_theory",
        "v2c_arcanist_magicdismantle2",
      ],
      elementallord: ["v2c_elementallord_surge", "v2c_elementallord_resonance"],
      cryomancer: [
        "v2c_cryomancer_absolutezero",
        "v2c_cryomancer_freezingpoint",
      ],
      inscriber: ["v2c_inscriber_release", "v2c_inscriber_amplification"],
      marksman: ["v2c_marksman_shot", "v2c_marksman_aim", "v2c_marksman_insight"],
      nightshade: [
        "v2c_nightshade_eclipse",
        "v2c_nightshade_cloak",
        "v2c_nightshade_weakpoint2",
      ],
      saint: ["v2c_saint_miracle", "v2c_saint_benediction"],
      plaguebringer: [
        "v2c_plaguebringer_outbreak",
        "v2c_plaguebringer_decay",
        "v2c_plaguebringer_virulence4",
      ],
      dragonfist: [
        "v2c_dragonfist_rupture",
        "v2c_dragonfist_footwork",
        "v2c_dragonfist_formationbreak2",
      ],
      adamantmonk: ["v2c_adamantmonk_stance", "v2c_adamantmonk_body"],
      immortal: ["v2c_immortal_lifestrike", "v2c_immortal_heart"],
      transcendent: ["v2c_transcendent_mandala", "v2c_transcendent_harmony"],
      bloodlord: ["v2c_bloodlord_brand", "v2c_bloodlord_martyrdom"],
      calamitycaller: ["v2c_calamitycaller_brand", "v2c_calamitycaller_omen"],
    };
    for (const [job, [active, ...passives]] of Object.entries(KIT)) {
      expect(skillsForJob(job), job).toEqual([active, ...passives]);
      expect(V2_SKILLS[active].category, active).not.toBe("passive");
      for (const passive of passives) {
        expect(V2_SKILLS[passive].category, passive).toBe("passive");
      }
    }
    expect(V2_SKILLS.v2c_ironknight_wall.passive).toMatchObject({
      defPct: 18,
      fortressDefSkillStatCoefPct: 15,
    });
    const fortressPassives = aggregateEquippedPassives([
      "v2c_warden_thorns",
      "v2c_ironknight_wall",
      "v2c_fortressknight_citadel",
    ]);
    expect(fortressPassives).toMatchObject({
      thornsDefPct: 0,
      fortressImpactOnHit: true,
      fortressImpactDamagePctPerStack: 20,
      fortressDefSkillStatCoefPct: 15,
    });
    expect(V2_SKILLS.v2c_ironknight_guard.effects).toEqual([]);
    expect(V2_SKILLS.v2c_ironknight_guard.ironWallReflect).toEqual({
      charges: 3,
      damageReductionPct: 30,
      reflectDefPct: 180,
    });
    expect(V2_SKILLS.v2c_overlord_ruin.name).toBe("파멸일격");
    expect(V2_SKILLS.v2c_overlord_ruin.effects.map((e) => e.kind)).toEqual([
      "missingHpDamage",
    ]);
    expect(V2_SKILLS.v2c_overlord_ruin.effects[0]).toMatchObject({
      kind: "missingHpDamage",
      attackCoef: 1.5,
      statCoef: 1.8,
      missingHpCoef: 1.4,
    });
    expect(V2_SKILLS.v2c_overlord_throne.passive).toEqual({});
    expect(V2_SKILLS.v2c_nightshade_cloak.passive).toEqual({
      evasionPct: 18,
      critPct: 8,
      critDmgPct: 20,
      accuracyPct: 15,
    });
    expect(V2_SKILLS.v2c_elementallord_surge.category).toBe("attack");
    expect(V2_SKILLS.v2c_elementallord_surge.effects).toEqual([
      { kind: "damage", statCoef: 1.98, baseFlat: 486, scaling: "magic" },
    ]);
    expect(V2_SKILLS.v2c_elementallord_surge.castVariants).toHaveLength(12);
    expect(V2_SKILLS.v2c_elementallord_surge.castVariants?.[0]).toMatchObject({
      name: "개벽·오원소 폭주",
      requiredLearnedSkillIds: expect.arrayContaining([
        "v2c_firemage_inferno",
        "v2c_frostmage_glacier",
        "v2c_lightningmage_thunderbolt",
        "v2c_windmage_tempest",
        "v2c_earthmage_tectonic",
      ]),
    });
    expect(V2_SKILLS.v2c_elementallord_surge.castVariants?.[0].effects[0]).toEqual({
      kind: "damage",
      statCoef: 2.79,
      baseFlat: 702,
      scaling: "magic",
    });
    expect(
      V2_SKILLS.v2c_elementallord_surge.castVariants?.find(
        (variant) => variant.name === "화염폭풍",
      )?.effects.map((effect) => effect.kind),
    ).toEqual(["damage", "dot", "selfHaste"]);
    expect(V2_SKILLS.v2c_elementallord_surge.equippedSynergies?.[0]).toMatchObject({
      requiredSkillId: "v2c_elementallord_resonance",
    });
    expect(V2_SKILLS.v2c_elementallord_resonance.passive).toMatchObject({
      elementResonance: true,
    });
    expect(V2_SKILLS.v2c_inscriber_release.category).toBe("attack");
    expect(V2_SKILLS.v2c_inscriber_release.effects).toEqual([
      { kind: "damage", statCoef: 1.58, baseFlat: 351, scaling: "magic" },
    ]);
    expect(
      V2_SKILLS.v2c_inscriber_release.equippedSynergies?.map((s) => ({
        requiredSkillId: s.requiredSkillId,
        requiredSkillIds: s.requiredSkillIds,
      })),
    ).toEqual([
      { requiredSkillId: "v2c_mage_acumen", requiredSkillIds: undefined },
      { requiredSkillId: "v2c_caster_acumen", requiredSkillIds: undefined },
      { requiredSkillId: "v2c_magus_acumen3", requiredSkillIds: undefined },
      { requiredSkillId: "v2c_runecaster_circuit", requiredSkillIds: undefined },
      {
        requiredSkillId: undefined,
        requiredSkillIds: ["v2c_mage_acumen", "v2c_inscriber_amplification"],
      },
      {
        requiredSkillId: undefined,
        requiredSkillIds: ["v2c_caster_acumen", "v2c_inscriber_amplification"],
      },
      {
        requiredSkillId: undefined,
        requiredSkillIds: ["v2c_magus_acumen3", "v2c_inscriber_amplification"],
      },
      {
        requiredSkillId: undefined,
        requiredSkillIds: ["v2c_runecaster_circuit", "v2c_inscriber_amplification"],
      },
    ]);
    expect(V2_SKILLS.v2c_inscriber_amplification.passive).toMatchObject({
      inscriptionAmplification: true,
    });
    expect(V2_SKILLS.v2c_nightshade_eclipse.effects.map((e) => e.kind)).toEqual([
      "ambushDamage",
      "executeDamage",
    ]);
    expect(V2_SKILLS.v2c_saint_miracle.effects.map((e) => e.kind)).toEqual([
      "heal",
      "shield",
      "selfBuffPct",
    ]);
    expect(V2_SKILLS.v2c_plaguebringer_decay.passive?.poisonedEnemyDefReductionPct).toBe(12);
    expect(V2_SKILLS.v2c_dragonfist_rupture.effects.map((e) => e.kind)).toEqual([
      "damage",
      "damage",
      "damage",
      "damage",
      "enemyDebuff",
      "selfBuffPct",
    ]);
    expect(V2_SKILLS.v2c_dragonfist_rupture.effects[0]).toMatchObject({
      kind: "damage",
      pierceDamagePct: 10,
    });
    expect(V2_SKILLS.v2c_dragonfist_footwork.passive).toMatchObject({
      statPct: { str: 18 },
      evasionPct: 16,
      accuracyPct: 12,
    });
    expect(V2_SKILLS.v2c_adamantmonk_stance.effects).toEqual([
      { kind: "shield", pctMaxHp: 14, turns: 3 },
      { kind: "selfBuffPct", target: "damageReduction", pct: 10, turns: 3 },
    ]);
    expect(V2_SKILLS.v2c_adamantmonk_body.passive).toMatchObject({
      maxHpPct: 25,
      counterChancePct: 35,
    });
    expect(V2_SKILLS.v2c_immortal_lifestrike.effects[0]).toMatchObject({
      kind: "damage",
      scaling: "maxHp",
    });
    expect(V2_SKILLS.v2c_immortal_heart.passive).toMatchObject({
      maxHpPct: 30,
      damageTakenReductionPct: 6,
    });
    expect(V2_SKILLS.v2c_transcendent_mandala.effects[0]).toMatchObject({
      kind: "damage",
      scaling: "all",
    });
    expect(spCostOf(V2_SKILLS.v2c_transcendent_mandala)).toBe(8);
    expect(V2_SKILLS.v2c_transcendent_harmony.passive).toMatchObject({
      statPct: { str: 8, vit: 8, dex: 8, int: 8, spi: 8, luk: 8 },
      maxHpPct: 8,
      maxMpPct: 8,
    });
    expect(V2_SKILLS.v2c_bloodlord_brand.effects.map((e) => e.kind)).toEqual([
      "hpCostDamage",
      "executeDamage",
    ]);
    expect(V2_SKILLS.v2c_bloodlord_brand.effects[0]).toMatchObject({
      kind: "hpCostDamage",
      pctCurrentHp: 10,
      soakCurrentHpFloorPct: 50,
    });
    expect(V2_SKILLS.v2c_bloodlord_brand.effects[1]).toMatchObject({
      kind: "executeDamage",
      hpThresholdPct: 30,
    });
    expect(V2_SKILLS.v2c_bloodlord_martyrdom.passive).toMatchObject({
      maxHpPct: 20,
      lifestealPct: 2,
      damageTakenReductionPct: 8,
    });
    expect(V2_SKILLS.v2c_bloodlord_martyrdom.passive?.thornsDefPct).toBeUndefined();
    expect(
      V2_SKILLS.v2c_bloodlord_martyrdom.passive?.berserkAtkPctPerLostHpPct,
    ).toBeUndefined();
    expect(V2_SKILLS.v2c_calamitycaller_brand.effects).toEqual([
      { kind: "damage", statCoef: 1.62, baseFlat: 378, scaling: "magic" },
      { kind: "enemyDamageDown", pct: 14, turns: 3 },
      { kind: "enemySkillProcDown", pct: 18, turns: 3 },
    ]);
    expect(V2_SKILLS.v2c_calamitycaller_omen.passive).toMatchObject({
      enemyMagicVulnPctPerStack: 10,
      enemyMagicVulnApplyChancePct: 95,
    });
  });

  it("6차 직업 = 계열 컨셉을 확장한 액티브 + 패시브", () => {
    expect(skillsForJob("lawguardian")).toEqual([
      "v2c_lawguardian_inviolable",
      "v2c_lawguardian_domain",
    ]);
    expect(V2_SKILLS.v2c_lawguardian_inviolable).toMatchObject({
      name: "만법불침",
      category: "buff",
      fixedMpCost: 210,
      procChance: 100,
      learnCost: 12000,
      oncePerBattle: true,
      refreshTripleWards: true,
    });
    expect(V2_SKILLS.v2c_lawguardian_inviolable.effects).toEqual([
      { kind: "shield", pctMaxHp: 24, turns: 3 },
      { kind: "selfBuffPct", target: "damageReduction", pct: 18, turns: 3 },
    ]);
    expect(V2_SKILLS.v2c_lawguardian_domain).toMatchObject({
      name: "만법수호영역",
      category: "passive",
      exclusiveGroup: "triple_ward",
      exclusiveRank: 2,
      passive: { tripleWardRank: 2 },
    });
    expect(skillsForJob("fortressknight")).toEqual([
      "v2c_fortressknight_ram",
      "v2c_fortressknight_citadel",
    ]);
    expect(V2_SKILLS.v2c_fortressknight_ram.category).toBe("attack");
    expect(V2_SKILLS.v2c_fortressknight_ram.effects).toEqual([
      { kind: "damage", statCoef: 2.05, baseFlat: 450, scaling: "def" },
      { kind: "enemyDamageDown", pct: 15, turns: 2 },
    ]);
    expect(V2_SKILLS.v2c_fortressknight_ram.consumesFortressImpact).toBe(true);
    expect(V2_SKILLS.v2c_fortressknight_citadel.category).toBe("passive");
    expect(V2_SKILLS.v2c_fortressknight_citadel.passive).toMatchObject({
      defPct: 30,
      damageTakenReductionPct: 8,
      fortressImpactDamagePctPerStack: 20,
    });
    expect(skillsForJob("swordsaint")).toEqual([
      "v2c_swordsaint_flash",
      "v2c_swordsaint_transcendence",
      "v2c_swordsaint_armorinsight3",
    ]);
    expect(V2_SKILLS.v2c_swordsaint_flash.category).toBe("attack");
    expect(V2_SKILLS.v2c_swordsaint_flash.effects.map((e) => e.kind)).toEqual([
      "damage",
      "enemyDebuff",
      "enemyHealReduce",
      "enemyDelay",
    ]);
    expect(V2_SKILLS.v2c_swordsaint_flash.effects[0]).toMatchObject({
      kind: "damage",
      pierceDamagePct: 15,
    });
    expect(V2_SKILLS.v2c_swordsaint_transcendence.category).toBe("passive");
    expect(V2_SKILLS.v2c_swordsaint_transcendence.name).toBe("일검필살");
    expect(V2_SKILLS.v2c_swordsaint_transcendence.passive).toMatchObject({
      statPct: { str: 24 },
      skillCritDmgPct: 35,
      singleHitPhysicalSkillDamagePct: 30,
      accuracyPct: 15,
    });
    expect(
      V2_SKILLS.v2c_swordsaint_transcendence.passive,
    ).not.toHaveProperty("reflectDamageTakenReductionPct");
    expect(spCostOf(V2_SKILLS.v2c_swordsaint_transcendence)).toBe(13);
    expect(
      V2_SKILLS.v2c_swordsaint_transcendence.passive?.spdToAtkMaxPct,
    ).toBeUndefined();
    expect(skillsForJob("hegemon")).toEqual([
      "v2c_hegemon_annihilation",
      "v2c_hegemon_dominion",
    ]);
    expect(V2_SKILLS.v2c_hegemon_annihilation.name).toBe("멸왕일도");
    expect(V2_SKILLS.v2c_hegemon_annihilation.effects.map((e) => e.kind)).toEqual([
      "missingHpDamage",
    ]);
    expect(V2_SKILLS.v2c_hegemon_annihilation.effects[0]).toMatchObject({
      kind: "missingHpDamage",
      attackCoef: 2.2,
      statCoef: 2.64,
      missingHpCoef: 2,
    });
    expect(V2_SKILLS.v2c_hegemon_annihilation.oncePerBattle).toBe(true);
    expect(V2_SKILLS.v2c_hegemon_dominion.category).toBe("passive");
    expect(V2_SKILLS.v2c_hegemon_dominion.passive).toEqual({});
    expect(skillsForJob("archmage")).toEqual([
      "v2c_archmage_collapse",
      "v2c_archmage_theory",
      "v2c_archmage_magicdismantle3",
    ]);
    expect(V2_SKILLS.v2c_archmage_collapse.category).toBe("attack");
    expect(V2_SKILLS.v2c_archmage_collapse.effects).toEqual([
      expect.objectContaining({
        kind: "damage",
        scaling: "magic",
        attackCoef: 2.7,
        primaryStatCoef: 1.9,
        pierceDamagePct: 12,
      }),
      { kind: "enemyHealReduce", pct: 40, turns: 2 },
      { kind: "enemyDelay", pct: 35 },
    ]);
    expect(V2_SKILLS.v2c_archmage_theory.category).toBe("passive");
    expect(V2_SKILLS.v2c_archmage_theory.passive).toMatchObject({
      statPct: { int: 22 },
      magicSkillDamagePct: 16,
      maxHpPct: 20,
      damageTakenReductionPct: 8,
    });
    expect(V2_SKILLS.v2c_archmage_theory.passive).not.toHaveProperty(
      "reflectDamageTakenReductionPct",
    );
    expect(spCostOf(V2_SKILLS.v2c_archmage_theory)).toBe(15);
    expect(skillsForJob("primordialmage")).toEqual([
      "v2c_primordialmage_return",
      "v2c_primordialmage_resonance",
      "v2c_primordialmage_amplification",
    ]);
    expect(V2_SKILLS.v2c_primordialmage_return.name).toBe("태초회귀");
    expect(V2_SKILLS.v2c_primordialmage_return.category).toBe("attack");
    expect(V2_SKILLS.v2c_primordialmage_return.effects).toEqual([
      { kind: "damage", statCoef: 2.33, baseFlat: 618, scaling: "magic" },
      { kind: "enemyVuln", pct: 14, turns: 3 },
      { kind: "enemyDelay", pct: 30 },
    ]);
    expect(V2_SKILLS.v2c_primordialmage_return.castVariants).toHaveLength(12);
    expect(V2_SKILLS.v2c_primordialmage_return.castVariants?.[0].name).toBe(
      "개벽·오원소 회귀",
    );
    expect(V2_SKILLS.v2c_primordialmage_return.castVariants?.[0].effects[0]).toEqual({
      kind: "damage",
      statCoef: 3.04,
      baseFlat: 879,
      scaling: "magic",
    });
    expect(V2_SKILLS.v2c_primordialmage_return.equippedSynergies?.[0]).toMatchObject({
      requiredSkillId: "v2c_primordialmage_resonance",
    });
    expect(V2_SKILLS.v2c_primordialmage_return.equippedSynergies?.[1]).toMatchObject({
      requiredSkillIds: [
        "v2c_primordialmage_resonance",
        "v2c_elementallord_surge",
      ],
    });
    expect(V2_SKILLS.v2c_primordialmage_resonance.name).toBe("근원공명");
    expect(V2_SKILLS.v2c_primordialmage_resonance.category).toBe("passive");
    expect(V2_SKILLS.v2c_primordialmage_resonance.passive).toMatchObject({
      statPct: { int: 24, spi: 12 },
      magicSkillDamagePct: 16,
      maxMpPct: 20,
    });
    expect(V2_SKILLS.v2c_primordialmage_amplification).toMatchObject({
      name: "원초 증폭",
      category: "passive",
      tier: 3,
      learnCost: 12000,
      passive: { equipmentMagicSkillCritConversion: true },
    });
    expect(spCostOf(V2_SKILLS.v2c_primordialmage_amplification)).toBe(9);
    expect(
      aggregateEquippedPassives(["v2c_primordialmage_amplification"])
        .equipmentMagicSkillCritConversion,
    ).toBe(true);
    expect(
      aggregateEquippedPassives([]).equipmentMagicSkillCritConversion,
    ).toBe(false);
    expect(skillsForJob("savior")).toEqual([
      "v2c_savior_judgment",
      "v2c_savior_grace",
    ]);
    expect(V2_SKILLS.v2c_savior_judgment.category).toBe("attack");
    expect(V2_SKILLS.v2c_savior_judgment.mpCost).toBe(80);
    expect(V2_SKILLS.v2c_savior_judgment.effects).toEqual([
      { kind: "damage", statCoef: 1.33, baseFlat: 532, scaling: "spi" },
      { kind: "enemyVuln", pct: 16, turns: 3 },
    ]);
    expect(V2_SKILLS.v2c_savior_grace.category).toBe("passive");
    expect(V2_SKILLS.v2c_savior_grace.passive).toMatchObject({
      healPowerPct: 35,
      maxHpPct: 18,
      damageTakenReductionPct: 8,
    });
    expect(skillsForJob("doomprophet")).toEqual([
      "v2c_doomprophet_sentence",
      "v2c_doomprophet_revelation",
    ]);
    expect(V2_SKILLS.v2c_doomprophet_sentence.category).toBe("attack");
    expect(V2_SKILLS.v2c_doomprophet_sentence.effects.map((e) => e.kind)).toEqual([
      "damage",
      "enemyDotVuln",
      "stackPayoffDamage",
    ]);
    expect(V2_SKILLS.v2c_doomprophet_revelation.category).toBe("passive");
    expect(V2_SKILLS.v2c_doomprophet_revelation.passive).toMatchObject({
      enemyMagicVulnPctPerStack: 12,
      enemyMagicVulnApplyChancePct: 100,
    });
    expect(skillsForJob("heavenlybow")).toEqual([
      "v2c_heavenlybow_orbit",
      "v2c_heavenlybow_starpath",
    ]);
    expect(V2_SKILLS.v2c_heavenlybow_orbit.category).toBe("attack");
    expect(V2_SKILLS.v2c_heavenlybow_orbit.effects.map((e) => e.kind)).toEqual([
      "damage",
      "damage",
      "damage",
      "enemyVuln",
    ]);
    expect(V2_SKILLS.v2c_heavenlybow_orbit.effects[0]).toMatchObject({
      kind: "damage",
      scaling: "dex",
      pierceDamagePct: 22,
    });
    expect(V2_SKILLS.v2c_heavenlybow_orbit.effects[2]).toMatchObject({
      kind: "damage",
      scaling: "dex",
      pierceDamagePct: 34,
    });
    expect(V2_SKILLS.v2c_heavenlybow_starpath.category).toBe("passive");
    expect(V2_SKILLS.v2c_heavenlybow_starpath.passive).toMatchObject({
      statPct: { dex: 22, luk: 8 },
      accuracyPct: 30,
      critPct: 8,
      skillCritDmgPct: 30,
      spdToAtkMaxPct: 20,
    });
    expect(V2_SKILLS.v2c_heavenlybow_starpath.passive?.skillCritOverflow).toBeUndefined();
    expect(skillsForJob("blackmoon")).toEqual([
      "v2c_blackmoon_flurry",
      "v2c_blackmoon_dominion",
      "v2c_blackmoon_weakpoint3",
    ]);
    expect(V2_SKILLS.v2c_blackmoon_flurry.name).toBe("암월난무");
    expect(V2_SKILLS.v2c_blackmoon_flurry.category).toBe("attack");
    expect(V2_SKILLS.v2c_blackmoon_flurry.effects.map((e) => e.kind)).toEqual([
      "damage",
      "damage",
      "damage",
      "enemyAccuracyDown",
      "selfBuffPct",
    ]);
    expect(V2_SKILLS.v2c_blackmoon_flurry.effects[0]).toMatchObject({
      kind: "damage",
      scaling: "luk",
      pierceDamagePct: 12,
    });
    expect(V2_SKILLS.v2c_blackmoon_flurry.effects[1]).toMatchObject({
      kind: "damage",
      scaling: "luk",
      pierceDamagePct: 12,
    });
    expect(V2_SKILLS.v2c_blackmoon_flurry.effects[3]).toMatchObject({
      kind: "enemyAccuracyDown",
      pct: 28,
      turns: 3,
    });
    expect(V2_SKILLS.v2c_blackmoon_dominion.name).toBe("흑월지배");
    expect(V2_SKILLS.v2c_blackmoon_dominion.category).toBe("passive");
    expect(V2_SKILLS.v2c_blackmoon_dominion.passive).toMatchObject({
      statPct: { luk: 22, dex: 8 },
      evasionPct: 22,
      critDmgPct: 24,
      spdPerLukCoef: 0.75,
      atkPerLukCoef: 0.95,
      accuracyPct: 15,
      skillCritOverflow: true,
      skillCritAfterEvade: true,
    });
    expect(spCostOf(V2_SKILLS.v2c_blackmoon_dominion)).toBe(17);
    expect(skillsForJob("myriadvenom")).toEqual([
      "v2c_myriadvenom_mutation",
      "v2c_myriadvenom_body",
    ]);
    expect(V2_SKILLS.v2c_myriadvenom_mutation.name).toBe("만독개화");
    expect(V2_SKILLS.v2c_myriadvenom_mutation.category).toBe("attack");
    expect(V2_SKILLS.v2c_myriadvenom_mutation.effects.map((e) => e.kind)).toEqual([
      "dot",
      "enemyDotVuln",
      "stackPayoffDamage",
    ]);
    expect(V2_SKILLS.v2c_myriadvenom_mutation.effects[0]).toMatchObject({
      kind: "dot",
      tag: "poison",
      stacks: 6,
    });
    expect(V2_SKILLS.v2c_myriadvenom_body.name).toBe("만독지배");
    expect(V2_SKILLS.v2c_myriadvenom_body.category).toBe("passive");
    expect(V2_SKILLS.v2c_myriadvenom_body.passive).toMatchObject({
      poisonedEnemyDefReductionPct: 14,
      poisonDamagePct: 24.4,
      maxHpPct: 12,
      evasionPct: 12,
      critDmgPct: 15,
    });
    expect(skillsForJob("celestialdragon")).toEqual([
      "v2c_celestialdragon_combo",
      "v2c_celestialdragon_breath",
      "v2c_celestialdragon_formationbreak3",
    ]);
    expect(V2_SKILLS.v2c_celestialdragon_combo.category).toBe("attack");
    expect(V2_SKILLS.v2c_celestialdragon_combo.effects.map((e) => e.kind)).toEqual([
      "damage",
      "damage",
      "damage",
      "damage",
      "damage",
      "enemyVuln",
      "selfBuffPct",
      "enemyDelay",
    ]);
    expect(V2_SKILLS.v2c_celestialdragon_combo.effects[5]).toMatchObject({
      kind: "enemyVuln",
      pct: 20,
    });
    expect(V2_SKILLS.v2c_celestialdragon_combo.effects[0]).toMatchObject({
      kind: "damage",
      primaryStatCoef: 1.2,
    });
    expect(V2_SKILLS.v2c_celestialdragon_combo.effects[7]).toMatchObject({
      kind: "enemyDelay",
      pct: 40,
    });
    expect(V2_SKILLS.v2c_celestialdragon_breath.category).toBe("passive");
    expect(V2_SKILLS.v2c_celestialdragon_breath.passive).toMatchObject({
      statPct: { str: 22, dex: 10 },
      evasionPct: 20,
      accuracyPct: 18,
      comboFinisherBonusPct: 30,
    });
    expect(skillsForJob("vajraarhat")).toEqual([
      "v2c_vajraarhat_seal",
      "v2c_vajraarhat_body",
    ]);
    expect(V2_SKILLS.v2c_vajraarhat_seal.category).toBe("buff");
    expect(V2_SKILLS.v2c_vajraarhat_seal.effects).toEqual([
      { kind: "selfRegen", pctMaxHpPerTurn: 6, turns: 3 },
      { kind: "selfBuffPct", target: "damageReduction", pct: 14, turns: 3 },
      { kind: "selfBuffPct", target: "reflectDamage", pct: 45, turns: 3 },
    ]);
    expect(V2_SKILLS.v2c_vajraarhat_body.category).toBe("passive");
    expect(V2_SKILLS.v2c_vajraarhat_body.passive).toMatchObject({
      maxHpPct: 32,
      damageTakenReductionPct: 8,
      counterChancePct: 30,
      counterDamageUsesReflectBoost: true,
    });
    expect(
      aggregateEquippedPassives(["v2c_vajraarhat_body"])
        .counterDamageUsesReflectBoost,
    ).toBe(true);
    expect(
      aggregateEquippedPassives(["v2c_adamantmonk_body"])
        .counterDamageUsesReflectBoost,
    ).toBe(false);
    expect(
      aggregateEquippedPassives([
        "v2c_adamantmonk_body",
        "v2c_vajraarhat_body",
      ]).counterChancePct,
    ).toBe(54.5);
    expect(skillsForJob("eternal")).toEqual([
      "v2c_eternal_cycle",
      "v2c_eternal_body",
    ]);
    expect(V2_SKILLS.v2c_eternal_cycle.category).toBe("buff");
    expect(V2_SKILLS.v2c_eternal_cycle.effects).toEqual([
      { kind: "selfRegen", pctMaxHpPerTurn: 10, turns: 4 },
      { kind: "selfBuff", stat: "vit", pct: 18, turns: 4 },
    ]);
    expect(V2_SKILLS.v2c_eternal_body.category).toBe("passive");
    expect(V2_SKILLS.v2c_eternal_body.passive).toMatchObject({
      maxHpPct: 34,
      statPct: { vit: 12 },
      damageTakenReductionPct: 9,
    });
    expect(V2_SKILLS.v2c_eternal_body.passive?.counterChancePct).toBeUndefined();
    expect(V2_SKILLS.v2c_eternal_body.passive?.thornsDefPct).toBeUndefined();
    expect(skillsForJob("blooddemon")).toEqual([
      "v2c_blooddemon_reign",
      "v2c_blooddemon_immortalblood",
    ]);
    expect(V2_SKILLS.v2c_blooddemon_reign.effects).toEqual([
      {
        kind: "hpCostDamage",
        pctCurrentHp: 14,
        soakCurrentHpFloorPct: 50,
        statCoef: 1.76,
        baseFlatByTier: [409, 409, 409],
        soakRatio: 2.62,
      },
      {
        kind: "executeDamage",
        statCoef: 0.3,
        baseFlatByTier: [209, 209, 209],
        hpThresholdPct: 35,
        bonusMult: 2.3,
      },
      { kind: "healFromDamage", pct: 20, basis: "actual" },
    ]);
    expect(V2_SKILLS.v2c_blooddemon_immortalblood.passive).toMatchObject({
      maxHpPct: 28,
      lifestealPct: 4,
      damageTakenReductionPct: 9,
      defPct: 12,
    });
    expect(skillsForJob("absolute")).toEqual([
      "v2c_absolute_unity",
      "v2c_absolute_harmony",
    ]);
    expect(V2_SKILLS.v2c_absolute_unity.category).toBe("attack");
    expect(V2_SKILLS.v2c_absolute_unity.effects).toEqual([
      { kind: "damage", statCoef: 0.21, baseFlat: 456, scaling: "all" },
      { kind: "enemyVuln", pct: 14, turns: 3 },
      { kind: "selfHaste", pct: 25 },
    ]);
    expect(V2_SKILLS.v2c_absolute_harmony.category).toBe("passive");
    expect(V2_SKILLS.v2c_absolute_harmony.passive).toMatchObject({
      statPct: { str: 10, vit: 10, dex: 10, int: 10, spi: 10, luk: 10 },
      maxHpPct: 10,
      maxMpPct: 10,
    });
    expect(spCostOf(V2_SKILLS.v2c_absolute_unity)).toBe(8);
  });

  it("독 계보 SP 비용은 조건부 중독·부식 가치를 반영해 단계적으로 오른다", () => {
    const costs = (jobId: string) =>
      skillsForJob(jobId).map((id) => spCostOf(V2_SKILLS[id]));

    expect(costs("venomist")).toEqual([6, 4, 4]);
    expect(costs("venomancer")).toEqual([7, 4, 4]);
    expect(costs("venomlord")).toEqual([7, 4, 4]);
    expect(costs("plaguebringer")).toEqual([10, 6, 6]);
    expect(costs("myriadvenom")).toEqual([16, 15]);
  });

  it("권룡(sensei) = 권룡연파(연격+방깎+취약) + 근력 III(힘%) — 연격형 재설계", () => {
    // 무인 재설계(2026-06-22) — 옛 절정 킷(반격+철신)을 투승으로 이전, 권룡은 공격형(권룡연파+근력 III)으로.
    //   v2c_sensei_combo/ironbody id 유지(세이브 호환·내용만 교체).
    expect(skillsForJob("sensei")).toEqual([
      "v2c_sensei_combo",
      "v2c_sensei_ironbody",
      "v2c_sensei_formationbreak",
    ]);
    expect(V2_SKILLS.v2c_sensei_combo.category).toBe("attack");
    expect(V2_SKILLS.v2c_sensei_combo.effects.map((e) => e.kind)).toEqual([
      "damage",
      "damage",
      "damage",
      "enemyDebuff",
      "enemyVuln",
    ]);
    expect(V2_SKILLS.v2c_sensei_ironbody.category).toBe("passive");
    expect(V2_SKILLS.v2c_sensei_ironbody.passive?.statPct?.str).toBe(20);
  });

  it("투승(battlemonk) = 반격 + 철신(둘 다 패시브·옛 절정 킷 상속)", () => {
    // 권룡이 공격형이 되며 옛 절정 탱 킷(반격+철신)이 무승 계보 정점 투승으로 이동(신규 전용 id).
    expect(skillsForJob("battlemonk")).toEqual([
      "v2c_battlemonk_counter",
      "v2c_battlemonk_ironbody",
    ]);
    expect(V2_SKILLS.v2c_battlemonk_counter.category).toBe("passive");
    expect(V2_SKILLS.v2c_battlemonk_counter.passive?.counterChancePct).toBe(30);
    expect(V2_SKILLS.v2c_battlemonk_ironbody.passive?.maxHpPct).toBe(20);
  });

  it("신규 하이브리드 = 혈성기사/암흑사제 킷", () => {
    expect(skillsForJob("bloodtemplar")).toEqual([
      "v2c_bloodtemplar_stigma",
      "v2c_bloodtemplar_martyr",
    ]);
    expect(V2_SKILLS.v2c_bloodtemplar_stigma.effects[0]).toMatchObject({
      kind: "hpCostDamage",
      pctCurrentHp: 8,
      soakCurrentHpFloorPct: 50,
    });
    expect(V2_SKILLS.v2c_bloodtemplar_stigma.effects.map((e) => e.kind)).toEqual([
      "hpCostDamage",
      "enemyDamageDown",
      "shield",
    ]);
    expect(V2_SKILLS.v2c_bloodtemplar_martyr.passive).toMatchObject({
      maxHpPct: 8,
      damageTakenReductionPct: 3,
    });

    expect(skillsForJob("darkpriest")).toEqual([
      "v2c_darkpriest_reap",
      "v2c_darkpriest_blessing",
    ]);
    expect(V2_SKILLS.v2c_darkpriest_reap.effects[0]).toMatchObject({
      kind: "damage",
      scaling: "luk",
    });
    expect(V2_SKILLS.v2c_darkpriest_reap.painRitual).toBe("prayer");
    expect(V2_SKILLS.v2c_darkpriest_reap.effects.some(e => e.kind === "healFromDamage" || e.kind === "executeDamage")).toBe(false);
    expect(V2_SKILLS.v2c_darkpriest_blessing.passive).toEqual({});
  });

  it("모험가(none) = 착용형 패시브 2종, 없는 jobId = 빈 배열", () => {
    expect(skillsForJob("none")).toEqual([
      "v2c_none_toughness",
      "v2c_none_diligence",
    ]);
    expect(skillsForJob("nope")).toEqual([]);
  });

  it("모험가 패시브 — 강인함 HP+10%, 수련 숙달+1(착용 시)", () => {
    expect(V2_SKILLS.v2c_none_toughness.passive?.maxHpPct).toBe(10);
    expect(V2_SKILLS.v2c_none_diligence.passive?.profPerKillBonus).toBe(1);
    // 착용 패시브 숙달 보너스 합산 — 수련 장착 시 +1, 미장착/타 패시브 0.
    expect(equippedProfPerKillBonus(["v2c_none_diligence"])).toBe(1);
    expect(equippedProfPerKillBonus([])).toBe(0);
    expect(equippedProfPerKillBonus(["v2c_none_toughness"])).toBe(0);
    // 수련은 SP 슬롯 차지(spCost>0).
    expect(spCostOf(V2_SKILLS.v2c_none_diligence)).toBeGreaterThan(0);
  });
});

describe("직업 킷 — 액티브 스킬", () => {
  it("철포 = 받피감 버프(수도승·selfBuffPct damageReduction)", () => {
    const eff = V2_SKILLS.v2c_monk_palm.effects[0];
    expect(eff).toMatchObject({
      kind: "selfBuffPct",
      target: "damageReduction",
    });
  });

  it("하급 권법 = 단일 딜(견습 무인·옛 철포 자리)", () => {
    const eff = V2_SKILLS.v2c_martial_steelguard.effects[0];
    expect(eff).toMatchObject({ kind: "damage" });
  });

  it("마력탄 = MP를 쓰지 않는 100% 발동 마법 기본타", () => {
    const s = V2_SKILLS.v2c_mage_boltcast;
    expect(s.mpCost).toBe(0);
    expect(s.fixedMpCost).toBeUndefined();
    expect(s.procChance).toBe(100);
    expect(s.effects[0]).toMatchObject({
      kind: "damage",
      scaling: "magic",
      statCoef: 0.75,
      baseFlat: 98,
    });
  });

  it("독침 = 정액 + HP비례 중독", () => {
    const dot = V2_SKILLS.v2c_rogue_poison.effects.find((e) => e.kind === "dot");
    expect(dot).toBeTruthy();
    if (dot && dot.kind === "dot") {
      expect(dot.flatPerStack).toBeGreaterThan(0);
      expect(dot.pctMaxHpPerStack).toBeGreaterThan(0);
    }
  });
});

describe("패시브 스킬 (학습+SP 슬롯해야 효과)", () => {
  it("기본 패시브 스킬 = category passive + 효과(근력/강건/총명/예기)", () => {
    expect(V2_SKILLS.v2c_warrior_might.category).toBe("passive");
    expect(V2_SKILLS.v2c_warrior_might.passive).toEqual({ statPct: { str: 10 } }); // 힘 +10%(flat→% 변경)
    expect(V2_SKILLS.v2c_martial_fortitude.passive).toEqual({ statPct: { vit: 10 } }); // 활력 +10%(flat→% 변경)
    expect(V2_SKILLS.v2c_mage_acumen.passive).toEqual({ statPct: { int: 10 } }); // 지능 +10%(flat→% 변경)
    expect(V2_SKILLS.v2c_rogue_finesse.passive?.atkPerDexCoef).toBeGreaterThan(0);
  });

  it("패시브 스킬도 SP 코스트 양수(액티브와 예산 경쟁)", () => {
    expect(spCostOf(V2_SKILLS.v2c_warrior_might)).toBeGreaterThan(0);
    expect(spCostOf(V2_SKILLS.v2c_rogue_finesse)).toBeGreaterThan(0);
  });

  it("aggregateEquippedPassives — 장착 패시브 합산(statPct + atkPerDexCoef)", () => {
    const agg = aggregateEquippedPassives([
      "v2c_martial_fortitude", // statPct vit+10%
      "v2c_rogue_finesse", // atkPerDexCoef
      "v2c_warrior_strike", // 액티브 → 무시
    ]);
    expect(agg.statPct).toEqual({ vit: 10 });
    expect(agg.atkPerDexCoef).toBeGreaterThan(0);
  });

  it("aggregateEquippedPassives — 2차 마법사의 마나 실드만 장벽을 활성화한다", () => {
    expect(
      aggregateEquippedPassives(["v2c_caster_acumen"]).magicBarrier,
    ).toBe(true);
    expect(aggregateEquippedPassives(["v2c_mage_acumen"]).magicBarrier).toBe(
      false,
    );
    expect(aggregateEquippedPassives([]).magicBarrier).toBe(false);
  });

  it("aggregateEquippedPassives — % 패시브(statPct/maxHpPct/healPowerPct) 합산", () => {
    const agg = aggregateEquippedPassives([
      "v2c_martial_fortitude", // statPct vit+10%
      "v2c_squire_might", // statPct str+15
      "v2c_battlemonk_ironbody", // maxHpPct 20 (철신 — 투승, 옛 절정서 상속)
      "v2c_acolyte_mana", // healPowerPct 20 (회복강화 — SPI PR-4, 옛 maxMpPct 리스킨)
    ]);
    expect(agg.statPct).toEqual({ vit: 10, str: 15 }); // % 스탯 누적
    expect(agg.maxHpPct).toBe(20);
    expect(agg.healPowerPct).toBe(20);
    expect(agg.maxMpPct).toBe(0); // 리스킨 후 maxMpPct 패시브는 카탈로그에 없음
  });

  it("aggregateEquippedPassives — 다양성 효과(치명/치명피해/회피/방어%/부식/마법취약/마방) 합산", () => {
    // 명중(accuracyPct) 축은 신궁 "매의 눈"(tier4)으로, 흡혈(lifesteal)은 보류(무인 재설계 2026-06-22)라
    //   이 케이스엔 미포함. 회피 원천 = 권사 보법(v2c_boxer_fortitude, evasionPct 8).
    const agg = aggregateEquippedPassives([
      "v2c_assassin_fortune", // critPct 8
      "v2c_shadow_lethality3", // critDmgPct 25 (크리축 3차)
      "v2c_boxer_fortitude", // evasionPct 8 (보법)
      "v2c_guardian_bulwark3", // defPct 20 (방벽·순수 방어)
      "v2c_venomist_corrosion", // poisonedEnemyDefReductionPct 6 (중독 적 방어 약화)
      "v2c_shaman_omen3", // enemyMagicVulnPctPerStack 5
      "v2c_warder_ward", // magicDefPct 15 + 초반 마법 피해 감소
    ]);
    expect(agg.critPct).toBe(8);
    expect(agg.critDmgPct).toBe(25);
    expect(agg.evasionPct).toBe(8);
    expect(agg.defPct).toBe(20);
    expect(agg.poisonedEnemyDefReductionPct).toBeCloseTo(6);
    expect(agg.berserkAtkPctPerLostHpPct).toBe(0);
    expect(agg.enemyMagicVulnPctPerStack).toBe(5);
    expect(agg.enemyMagicVulnApplyChancePct).toBe(70);
    expect(agg.magicDefPct).toBe(15);
    expect(agg.openingMagicDamageReductionPct).toBe(10);
    expect(agg.openingMagicDamageReductionPhases).toBe(3);
    // 2차 계보 시작 패시브 두 개만 행운을 제공한다.
    expect(agg.statPct).toEqual({ luk: 20 });
  });

  it("aggregateEquippedPassives — 광기 계열이 중첩된 손상 입력도 최고 단계 하나만 적용한다", () => {
    const agg = aggregateEquippedPassives([
      "v2c_berserker_madness3",
      "v2c_warlord_slaughter",
      "v2c_overlord_throne",
      "v2c_hegemon_dominion",
    ]);

    expect(agg.berserkAtkPctPerLostHpPct).toBe(0);
    expect(agg.critDmgPct).toBe(0);
    expect(agg.maxHpPct).toBe(0);
    expect(agg).not.toHaveProperty("reflectDamageTakenReductionPct");
  });

  it("aggregateEquippedPassives — 대마도 이론은 INT%와 마법 스킬 피해를 합산한다", () => {
    const agg = aggregateEquippedPassives(["v2c_archmage_theory"]);
    expect(agg.statPct).toEqual({ int: 22 });
    expect(agg.magicSkillDamagePct).toBe(16);
    expect(agg.maxHpPct).toBe(20);
    expect(agg.damageTakenReductionPct).toBe(8);
  });

  it("aggregateEquippedPassives — 천룡의 호흡이 절초 보너스를 합산", () => {
    expect(
      aggregateEquippedPassives(["v2c_celestialdragon_breath"])
        .comboFinisherBonusPct,
    ).toBe(30);
    expect(aggregateEquippedPassives([]).comboFinisherBonusPct).toBe(0);
  });

  it("수호자(warden) 킷 — 수호의 도발 + 충격 방벽", () => {
    expect(skillsForJob("warden")).toEqual([
      "v2c_warden_aegis",
      "v2c_warden_thorns",
    ]);
    expect(V2_SKILLS.v2c_warden_aegis.effects).toEqual([]);
    expect(V2_SKILLS.v2c_warden_aegis.provokeImmediateBasicAttacks).toBe(2);
    expect(V2_SKILLS.v2c_warden_thorns.name).toBe("충격 방벽");
    expect(V2_SKILLS.v2c_warden_thorns.passive).toMatchObject({
      fortressImpactOnHit: true,
      fortressImpactDamagePctPerStack: 15,
    });
    expect(V2_SKILLS.v2c_warden_thorns.passive?.thornsDefPct).toBeUndefined();
    expect(aggregateEquippedPassives(["v2c_warden_thorns"])).toMatchObject({
      thornsDefPct: 0,
      fortressImpactOnHit: true,
      fortressImpactDamagePctPerStack: 15,
    });
    expect(
      aggregateEquippedPassives(["v2c_guardian_bulwark3"]).thornsDefPct,
    ).toBe(0);
  });

  it("적중도 공격력 전환은 직업 상시 효과나 기존 조준이 아니라 새 명궁 패시브에 속한다", () => {
    expect(Object.keys(V2_JOB_PASSIVES)).toHaveLength(0);
    expect(jobPassive("marksman")).toEqual({});
    expect(V2_SKILLS.v2c_marksman_aim.passive?.accuracyToAtkCoef).toBeUndefined();
    expect(V2_SKILLS.v2c_marksman_insight.passive?.accuracyToAtkCoef).toBe(0.45);
  });
});
