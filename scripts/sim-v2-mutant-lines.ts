// 변이자 새 세 갈래(알라우네·충인·공생자) 결정적 밸런스 시뮬레이션.
// 실행: NODE_PATH=./scripts/server-only-stub NEXT_PUBLIC_V2_CORE_LOOP_V2=true NEXT_PUBLIC_V2_ATB_SKILLS=true NEXT_PUBLIC_V2_SKILL_PROC_IN_PATTERN=true node --import tsx scripts/sim-v2-mutant-lines.ts
//
// 같은 차수의 모든 전투 직업을, 자기 계보 스킬(현재 직업이 맨 앞)과 주력 능력치 분배로 세워 같은 표적을 때린다.
// 1) 화력: 반격하지 않는 표적에 3,000틱 동안 준 피해  2) 생존 화력: 강하게 때리는 표적에게 쓰러질 때까지
// 준 피해(최대 6,000틱)  3) 아레나 화력. 그리고 점수 가정(MUTANT_LINE_ASSUMPTIONS)에 쓰는 자원 평균을 로그로 잰다.

import type { Monster } from "../src/adventure/data/monsters/types";
import { emptyProficiency } from "../src/adventure/data/v2/proficiency";
import { LEGACY_CLASS_SPEC_BY_JOB, V2_JOB_CATALOG } from "../src/adventure/data/v2/v2JobCatalog";
import { V2_SKILLS_BY_JOB } from "../src/adventure/data/v2/v2SkillsByJob";
import { V2_STAT_POINTS_PER_LEVEL } from "../src/adventure/data/v2/v2Stats";
import type { V2StatKey } from "../src/adventure/data/v2/v2StatKeys";
import { emptyV2SkillsState, skillPowerScore, spCostOf, V2_SKILLS, type V2SkillId, type V2SkillsState } from "../src/adventure/data/v2/v2Skills";
import type { BattleLogEntry, PlayerCombat } from "../src/adventure/v2/combat/engine";
import { resolveBattleAtb } from "../src/adventure/v2/combat/engine.atb";
import { resolveBattlePvPAtb } from "../src/adventure/v2/combat/engine.pvp-atb";
import { derivePlayerCombatV2FromSaves } from "../src/lib/server/derivePlayerCombatV2FromSaves";

export const MUTANT_LINES = {
  alraune: ["alraune", "vinemancer", "thornmancer", "bloommancer", "flowerlord", "sacredtree"],
  insectkin: ["insectkin", "beetlewarrior", "molter", "mantisblade", "insectking", "imago"],
  symbiote: ["symbiote", "twinborn", "aberranthunter", "fusionwarrior", "abysshost", "perfectsymbiote"],
} as const;
export type MutantLineId = keyof typeof MUTANT_LINES;

const LEVEL_BY_TIER = [30, 40, 60, 80, 100, 100, 100, 100] as const;
/** 차수에 맞는 무기. 방어구는 비워 화력 비교가 장비 옵션에 묻히지 않게 한다. */
const WEAPONS = {
  none: {},
  late: { magic: "v2_pioneer_refracting_crystal_staff", light: "v2_pioneer_pulsing_devourer_dagger", heavy: "v2_pioneer_ironstar_greatsword" },
} as const;
export type Gear = keyof typeof WEAPONS;

const NEW_JOBS = new Set<string>(Object.values(MUTANT_LINES).flat());
const LIFE_STATS_ONLY = /fish|angler|farm|cook|chef|lumber|wood|miner|mining|sailor|harpoon|sea|forest|ranch/i;

function chainOf(jobId: string): string[] {
  const chain: string[] = [];
  let current: string | undefined = jobId;
  while (current && V2_JOB_CATALOG[current] && V2_JOB_CATALOG[current].tier >= 1) {
    chain.push(current);
    current = Object.keys(V2_JOB_CATALOG[current].unlock.prereqs ?? {})[0];
  }
  return chain;
}

/** 현재 직업 스킬이 앞, 아래 차수로 내려가며 SP 예산 안에서 장착한다. */
export function loadoutOf(jobId: string, budget: number): V2SkillId[] {
  const ids = chainOf(jobId).flatMap((job) => V2_SKILLS_BY_JOB[job] ?? []);
  // 계보 핵심 패시브(허물·공생체)는 예산이 모자라도 빼지 않는다.
  const core = ids.filter((id) => V2_SKILLS[id].mutantLine?.husk || V2_SKILLS[id].mutantLine?.symbiont);
  let used = core.reduce((sum, id) => sum + spCostOf(V2_SKILLS[id]), 0);
  const out = new Set<V2SkillId>(core);
  for (const id of ids) {
    const cost = spCostOf(V2_SKILLS[id]);
    if (out.has(id) || used + cost > budget) continue;
    used += cost;
    out.add(id);
  }
  return ids.filter((id) => out.has(id));
}

