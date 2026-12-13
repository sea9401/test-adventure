// 검성 계열 7차 결정적 밸런스 시뮬레이션.
// 실행: NODE_PATH=./scripts/server-only-stub NEXT_PUBLIC_V2_CORE_LOOP_V2=true NEXT_PUBLIC_V2_SKILL_PROC_IN_PATTERN=true node --import tsx scripts/sim-v2-tier7-sword-line.ts

import {
  V2_ATB_SKILLS,
  V2_SKILL_PROC_IN_PATTERN,
} from "../src/adventure/data/v2/coreLoopConfig";
import type { Monster } from "../src/adventure/data/monsters/types";
import type { V2StatKey } from "../src/adventure/data/v2/v2StatKeys";
import { V2_JOB_CATALOG } from "../src/adventure/data/v2/v2JobCatalog";
import { V2_SKILLS_BY_JOB } from "../src/adventure/data/v2/v2SkillsByJob";
import { V2_STAT_POINTS_PER_LEVEL } from "../src/adventure/data/v2/v2Stats";
import {
  aggregateEquippedPassives,
  spCostOf,
  V2_SKILLS,
  emptyV2SkillsState,
  type V2SkillId,
  type V2SkillsState,
} from "../src/adventure/data/v2/v2Skills";
import type {
  BattleLogEntry,
  PlayerCombat,
} from "../src/adventure/v2/combat/engine";
import { resolveBattleAtb } from "../src/adventure/v2/combat/engine.atb";
import { resolveBattlePvPAtb } from "../src/adventure/v2/combat/engine.pvp-atb";
import { derivePlayerCombatV2Pure } from "../src/lib/server/derivePlayerCombatV2";

export type Tier7SwordLineBuildId =
  | "swordsaint-core"
  | "blackmoon-core"
  | "hegemon-core"
  | "shadow-prerequisite"
  | "shadowblade-core"
  | "shadowblade-inherited"
  | "shadowblade-full"
  | "ruin-prerequisite"
  | "ruinblade-core"
  | "ruinblade-inherited"
  | "ruinblade-full"
  | "heavenlybow-core"
  | "celestialdragon-core"
  | "sky-prerequisite"
  | "skyascendant-core"
  | "skyascendant-inherited"
  | "skyascendant-full"
  | "sky-inherited-actives";

export type Tier7SwordLineDistribution = {
  samples: number[];
  mean: number;
  median: number;
  p10: number;
  p90: number;
  maxSingleHit: number;
  firstActionMean?: number;
  firstActionKoRate?: number;
};

export type Tier7SwordLineCaseReport = {
  id: Tier7SwordLineBuildId;
  label: string;
  pveShort: Tier7SwordLineDistribution;
  pveLong: Tier7SwordLineDistribution;
  pveLow: Tier7SwordLineDistribution;
  pvp: Tier7SwordLineDistribution;
};

export type Tier7SwordLineBalanceReport = {
  seedBase: number;
  seeds: number;
  cases: Tier7SwordLineCaseReport[];
  ratios: {
    shadowCoreToSwordsaint: number;
    ruinCoreToSwordsaint: number;
    ruinCoreLowToSwordsaint: number;
    shadowInheritedToSwordsaint: number;
    ruinInheritedToSwordsaint: number;
    longTier7Gap: number;
    tier7IdentityGap: number;
  };
  identity: {
    shadowMaxSingleHit: number;
    ruinMaxSingleHit: number;
  };
};

type BuildDefinition = {
  id: Tier7SwordLineBuildId;
  label: string;
  jobId:
    | "swordsaint"
    | "blackmoon"
    | "hegemon"
    | "shadowblade"
    | "ruinblade"
    | "heavenlybow"
    | "celestialdragon"
    | "skyascendant";
  main: "str" | "luk" | "dex";
  skills: readonly V2SkillId[];
};

const LEVEL = 100;
const DEFAULT_SEEDS = 200;
const DEFAULT_SEED_BASE = 20_260_829;
const PVP_FIRST_ACTION_KO_HP = 10_000;
// 속도 곡선과 무관하게 7차 직업 패키지만 비교하도록 기존 80틱 표본 밀도를 유지한다.
const BALANCE_SAMPLE_SPD = 139;

const BUILDS: readonly BuildDefinition[] = [
  {
    id: "swordsaint-core",
    label: "검성 고유 33 SP",
    jobId: "swordsaint",
    main: "str",
    skills: V2_SKILLS_BY_JOB.swordsaint,
  },
  {
    id: "blackmoon-core",
    label: "흑월 고유 36 SP",
    jobId: "blackmoon",
    main: "luk",
    skills: V2_SKILLS_BY_JOB.blackmoon,
  },
  {
    id: "hegemon-core",
    label: "패황 고유",
    jobId: "hegemon",
    main: "str",
    skills: V2_SKILLS_BY_JOB.hegemon,
  },
  {
    id: "shadow-prerequisite",
    label: "검성+흑월 전체 69 SP",
    jobId: "shadowblade",
    main: "luk",
    skills: [
      ...V2_SKILLS_BY_JOB.swordsaint,
      ...V2_SKILLS_BY_JOB.blackmoon,
    ],
  },
  {
    id: "shadowblade-core",
    label: "무영검신 고유 46 SP",
    jobId: "shadowblade",
    main: "luk",
    skills: V2_SKILLS_BY_JOB.shadowblade,
  },
  {
    id: "shadowblade-inherited",
    label: "무영검신 계승 68 SP",
    jobId: "shadowblade",
    main: "luk",
    skills: [
      ...V2_SKILLS_BY_JOB.shadowblade,
      ...V2_SKILLS_BY_JOB.swordsaint.slice(1),
    ],
  },
  {
    id: "shadowblade-full",
    label: "무영검신 전체 계승 115 SP",
    jobId: "shadowblade",
    main: "luk",
    skills: [
      ...V2_SKILLS_BY_JOB.shadowblade,
      ...V2_SKILLS_BY_JOB.swordsaint,
      ...V2_SKILLS_BY_JOB.blackmoon,
    ],
  },
  {
    id: "ruin-prerequisite",
    label: "검성+패황 전체",
    jobId: "ruinblade",
    main: "str",
    skills: [
      ...V2_SKILLS_BY_JOB.swordsaint,
      ...V2_SKILLS_BY_JOB.hegemon,
    ],
  },
  {
    id: "ruinblade-core",
    label: "멸검제 고유 46 SP",
    jobId: "ruinblade",
    main: "str",
    skills: V2_SKILLS_BY_JOB.ruinblade,
  },
  {
    id: "ruinblade-inherited",
    label: "멸검제 계승 68 SP",
    jobId: "ruinblade",
    main: "str",
    skills: [
      ...V2_SKILLS_BY_JOB.ruinblade,
      ...V2_SKILLS_BY_JOB.swordsaint.slice(1),
    ],
  },
  {
    id: "ruinblade-full",
    label: "멸검제 전체 계승",
    jobId: "ruinblade",
    main: "str",
    skills: [
      ...V2_SKILLS_BY_JOB.ruinblade,
      ...V2_SKILLS_BY_JOB.swordsaint,
      ...V2_SKILLS_BY_JOB.hegemon,
    ],
  },
  {
    id: "heavenlybow-core",
    label: "천궁 고유 24 SP",
    jobId: "heavenlybow",
    main: "dex",
    skills: V2_SKILLS_BY_JOB.heavenlybow,
  },
  {
    id: "celestialdragon-core",
    label: "천룡권성 고유 29 SP",
    jobId: "celestialdragon",
    // 천룡난무는 힘 기반이다. 민첩 빌드로 비교하면 비천무신의 상대 성능을 과대평가한다.
    main: "str",
    skills: V2_SKILLS_BY_JOB.celestialdragon,
  },
  {
    id: "sky-prerequisite",
    label: "천궁+천룡권성 전체 53 SP",
    jobId: "skyascendant",
    main: "dex",
    skills: [
      ...V2_SKILLS_BY_JOB.heavenlybow,
      ...V2_SKILLS_BY_JOB.celestialdragon,
    ],
  },
  {
    id: "skyascendant-core",
    label: "비천무신 고유 42 SP",
    jobId: "skyascendant",
    main: "dex",
    skills: V2_SKILLS_BY_JOB.skyascendant,
  },
  {
    id: "skyascendant-inherited",
    label: "비천무신 계승 71 SP",
    jobId: "skyascendant",
    main: "dex",
    skills: [
      ...V2_SKILLS_BY_JOB.skyascendant,
      ...V2_SKILLS_BY_JOB.celestialdragon,
    ],
  },
  {
    id: "skyascendant-full",
    label: "비천무신 전체 계승 95 SP",
    jobId: "skyascendant",
    main: "dex",
    skills: [
      ...V2_SKILLS_BY_JOB.skyascendant,
      ...V2_SKILLS_BY_JOB.heavenlybow,
      ...V2_SKILLS_BY_JOB.celestialdragon,
    ],
  },
] as const;