function splitOf(jobId: string): Partial<Record<V2StatKey, number>> {
  const bonus = Object.entries(V2_JOB_CATALOG[jobId].jobBonus ?? {}) as [V2StatKey, number][];
  const sorted = bonus.sort((a, b) => b[1] - a[1]).map(([key]) => key);
  const main = sorted[0] ?? "str";
  const second = sorted[1] ?? (main === "vit" ? "str" : "vit");
  return second === "vit" || main === "vit"
    ? { [main]: 0.65, [second]: 0.35 }
    : { [main]: 0.5, [second]: 0.3, vit: 0.2 };
}

const skillState = (skills: readonly V2SkillId[]): V2SkillsState => ({
  ...emptyV2SkillsState(), learned: [...skills], equipped: [...skills],
});

export function buildPlayer(jobId: string, skills: readonly V2SkillId[], gear: Gear): PlayerCombat {
  const level = LEVEL_BY_TIER[V2_JOB_CATALOG[jobId].tier];
  // 수행으로 오른 능력치까지 어림잡아 레벨 포인트의 세 배를 준다(후반 기준).
  const total = (level - 1) * V2_STAT_POINTS_PER_LEVEL * (gear === "late" ? 3 : 1);
  const split = splitOf(jobId);
  const grown: Record<V2StatKey, number> = { str: 0, dex: 0, vit: 0, int: 0, spi: 0, luk: 0 };
  for (const [key, share] of Object.entries(split)) grown[key as V2StatKey] = Math.round(total * share);
  const legacy = LEGACY_CLASS_SPEC_BY_JOB[jobId];
  const main = Object.keys(split)[0];
  const weapon = gear === "none" ? null
    : WEAPONS.late[main === "int" || main === "spi" ? "magic" : main === "dex" || main === "luk" ? "light" : "heavy"];
  const derived = derivePlayerCombatV2FromSaves({
    character: { level, class: legacy.class, specChoice: legacy.spec },
    equipmentSave: weapon
      ? { owned: [{ iid: "w", id: weapon }], equipped: { weapon: "w" } } : undefined,
    proficiencyRaw: { ...emptyProficiency(), grown, caps: { ...grown } },
    skillsRaw: skillState(skills),
    includeCookingBuff: false,
  });
  if (!derived) throw new Error(`derive failed: ${jobId}`);
  return { ...derived.player, hp: derived.maxHp, mp: derived.player.maxMp ?? 0, characterElement: "neutral" };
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
function withSeed<T>(seed: number, run: () => T): T {
  const original = Math.random;
  Math.random = mulberry32(seed);
  try { return run(); } finally { Math.random = original; }
}
const mean = (values: number[]) => values.reduce((sum, v) => sum + v, 0) / Math.max(1, values.length);
const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length === 0 ? 0 : sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

const HUGE = 1_000_000_000;
/** 차수·장비에 맞춘 표적. 직업과 무관하게 같은 값을 쓴다. */
function target(tier: number, gear: Gear, hostile: boolean): Monster {
  const def = gear === "late" ? 350 : 20 + tier * 12;
  return {
    name: "측정 표적", tags: ["golem"], hp: HUGE, def, magicDef: def, spd: 100, directActionSpd: true, exp: 0,
    atk: hostile ? (gear === "late" ? 900 : 60 + tier * 45) : 0, evasionPct: 0,
    // 명중이 없으면 회피 수치가 1만 있어도 경감 상한에 닿아 생존 비교가 왜곡된다.
    accuracy: gear === "late" ? 120 : 20 + tier * 10,
  };
}

export type LineSample = {
  jobId: string; tier: number; gear: Gear; sp: number; power: number;
  dps: number; dpsRealMp: number; survivalDamage: number; survivalTicks: number; pvp: number;
  skills: V2SkillId[]; mainStat: string;
};

function pve(player: PlayerCombat, skills: readonly V2SkillId[], monster: Monster, seed: number, tickCap: number, realMp: boolean) {
  return withSeed(seed, () => resolveBattleAtb(player, monster, "시뮬", {
    pickAction: (state) => {
      if (!realMp) state.playerMp = state.playerMaxMp;
      return { kind: "attack" };
    },
    potions: {}, v2Skills: skillState(skills), forceAtbSkills: true, tickCap, maxTurns: 100_000,
  }));
}

export const SP_BUDGET_BY_TIER = [0, 16, 24, 34, 46, 60, 80, 100] as const;

export function sampleJob(
  jobId: string, gear: Gear, seeds: number,
  skills: V2SkillId[] = loadoutOf(jobId, SP_BUDGET_BY_TIER[V2_JOB_CATALOG[jobId].tier]),
): LineSample {
  const tier = V2_JOB_CATALOG[jobId].tier;
  const player = buildPlayer(jobId, skills, gear);
  const dps: number[] = [], dpsMp: number[] = [], surv: number[] = [], ticks: number[] = [], arena: number[] = [];
  const defender: PlayerCombat = {
    ...buildPlayer("swordsaint", [], gear), hp: HUGE, maxHp: HUGE, atk: 0, magicAtk: 0, spd: 100,
    evasionPct: 0,
  };
  for (let i = 0; i < seeds; i += 1) {
    const seed = 20_261_218 + i;
    dps.push(HUGE - pve(player, skills, target(tier, gear, false), seed, 3_000, false).finalState.enemyHp);
    dpsMp.push(HUGE - pve(player, skills, target(tier, gear, false), seed, 3_000, true).finalState.enemyHp);
    const fight = pve(player, skills, target(tier, gear, true), seed, 6_000, false);
    surv.push(HUGE - fight.finalState.enemyHp);
    ticks.push(Math.min(6_000, fight.elapsedTicks ?? 6_000));
    const pvp = withSeed(seed + 7_919, () => resolveBattlePvPAtb(player, defender, "시뮬", "방어 표본", {
      pickAction: (state, who) => {
        if (who === "p1") state.p1.mp = state.p1.maxMp;
        return { kind: "attack" };
      },
      potions: { p1: {}, p2: {} }, initiativeRoll: 0,
      v2Skills: { p1: skillState(skills), p2: emptyV2SkillsState() }, tickCap: 3_000,
    }));
    arena.push(HUGE - pvp.finalState.p2.hp);
  }
  return {
    jobId, tier, gear, skills, mainStat: Object.keys(splitOf(jobId))[0],
    sp: skills.reduce((sum, id) => sum + spCostOf(V2_SKILLS[id]), 0),
    power: skills.reduce((sum, id) => sum + skillPowerScore(V2_SKILLS[id]), 0),
    dps: mean(dps), dpsRealMp: mean(dpsMp), survivalDamage: mean(surv), survivalTicks: mean(ticks), pvp: mean(arena),
  };
}

export function peerJobs(tier: number): string[] {
  return Object.values(V2_JOB_CATALOG)
    .filter((job) => job.tier === tier && !NEW_JOBS.has(job.id) && LEGACY_CLASS_SPEC_BY_JOB[job.id])
    .filter((job) => !job.unlock.requiresRootMax && !LIFE_STATS_ONLY.test(job.id))
    .filter((job) => (V2_SKILLS_BY_JOB[job.id] ?? []).some((id) => V2_SKILLS[id].category === "attack"))
    .map((job) => job.id);
}

/** 자원 평균: 점수 가정과 대조한다. 공격하는 표적과의 전투 로그에서 잰다. */
export function measureResources(line: MutantLineId, tier: number, gear: Gear, seeds: number) {
  const jobId = MUTANT_LINES[line][tier - 1];
  const skills = loadoutOf(jobId, SP_BUDGET_BY_TIER[tier]);
  const player = { ...buildPlayer(jobId, skills, gear) };
  const tank = { ...player, hp: HUGE, maxHp: HUGE };
  let actions = 0, blooms = 0, bloomed = 0, planted = 0, strikes = 0, bondSpent = 0;
  let casts = 0, sporesAtCast = 0, huskSum = 0, moltSum = 0, fullMolt = 0;
  const damage = { bloom: 0, symbiont: 0, total: 0 };
  for (let i = 0; i < seeds; i += 1) {
    const result = pve(tank, skills, { ...target(tier, gear, true), atk: 1 }, 99 + i, 6_000, false);
    actions += result.turns;
    damage.total += HUGE - result.finalState.enemyHp;
    let spores = 0, husk = 3, molt = 0;
    const log: readonly BattleLogEntry[] = result.finalState.log;
    for (const entry of log) {
      const text = entry.text ?? "";
      if ("skillCast" in entry && entry.skillCast && entry.turn === "player") {
        casts += 1; sporesAtCast += spores; huskSum += husk; moltSum += molt; if (molt >= 3) fullMolt += 1;
      }
      const sow = /^\[홀씨\] \+(\d+) \((\d+)\//.exec(text);
      if (sow) { planted += Number(sow[1]); spores = Number(sow[2]); }
      const bloom = /^만개! 홀씨 (\d+)개가 터져(?: \[치명타\])? (\d+)/.exec(text);
      if (bloom) { blooms += 1; bloomed += Number(bloom[1]); damage.bloom += Number(bloom[2]); spores = 0; }
      const shed = /^\[탈피\] 허물 (\d)겹 남음 · 탈피 (\d)/.exec(text);
      if (shed) { husk = Number(shed[1]); molt = Number(shed[2]); }
      const grow = /^\[되살아나는 허물\] 허물 (\d)겹/.exec(text);
      if (grow) husk = Number(grow[1]);
      const strike = /^\[공생체\](?: 교감 (\d) 소모\.)?(?: \[치명타\])? (\d+) 피해/.exec(text);
      if (strike) { strikes += 1; bondSpent += Number(strike[1] ?? 0); damage.symbiont += Number(strike[2]); }
    }
  }
  const n = (value: number, by: number) => (by > 0 ? value / by : 0);
  return {
    jobId, castRate: n(casts, actions), bloomsPerAction: n(blooms, actions), sporesPerBloom: n(bloomed, blooms),
    averageSpores: n(sporesAtCast, casts), averageHusk: n(huskSum, casts), averageMolt: n(moltSum, casts),
    fullMoltUptime: n(fullMolt, casts), strikesPerAction: n(strikes, actions), bondPerStrike: n(bondSpent, strikes),
    bloomSharePct: n(damage.bloom * 100, damage.total), symbiontSharePct: n(damage.symbiont * 100, damage.total),
  };
}

/** 새 스킬 일부만 떼어 다른 직업이 쓸 때. 같은 SP 예산에서 원래 스킬을 뒤에서부터 뺀다. */
export const PORTABLE_PACKAGES: Record<string, V2SkillId[]> = {
  "공생 본능": ["v2c_symbiote_instinct"],
  "공생체 패시브 4종": ["v2c_symbiote_instinct", "v2c_twinborn_sharedpulse", "v2c_fusionwarrior_quickpulse", "v2c_abysshost_layeredlife"],
  "단단한 허물": ["v2c_insectkin_hardhusk"],
  "허물 속도·피해": ["v2c_insectkin_hardhusk", "v2c_molter_keenflesh", "v2c_mantisblade_compoundeye"],
  "허물+우화등선": ["v2c_insectkin_hardhusk", "v2c_imago_ascension"],
  "천년의 개화 묶음": ["v2c_flowerlord_petalrain", "v2c_sacredtree_millenniumbloom", "v2c_sacredtree_heartwood"],
};

export function runPortability(seeds: number, gear: Gear = "late", tier = 6) {
  const budget = SP_BUDGET_BY_TIER[tier];
  const peers = peerJobs(tier).map((id) => sampleJob(id, gear, seeds));
  return Object.entries(PORTABLE_PACKAGES).map(([name, ids]) => {
    const cost = ids.reduce((sum, id) => sum + spCostOf(V2_SKILLS[id]), 0);
    const rows = peers.map((peer) => {
      const mixed = sampleJob(peer.jobId, gear, seeds, [...ids, ...loadoutOf(peer.jobId, budget - cost)]);
      return { jobId: peer.jobId, dps: mixed.dps / peer.dps, survival: mixed.survivalDamage / peer.survivalDamage, pvp: mixed.pvp / peer.pvp, absolute: mixed.dps };
    });
    return { name, cost, rows, bestBase: Math.max(...peers.map((p) => p.dps)) };
  });
}

export function runMutantLineReport(seeds: number, gears: readonly Gear[] = ["none", "late"]) {
  return gears.flatMap((gear) => [1, 2, 3, 4, 5, 6].map((tier) => {
    const peers = peerJobs(tier).map((id) => sampleJob(id, gear, seeds));
    const lines = (Object.keys(MUTANT_LINES) as MutantLineId[]).map((line) => sampleJob(MUTANT_LINES[line][tier - 1], gear, seeds));
    const keys = ["dps", "dpsRealMp", "survivalDamage", "survivalTicks", "pvp"] as const;
    const medians = Object.fromEntries(keys.map((key) => [key, median(peers.map((p) => p[key]))])) as Record<(typeof keys)[number], number>;
    return { gear, tier, peers, lines, medians };
  }));
}

if (process.argv[1]?.endsWith("sim-v2-mutant-lines.ts")) {
  const seeds = Number(process.env.SEEDS ?? 12);
  const verbose = process.env.VERBOSE === "1";
  const f = (value: number, base: number) => (base > 0 ? (value / base).toFixed(2) : "-");
  for (const { gear, tier, peers, lines, medians } of runMutantLineReport(seeds)) {
    const rank = (value: number, key: "dps" | "survivalDamage" | "pvp") =>
      `${peers.filter((p) => p[key] > value).length + 1}/${peers.length + 1}`;
    console.log(`\n== ${gear === "late" ? "후반 무기" : "장비 없음"} ${tier}차 (비교 ${peers.length}개, 중앙값 화력 ${Math.round(medians.dps)})`);
    for (const line of lines) {
      // 주력 능력치가 같은 직업끼리 비교한다. 정신은 지능 계열 마법사와 함께 본다.
      const magic = (stat: string) => (stat === "spi" ? "int" : stat);
      const same = peers.filter((p) => magic(p.mainStat) === magic(line.mainStat));
      const of = (key: "dps" | "dpsRealMp" | "survivalDamage" | "pvp") =>
        `${f(line[key], median(same.map((p) => p[key])))}(최고 ${f(line[key], Math.max(...same.map((p) => p[key])))})`;
      console.log(`  ▶ ${V2_JOB_CATALOG[line.jobId].name} vs ${line.mainStat} ${same.length}개: 화력 ${of("dps")} MP제한 ${of("dpsRealMp")} 생존 ${of("survivalDamage")} 아레나 ${of("pvp")}`);
    }
    for (const row of [...lines, ...(verbose ? [...peers].sort((a, b) => b.dps - a.dps) : [])]) {
      console.log(
        `${V2_JOB_CATALOG[row.jobId].name.padEnd(8, "　")} ${row.mainStat} SP${String(row.sp).padStart(3)} 점수${row.power.toFixed(1).padStart(5)}` +
        ` | 화력 ${f(row.dps, medians.dps)} (${rank(row.dps, "dps")}) MP제한 ${f(row.dpsRealMp, medians.dpsRealMp)}` +
        ` | 생존화력 ${f(row.survivalDamage, medians.survivalDamage)} (${rank(row.survivalDamage, "survivalDamage")}) 버틴 시간 ${Math.round(row.survivalTicks)}/${Math.round(medians.survivalTicks)}` +
        ` | 아레나 ${f(row.pvp, medians.pvp)} (${rank(row.pvp, "pvp")})`,
      );
    }
  }
  console.log("\n== 다른 6차 직업이 일부만 가져다 쓸 때(후반 무기, 같은 SP, 원래 구성 대비)");
  for (const pack of runPortability(seeds)) {
    const top = [...pack.rows].sort((a, b) => b.dps - a.dps).slice(0, 4);
    console.log(`◇ ${pack.name} SP${pack.cost}: 화력 중앙 ${median(pack.rows.map((r) => r.dps)).toFixed(2)} 생존 중앙 ${median(pack.rows.map((r) => r.survival)).toFixed(2)} 아레나 중앙 ${median(pack.rows.map((r) => r.pvp)).toFixed(2)}` +
      ` | 최고 화력/기존 최고 ${(Math.max(...pack.rows.map((r) => r.absolute)) / pack.bestBase).toFixed(2)} | ${top.map((r) => `${V2_JOB_CATALOG[r.jobId].name} ${r.dps.toFixed(2)}`).join(", ")}`);
  }
  console.log("\n== 자원 평균(점수 가정 대조)");
  for (const gear of ["none", "late"] as const) for (const line of Object.keys(MUTANT_LINES) as MutantLineId[]) for (const tier of [1, 2, 4, 6]) {
    const r = measureResources(line, tier, gear, seeds);
    console.log(gear, JSON.stringify(r, (_k, v) => (typeof v === "number" ? Number(v.toFixed(2)) : v)));
  }
}