const DUMMY: Monster = {
  name: "결정적 측정 허수아비",
  tags: ["golem"],
  hp: 1_000_000_000,
  atk: 0,
  def: 60,
  magicDef: 60,
  spd: 30,
  directActionSpd: true,
  exp: 0,
};

function allocatedStats(main: "str" | "luk" | "dex"): Record<V2StatKey, number> {
  const total = (LEVEL - 1) * V2_STAT_POINTS_PER_LEVEL;
  const stats: Record<V2StatKey, number> = {
    str: 0,
    dex: 0,
    vit: 0,
    int: 0,
    spi: 0,
    luk: 0,
  };
  stats[main] = Math.round(total * 0.6);
  if (main === "str") {
    stats.vit = Math.round(total * 0.3);
    stats.luk = total - stats.str - stats.vit;
  } else if (main === "luk") {
    stats.dex = Math.round(total * 0.3);
    stats.vit = total - stats.luk - stats.dex;
  } else {
    stats.str = Math.round(total * 0.3);
    stats.vit = total - stats.dex - stats.str;
  }
  return stats;
}

function skillState(skills: readonly V2SkillId[]): V2SkillsState {
  return {
    ...emptyV2SkillsState(),
    learned: [...skills],
    equipped: [...skills],
  };
}

function buildPlayer(build: BuildDefinition): PlayerCombat {
  const passive = aggregateEquippedPassives(build.skills);
  const jobBonus: Partial<Record<V2StatKey, number>> = {
    ...passive.stat,
  };
  for (const [key, value] of Object.entries(
    V2_JOB_CATALOG[build.jobId].jobBonus ?? {},
  )) {
    const stat = key as V2StatKey;
    jobBonus[stat] = (jobBonus[stat] ?? 0) + (value ?? 0);
  }
  const derived = derivePlayerCombatV2Pure({
    level: LEVEL,
    allocatedStats: allocatedStats(build.main),
    v2Equipped: {},
    playerClass: "warrior",
    classTier: 1,
    jobBonus,
    statPct: passive.statPct,
    maxHpPct: passive.maxHpPct,
    maxMpPct: passive.maxMpPct,
    atkPerDexCoef: passive.atkPerDexCoef,
    atkPerLukCoef: passive.atkPerLukCoef,
    passiveCritPct: passive.critPct,
    passiveCritDmgPct: passive.critDmgPct,
    passiveEvasionPct: passive.evasionPct,
    passiveLifestealPct: passive.lifestealPct,
    passiveCounterChancePct: passive.counterChancePct,
    passiveCounterDamageUsesReflectBoost:
      passive.counterDamageUsesReflectBoost,
    passiveDefPct: passive.defPct,
    passiveThornsDefPct: passive.thornsDefPct,
    passiveAccuracyPct: passive.accuracyPct,
    passiveHealPowerPct: passive.healPowerPct,
    passiveDamageTakenReductionPct: passive.damageTakenReductionPct,
    passiveStatusDamageReductionPct: passive.statusDamageReductionPct,
    passiveBleedPhysicalSkillDamagePctPerStack:
      passive.bleedPhysicalSkillDamagePctPerStack,
    passiveMagicDefPct: passive.magicDefPct,
    passiveOpeningMagicDamageReductionPct:
      passive.openingMagicDamageReductionPct,
    passiveOpeningMagicDamageReductionPhases:
      passive.openingMagicDamageReductionPhases,
    passivePoisonedEnemyDefReductionPct:
      passive.poisonedEnemyDefReductionPct,
    passiveBerserkAtkPctPerLostHpPct: passive.berserkAtkPctPerLostHpPct,
    passiveEnemyMagicVulnPctPerStack:
      passive.enemyMagicVulnPctPerStack,
    passiveEnemyMagicVulnApplyChancePct:
      passive.enemyMagicVulnApplyChancePct,
    passiveMagicSkillDamagePct: passive.magicSkillDamagePct,
    passiveSingleHitPhysicalSkillDamagePct:
      passive.singleHitPhysicalSkillDamagePct,
    passiveSpdToAtkMaxPct: passive.spdToAtkMaxPct,
    passiveSpdPerLukCoef: passive.spdPerLukCoef,
    passiveSkillCritOverflow: passive.skillCritOverflow,
    passiveSkillCritDmgPct: passive.skillCritDmgPct,
    passiveSkillCritAfterEvade: passive.skillCritAfterEvade,
    passiveComboFinisherBonusPct: passive.comboFinisherBonusPct,
    hp: undefined,
  });
  return {
    ...derived.player,
    hp: derived.maxHp,
    maxMp: 100_000,
    mp: 100_000,
    // 직업별 속도 차이를 제거한다. 새 행동률 곡선에서 표본 속도는 80틱이다.
    spd: BALANCE_SAMPLE_SPD,
    characterElement: "neutral",
  };
}

function mulberry32(seed: number): () => number {
  let value = seed >>> 0;
  return () => {
    value = (value + 0x6d2b79f5) >>> 0;
    let mixed = value;
    mixed = Math.imul(mixed ^ (mixed >>> 15), mixed | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4_294_967_296;
  };
}

function stringHash(value: string): number {
  let hash = 2_166_136_261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16_777_619);
  }
  return hash >>> 0;
}

function withSeed<T>(seed: number, run: () => T): T {
  const original = Math.random;
  Math.random = mulberry32(seed);
  try {
    return run();
  } finally {
    Math.random = original;
  }
}

function damageValues(log: readonly BattleLogEntry[], side?: "p1"): number[] {
  const values: number[] = [];
  for (const entry of log) {
    if (side && entry.side !== side) continue;
    if (entry.kind === "hp_bar" || entry.kind === "turn_marker") continue;
    for (const match of entry.text.matchAll(/([0-9][0-9,]*) (?:추가 )?피해/g)) {
      values.push(Number(match[1].replaceAll(",", "")));
    }
  }
  return values;
}

function distribution(
  samples: number[],
  hits: number[],
  firstActions?: number[],
): Tier7SwordLineDistribution {
  const sorted = [...samples].sort((a, b) => a - b);
  const quantile = (ratio: number) =>
    sorted[Math.floor((sorted.length - 1) * ratio)] ?? 0;
  const mean = samples.reduce((sum, value) => sum + value, 0) / samples.length;
  const result: Tier7SwordLineDistribution = {
    samples,
    mean,
    median: quantile(0.5),
    p10: quantile(0.1),
    p90: quantile(0.9),
    maxSingleHit: Math.max(0, ...hits),
  };
  if (firstActions) {
    result.firstActionMean =
      firstActions.reduce((sum, value) => sum + value, 0) /
      firstActions.length;
    result.firstActionKoRate =
      firstActions.filter((value) => value >= PVP_FIRST_ACTION_KO_HP).length /
      firstActions.length;
  }
  return result;
}

function runPve(
  build: BuildDefinition,
  seeds: number,
  seedBase: number,
  scenario: "short" | "long" | "low",
  targetDef = DUMMY.def,
): Tier7SwordLineDistribution {
  const samples: number[] = [];
  const hits: number[] = [];
  const maxTurns = scenario === "short" ? 12 : 80;
  for (let index = 0; index < seeds; index += 1) {
    const player = buildPlayer(build);
    if (scenario === "low") player.hp = Math.floor(player.maxHp * 0.35);
    const result = withSeed(
      (seedBase + index + stringHash(`pve:${scenario}`)) >>> 0,
      () =>
        resolveBattleAtb(player, { ...DUMMY, def: targetDef }, build.label, {
          pickAction: () => ({ kind: "attack" }),
          potions: {},
          v2Skills: skillState(build.skills),
          forceAtbSkills: true,
          maxTurns,
          tickCap: REFERENCE_TICK_WINDOW,
        }),
    );
    samples.push(DUMMY.hp - result.finalState.enemyHp);
    hits.push(...damageValues(result.finalState.log));
  }
  return distribution(samples, hits);
}

// 세트 비교 기준 구간. 허용 범위(장기전·PvP 비율)는 3,000틱 구간으로 잰 값에 맞춰 정했으므로, 실제 전투 상한이
// 6,000틱으로 오른 뒤(2026-12-13)에도 이 시뮬은 같은 구간으로 잰다. 6,000틱 구간의 값은
// docs/content-modification-records/2026-12-13-battle-tick-cap-6000.md에 적어 두었다.
const REFERENCE_TICK_WINDOW = 3_000;

function runPvp(
  build: BuildDefinition,
  seeds: number,
  seedBase: number,
  targetDef?: number,
): Tier7SwordLineDistribution {
  const samples: number[] = [];
  const hits: number[] = [];
  const firstActions: number[] = [];
  for (let index = 0; index < seeds; index += 1) {
    const player = buildPlayer(build);
    const defender: PlayerCombat = {
      ...buildPlayer(BUILDS[0]),
      hp: DUMMY.hp,
      maxHp: DUMMY.hp,
      atk: 0,
      ...(targetDef == null ? {} : { def: targetDef }),
      spd: BALANCE_SAMPLE_SPD,
    };
    const result = withSeed(
      (seedBase + index + stringHash("pvp")) >>> 0,
      () =>
        resolveBattlePvPAtb(player, defender, build.label, "동일 방어 표본", {
          pickAction: () => ({ kind: "attack" }),
          potions: { p1: {}, p2: {} },
          initiativeRoll: 0,
          v2Skills: {
            p1: skillState(build.skills),
            p2: emptyV2SkillsState(),
          },
          tickCap: REFERENCE_TICK_WINDOW,
        }),
    );
    samples.push(defender.maxHp - result.finalState.p2.hp);
    const playerHits = damageValues(result.finalState.log, "p1");
    hits.push(...playerHits);
    const firstTick = result.finalState.log.find(
      (entry) => entry.side === "p1" && entry.t != null,
    )?.t;
    firstActions.push(
      firstTick == null
        ? 0
        : damageValues(
            result.finalState.log.filter(
              (entry) => entry.side === "p1" && entry.t === firstTick,
            ),
            "p1",
          ).reduce((sum, value) => sum + value, 0),
    );
  }
  return distribution(samples, hits, firstActions);
}

function ratio(value: number, baseline: number): number {
  return baseline > 0 ? value / baseline : 0;
}

export function runTier7SwordLineBalance(options?: {
  seeds?: number;
  seedBase?: number;
}): Tier7SwordLineBalanceReport {
  if (!V2_ATB_SKILLS || !V2_SKILL_PROC_IN_PATTERN) {
    throw new Error(
      "7차 검성 계열 시뮬레이션은 NEXT_PUBLIC_V2_CORE_LOOP_V2=true와 NEXT_PUBLIC_V2_SKILL_PROC_IN_PATTERN=true가 필요합니다.",
    );
  }
  const seeds = Math.max(1, Math.floor(options?.seeds ?? DEFAULT_SEEDS));
  const seedBase = Math.floor(options?.seedBase ?? DEFAULT_SEED_BASE);
  const cases = BUILDS.map((build) => ({
    id: build.id,
    label: build.label,
    pveShort: runPve(build, seeds, seedBase, "short"),
    pveLong: runPve(build, seeds, seedBase, "long"),
    pveLow: runPve(build, seeds, seedBase, "low"),
    pvp: runPvp(build, seeds, seedBase),
  }));
  const byId = Object.fromEntries(cases.map((entry) => [entry.id, entry])) as Record<
    Tier7SwordLineBuildId,
    Tier7SwordLineCaseReport
  >;
  const baseline = byId["swordsaint-core"].pveLong.mean;
  const lowBaseline = byId["swordsaint-core"].pveLow.mean;
  const shadowLong = byId["shadowblade-core"].pveLong.mean;
  const ruinLong = byId["ruinblade-core"].pveLong.mean;
  const ruinLow = byId["ruinblade-core"].pveLow.mean;
  return {
    seedBase,
    seeds,
    cases,
    ratios: {
      shadowCoreToSwordsaint: ratio(shadowLong, baseline),
      ruinCoreToSwordsaint: ratio(ruinLong, baseline),
      ruinCoreLowToSwordsaint: ratio(ruinLow, lowBaseline),
      shadowInheritedToSwordsaint: ratio(
        byId["shadowblade-inherited"].pveLong.mean,
        baseline,
      ),
      ruinInheritedToSwordsaint: ratio(
        byId["ruinblade-inherited"].pveLong.mean,
        baseline,
      ),
      longTier7Gap:
        Math.abs(shadowLong - ruinLong) / Math.max(shadowLong, ruinLong, 1),
      tier7IdentityGap:
        Math.abs(shadowLong - ruinLow) / Math.max(shadowLong, ruinLow, 1),
    },
    identity: {
      shadowMaxSingleHit: byId["shadowblade-core"].pveLong.maxSingleHit,
      // 멸검의 기본 패턴은 저체력에서 충전되므로 저체력 장기전의 최대 타격으로
      // 준비된 필살기 정체성을 검증한다.
      ruinMaxSingleHit: byId["ruinblade-core"].pveLow.maxSingleHit,
    },
  };
}

/** #683: 동일 비천무신·능력치·42 SP 한도에서 액티브 두 개만 교체한다. */
export function runSkyAscendantActiveComparison(options?: {
  seeds?: number;
  seedBase?: number;
  targetDef?: number;
}) {
  if (!V2_ATB_SKILLS || !V2_SKILL_PROC_IN_PATTERN) {
    throw new Error("비천무신 비교에는 ATB 스킬과 패턴 발동 확률 활성화가 필요합니다.");
  }
  const seeds = Math.max(1, Math.floor(options?.seeds ?? DEFAULT_SEEDS));
  const seedBase = Math.floor(options?.seedBase ?? DEFAULT_SEED_BASE);
  const core = BUILDS.find((build) => build.id === "skyascendant-core")!;
  const inherited: BuildDefinition = {
    ...core,
    id: "sky-inherited-actives",
    label: "교차 + 6차 액티브",
    skills: [
      "v2c_heavenlybow_orbit",
      "v2c_celestialdragon_combo",
      "v2c_skyascendant_crossover",
    ],
  };
  return [inherited, core].map((build) => ({
    id: build.id,
    sp: build.skills.reduce((sum, id) => sum + spCostOf(V2_SKILLS[id]), 0),
    pveShort: runPve(build, seeds, seedBase, "short", options?.targetDef),
    pveLong: runPve(build, seeds, seedBase, "long", options?.targetDef),
    pvp: runPvp(build, seeds, seedBase, options?.targetDef),
  }));
}

function printReport(report: Tier7SwordLineBalanceReport): void {
  console.log(
    `검성 계열 7차 결정적 비교 — ${report.seeds} seeds (base ${report.seedBase})`,
  );
  console.table(
    report.cases.map((entry) => ({
      build: entry.label,
      short: Math.round(entry.pveShort.mean),
      long: Math.round(entry.pveLong.mean),
      low: Math.round(entry.pveLow.mean),
      pvp: Math.round(entry.pvp.mean),
      first: Math.round(entry.pvp.firstActionMean ?? 0),
      firstKo: `${(((entry.pvp.firstActionKoRate ?? 0) * 100)).toFixed(1)}%`,
      maxHit: entry.pveLong.maxSingleHit,
    })),
  );
  console.log(report.ratios);
}

if (process.argv[1]?.endsWith("sim-v2-tier7-sword-line.ts")) {
  printReport(runTier7SwordLineBalance());
}
