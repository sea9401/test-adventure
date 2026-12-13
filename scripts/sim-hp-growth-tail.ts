// 숙련도 성장 보강(선형 항)에 HP 몫을 붙이는 후보와 아레나 전용 HP·피해 배율을 운영 스냅샷으로 비교한다.
// 스냅샷은 이름·이메일 없이 내려받은 JSON 파일이며 DB에 접속하지 않는다.
// 후보마다 "다음 생애 Lv.100 기대 스탯·HP"와 N일 뒤 전망을 만들고
//  1) 주 공격력·최대 HP·둘의 비,
//  2) 본선 진출자끼리 아레나 리그전(행동 수, 즉사급 한 방, 선공 승률),
//  3) 태초의 성소 최고 가산치(--pve)
// 를 잰다. 성장 규칙은 sim-mastery-growth-tail.ts와 같고, HP·MP 성장 기록도 후보별로 다시 만든다.
// 실행: NODE_PATH=./scripts/server-only-stub nice -n 19 node --env-file=.env.production --import tsx scripts/sim-hp-growth-tail.ts --snapshot=<파일> [--days=0,180,365] [--hp=none,sv:10,all:10] [--arena=0.65x1,0.65x1.3] [--games=2] [--actual] [--skills] [--winshift] [--pve] [--no-pvp] [--runs=4] [--step=32]
// --actual: 전망 없이 스냅샷 그대로 본선 진출자 리그전(운영 기록과 맞는지 검증). --skills: 즉사급 한 방을 낸 스킬 집계.
// --winshift: 첫 아레나 후보 대비 계정별 승률 변화. --pve: 성소 최고 가산치(오래 걸림).
// --stages=1,2,3,4,5: HP 성장 단계(2026-12 대형 업데이트) 수별 비교. --hp 대신 쓴다.

import { readFileSync } from "node:fs";
import type { Pool } from "pg";
import { resolveBattle } from "../src/adventure/v2/combat/engine";
import { resolveBattlePvP } from "../src/adventure/v2/combat/engine-pvp";
import { autoDuelContext } from "../src/adventure/v2/combat/duelOptions";
import { pickAutoAction } from "../src/adventure/v2/combat/pickAutoAction";
import { LIMITED_RECOVERY_SKILL_IDS, parseV2SkillsState, type LimitedRecoverySkillId } from "../src/adventure/data/v2/v2Skills";
import { stormExpeditionEnemy } from "../src/adventure/data/v2/stormExpedition";
import {
  DEFAULT_SANCTUARY_AUTO_PREFERENCES, advanceSanctuary, createSanctuaryActive,
  pickSanctuaryAutoChoice, sanctuaryNode,
} from "../src/adventure/data/v2/sanctuaryDungeon";
import { applyBattleBonuses, applyChoice, consumeBattleEffects, stormEffectiveMaxMp } from "../src/lib/server/expeditionEffects";
import { EMBLEM_GROWTH_MAX, parseEmblemState } from "../src/adventure/data/v2/emblems";
import {
  V2_CULT_CRIT_TABLE, capGain, cultivationCost, effectiveStatCap, parseProficiency, usablePoints,
} from "../src/adventure/data/v2/proficiency";
import { masteryGrowthBonus, statGrowthMasteryTotals } from "../src/adventure/data/v2/statGrowthMastery";
import { lifeResourceRanges } from "../src/adventure/data/v2/lifeResourceGrowth";
import { HP_GROWTH_STAGE_MASTERY_SCALE } from "../src/adventure/data/v2/hpGrowthStages";
import { V2_STAT_KEYS, type V2StatKey } from "../src/adventure/data/v2/v2StatKeys";
import { loadoutEquipmentForApply, loadoutSkillsForApply, parseActiveArenaLoadout } from "../src/adventure/data/v2/arenaLoadout";
import { parseEquipmentSave } from "../src/adventure/data/v2/v2Equipment";
import { toPvpReplayPayload } from "../src/adventure/data/v2/replayPayload";
import { ARENA_HEALING_MULTIPLIER, ARENA_SUSTAIN_MULTIPLIER } from "../src/lib/server/arena";
import { loadTopPlayers, type SimPlayer } from "./sim-live-top-combat";

const SEED = 20261206;
const arg = (name: string) => process.argv.find((value) => value.startsWith(`--${name}=`))?.split("=")[1];
const SNAPSHOT = arg("snapshot");
const RUNS = Number(arg("runs") ?? 4);
const WINS_PER_DAY = Number(arg("wins") ?? 7200);
const DAYS = (arg("days") ?? "0,180,365").split(",").map(Number);
const POINTS_PER_WIN = 5;
const MASTERY_WEIGHT_PER_WIN = 1.7;
const BONUS_STEP = Number(arg("step") ?? 32);
const BONUS_MAX = 24 + BONUS_STEP * Math.ceil(960 / BONUS_STEP);
const PVE = process.argv.includes("--pve");
const NO_PVP = process.argv.includes("--no-pvp");
const GAMES_PER_PAIR = Number(arg("games") ?? 2);
const STAT_TAIL_SCALE = 200_000;

type StatMap = Record<V2StatKey, number>;
type SnapshotRow = { user_id: string; email: null; game_name: null; qr: number | null; saves: Record<string, unknown> };

/** HP 후보. kind none=현행, sv=힘·체력 숙련도(현행 로그 항과 같은 자리), all=여섯 스탯 숙련도 평균. k=선형 항 1당 레벨당 HP. */
type HpCandidate = { label: string; statTail: boolean; kind: "none" | "sv" | "all"; k: number };
const HP_CANDIDATES: HpCandidate[] = [
  { label: "패치 전(스탯 보강 없음)", statTail: false, kind: "none", k: 0 },
  // --stages=1,2,3,4,5: HP 성장 단계 수. 단계 하나가 여섯 스탯 숙련도 평균 ÷ HP_GROWTH_STAGE_MASTERY_SCALE이다.
  ...(arg("stages") ? ["none", ...arg("stages")!.split(",").map((stage) => `all:${stage}:stage`)] : (arg("hp") ?? "none").split(",")).map((spec): HpCandidate => {
    if (spec === "none") return { label: "현행(HP 그대로)", statTail: true, kind: "none", k: 0 };
    const [kind, k, stage] = spec.split(":");
    if (kind !== "sv" && kind !== "all") throw new Error(`--hp 형식 오류: ${spec}`);
    // 단계 하나의 양은 hpGrowthStages.ts의 HP_GROWTH_STAGE_MASTERY_SCALE을 따른다(5만이면 "전체 ×4").
    const perStage = STAT_TAIL_SCALE / HP_GROWTH_STAGE_MASTERY_SCALE;
    return stage
      ? { label: `HP 성장 단계 ${k}`, statTail: true, kind, k: Number(k) * perStage }
      : { label: `HP ${kind === "sv" ? "힘·체력" : "전체"} ×${k}`, statTail: true, kind, k: Number(k) };
  }),
];
/** 아레나 전용 후보: 피해 배율 x HP 배율. */
const ARENA_VARIANTS = (arg("arena") ?? "0.65x1").split(",").map((spec) => {
  const [damage, hp] = spec.split("x").map(Number);
  return { label: `피해 ${damage}·HP ×${hp}`, damage, hp };
});

function seededRandom(seed: number): () => number {
  let value = seed >>> 0;
  return () => {
    value = (value + 0x6d2b79f5) >>> 0;
    let mixed = value;
    mixed = Math.imul(mixed ^ (mixed >>> 15), mixed | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4_294_967_296;
  };
}

const statMap = (fn: (stat: V2StatKey) => number) =>
  Object.fromEntries(V2_STAT_KEYS.map((stat) => [stat, fn(stat)])) as StatMap;

const cultivationExpectedMult = (() => {
  let rest = 1;
  let expected = 0;
  let previous = 0;
  for (const { p, mult } of V2_CULT_CRIT_TABLE) {
    expected += (p - previous) * mult;
    rest -= p - previous;
    previous = p;
  }
  return expected + rest;
})();

/** 한 계정의 N일 뒤 수행 이득·생애 시작 스탯·성장분·HP·MP 성장 기록의 기대값. */
function projectProficiency(row: SnapshotRow, candidate: HpCandidate, days: number): Record<string, unknown> {
  const raw = row.saves["proficiency.v2"] as Record<string, unknown>;
  const prof = parseProficiency(raw);
  const emblems = parseEmblemState((row.saves["character.v2"] as { emblems?: unknown }).emblems);
  const emblemAvg = statMap(() => 0);
  for (const iid of emblems.slots) {
    const emblem = emblems.owned.find((entry) => entry.iid === iid);
    if (emblem && emblem.kind !== "hp" && emblem.kind !== "mp") {
      emblemAvg[emblem.kind] += EMBLEM_GROWTH_MAX.stat[emblem.grade] / 2;
    }
  }
  const tail = (mastery: number) => (candidate.statTail ? mastery / STAT_TAIL_SCALE : 0);
  const totals = statGrowthMasteryTotals(prof);
  const totalSum = V2_STAT_KEYS.reduce((sum, stat) => sum + totals[stat], 0) || 1;
  const share = statMap((stat) => totals[stat] / totalSum);
  const gains = statMap((stat) => capGain(prof, stat));
  let gainSum = V2_STAT_KEYS.reduce((sum, stat) => sum + gains[stat], 0);
  let points = usablePoints(prof);
  let start = statMap(() => 0);
  let natural = statMap(() => 0);
  for (let day = 0; day <= days; day += 1) {
    start = statMap((stat) => 15 + Math.floor(22 * masteryGrowthBonus(totals[stat])));
    natural = statMap((stat) =>
      start[stat] + 99 * ((1 + masteryGrowthBonus(totals[stat]) + tail(totals[stat])) / 2 + emblemAvg[stat]));
    for (let guard = 0; guard < 500; guard += 1) {
      const cost = cultivationCost(gainSum);
      if (points < cost) break;
      let best: V2StatKey | null = null;
      let over = 0;
      for (const stat of V2_STAT_KEYS) {
        const overflow = natural[stat] - effectiveStatCap(gains[stat]);
        if (overflow > over) { over = overflow; best = stat; }
      }
      if (!best) break;
      points -= cost;
      gains[best] += 4 * cultivationExpectedMult;
      gainSum += 4 * cultivationExpectedMult;
    }
    if (day === days) break;
    for (const stat of V2_STAT_KEYS) totals[stat] += WINS_PER_DAY * MASTERY_WEIGHT_PER_WIN * share[stat];
    points += WINS_PER_DAY * POINTS_PER_WIN;
  }
  const caps = statMap((stat) => Math.round(gains[stat]));
  const grown = statMap((stat) =>
    Math.max(0, Math.round(Math.min(effectiveStatCap(caps[stat]), natural[stat])) - start[stat]));

  // HP·MP 성장 기록: 다음 생애 레벨업 99회의 기대값. 현행 식(statGrowth.lifeResourceRangesForProficiency)에
  // 후보의 선형 항을 더한다.
  const ranges = lifeResourceRanges({
    strFloor: start.str, vitCap: effectiveStatCap(caps.vit), spiFloor: start.spi, intCap: effectiveStatCap(caps.int),
  });
  const linear = (mastery: number) => mastery / STAT_TAIL_SCALE;
  const meanNow = V2_STAT_KEYS.reduce((sum, stat) => sum + totals[stat], 0) / V2_STAT_KEYS.length;
  const hpExtra = candidate.kind === "sv"
    ? candidate.k * linear(totals.str) + (candidate.k * linear(totals.vit)) / 2
    : candidate.kind === "all" ? candidate.k * linear(meanNow) : 0;
  const hpPerLevel = (ranges.hpPerLevel.min + ranges.hpPerLevel.max) / 2
    + 3 * masteryGrowthBonus(totals.str) + (3 * masteryGrowthBonus(totals.vit)) / 2 + hpExtra;
  const mpPerLevel = (ranges.mpPerLevel.min + ranges.mpPerLevel.max) / 2
    + 0.1 * masteryGrowthBonus(totals.spi) + (0.1 * masteryGrowthBonus(totals.int)) / 2;
  const life = prof.lifeResourceGrowth;
  const lifeResourceGrowth = life
    ? { ...life, rolledLevel: 100, gainedHp: Math.round(99 * hpPerLevel), gainedMp: Math.round(99 * mpPerLevel) }
    : undefined;
  return { ...raw, caps, grown, lifeStartStats: start, ...(lifeResourceGrowth ? { lifeResourceGrowth } : {}) };
}

function withLevel100(character: unknown): Record<string, unknown> {
  return { ...(character as Record<string, unknown>), level: 100, hp: undefined, mp: undefined };
}

/** 아레나용 세이브: 아레나 세팅의 장비·스킬을 입히고 음식 효과를 뺀다(운영 본선과 같은 조건). */
function arenaSaves(saves: Record<string, unknown>): Record<string, unknown> {
  const loadout = parseActiveArenaLoadout(saves["arena-loadouts.v2"]);
  const character = { ...(saves["character.v2"] as Record<string, unknown>), activeFoodBuff: undefined };
  if (!loadout) return { ...saves, "character.v2": character };
  const { owned } = parseEquipmentSave(saves["equipment.v2"]);
  const skills = parseV2SkillsState(saves["skills.v2"]);
  return {
    ...saves,
    "character.v2": character,
    "equipment.v2": { owned, equipped: loadoutEquipmentForApply(loadout, new Set(owned.map((item) => item.iid))) },
    "skills.v2": { ...skills, equipped: loadoutSkillsForApply(loadout, skills.learned), pattern: loadout.pattern ?? undefined },
  };
}

async function derivePlayers(rows: SnapshotRow[]): Promise<SimPlayer[]> {
  return loadTopPlayers({ query: async () => ({ rows }) } as unknown as Pool, Number.POSITIVE_INFINITY);
}

// ── 아레나 리그전 ────────────────────────────────────────────────────────────

type ReplayLog = ReturnType<typeof toPvpReplayPayload>["log"];
type Scan = { lethalFull: boolean; lethalEarly: boolean; overcome: boolean; first: "p1" | "p2" | null; acts: { p1: number; p2: number }; lethalSkills: string[] };
const SKILLS = process.argv.includes("--skills");
const lethalSkillTally = new Map<string, number>();

/** 운영 다시보기 분석과 같은 기준: HP 80% 이상에서 한 행동에 0이 되거나 사망 극복이 발동하면 즉사급. */
function scanLog(log: ReplayLog): Scan {
  let prevP = 1, prevE = 1, ovP = false, ovE = false, step = 0, prevBar = true;
  const out: Scan = { lethalFull: false, lethalEarly: false, overcome: false, first: null, acts: { p1: 0, p2: 0 }, lethalSkills: [] };
  let lastSkill = "기본 공격";
  for (const raw of log) {
    const e = raw as unknown as Record<string, unknown>;
    if (e.kind === "hp_bar") {
      step += 1;
      const P = Math.max(0, Number(e.playerHp)) / Number(e.playerMaxHp);
      const E = Math.max(0, Number(e.enemyHp)) / Number(e.enemyMaxHp);
      if ((prevP >= 0.8 && (P <= 0 || ovP)) || (prevE >= 0.8 && (E <= 0 || ovE))) {
        out.lethalFull = true;
        out.lethalSkills.push(lastSkill);
        if (step <= 2) out.lethalEarly = true;
      }
      lastSkill = "기본 공격";
      prevP = P; prevE = E; ovP = false; ovE = false; prevBar = true;
      continue;
    }
    const cast = e.skillCast as { skillName?: string } | undefined;
    if (cast?.skillName && lastSkill === "기본 공격") lastSkill = cast.skillName;
    if (typeof e.text === "string" && e.text.includes("[사망 극복]")) {
      out.overcome = true;
      if (e.side === "p1") ovP = true; else if (e.side === "p2") ovE = true;
    }
    if (prevBar && e.side && (e.skillCast || e.kind === "player_attack" || e.kind === "enemy_attack")) {
      const side = e.skillCast ? (e.side as "p1" | "p2") : e.kind === "player_attack" ? "p1" : "p2";
      out.acts[side] += 1;
      if (!out.first) out.first = side;
      prevBar = false;
    }
  }
  return out;
}

const median = (values: readonly number[]) => {
  if (values.length === 0) return Number.NaN;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = (sorted.length - 1) / 2;
  return (sorted[Math.floor(mid)] + sorted[Math.ceil(mid)]) / 2;
};
const pct = (n: number, d: number) => `${Math.round((100 * n) / Math.max(1, d))}%`;

/** 첫 아레나 후보의 계정별 승률. 뒤 후보가 승패 판도를 얼마나 바꾸는지 견줄 때 쓴다. */
let baselineWinRate: Map<string, number> | null = null;
function arenaLeague(players: SimPlayer[], variant: { damage: number; hp: number }): string {
  const turns: number[] = [];
  const wins = new Map<string, number>(players.map((player) => [player.userId, 0]));
  const played = new Map<string, number>(players.map((player) => [player.userId, 0]));
  let games = 0, decided = 0, lethal = 0, early = 0, overcome = 0, firstWin = 0, firstKnown = 0, loserLe1 = 0, draws = 0;
  const original = Math.random;
  Math.random = seededRandom(SEED);
  try {
    for (let i = 0; i < players.length; i += 1) {
      for (let j = i + 1; j < players.length; j += 1) {
        for (let game = 0; game < GAMES_PER_PAIR; game += 1) {
          const [a, b] = game % 2 === 0 ? [players[i], players[j]] : [players[j], players[i]];
          const side = (player: SimPlayer) => {
            const maxHp = Math.floor(player.combat.maxHp * variant.hp);
            return { ...player.combat.player, maxHp, hp: maxHp };
          };
          const battle = resolveBattlePvP(side(a), side(b), "가", "나", {
            ...autoDuelContext(),
            damageMultiplier: variant.damage,
            sustainMultiplier: ARENA_SUSTAIN_MULTIPLIER,
            healingMultiplier: ARENA_HEALING_MULTIPLIER,
            v2Skills: { p1: a.skills, p2: b.skills },
          });
          const scan = scanLog(toPvpReplayPayload(battle.finalState, "나").log);
          games += 1;
          turns.push(battle.turns);
          played.set(a.userId, played.get(a.userId)! + 1);
          played.set(b.userId, played.get(b.userId)! + 1);
          if (battle.outcome === "p1_win") wins.set(a.userId, wins.get(a.userId)! + 1);
          if (battle.outcome === "p2_win") wins.set(b.userId, wins.get(b.userId)! + 1);
          if (scan.lethalFull) lethal += 1;
          if (SKILLS) for (const name of scan.lethalSkills) lethalSkillTally.set(name, (lethalSkillTally.get(name) ?? 0) + 1);
          if (scan.lethalEarly) early += 1;
          if (scan.overcome) overcome += 1;
          if (battle.outcome === "draw") { draws += 1; continue; }
          decided += 1;
          const winner = battle.outcome === "p1_win" ? "p1" : "p2";
          const loser = winner === "p1" ? "p2" : "p1";
          if (scan.first) { firstKnown += 1; if (scan.first === winner) firstWin += 1; }
          if (scan.acts[loser] <= 1) loserLe1 += 1;
        }
      }
    }
  } finally {
    Math.random = original;
  }
  if (SKILLS) {
    const total = [...lethalSkillTally.values()].reduce((sum, value) => sum + value, 0);
    console.log(`      즉사급 한 방을 낸 행동(${total}회): ` + [...lethalSkillTally.entries()].sort((x, y) => y[1] - x[1]).slice(0, 14)
      .map(([name, count]) => `${name} ${pct(count, total)}`).join(" · "));
    lethalSkillTally.clear();
  }
  const rate = new Map(players.map((player) => [player.userId, wins.get(player.userId)! / Math.max(1, played.get(player.userId)!)]));
  let shift = "";
  if (process.argv.includes("--winshift")) {
    if (!baselineWinRate) baselineWinRate = rate;
    else {
      const diffs = players.map((player) => rate.get(player.userId)! - (baselineWinRate!.get(player.userId) ?? 0));
      const rank = (source: Map<string, number>) => {
        const order = players.map((player) => player.userId).sort((x, y) => source.get(y)! - source.get(x)!);
        return new Map(order.map((id, index) => [id, index]));
      };
      const before = rank(baselineWinRate), after = rank(rate);
      const n = players.length;
      const d2 = players.reduce((sum, player) => sum + (before.get(player.userId)! - after.get(player.userId)!) ** 2, 0);
      shift = ` · 승률 순위 상관 ${(1 - (6 * d2) / (n * (n * n - 1))).toFixed(2)} · 승률 변화 최대 ${Math.round(100 * Math.max(...diffs))}%p/${Math.round(100 * Math.min(...diffs))}%p` +
        ` · 10%p 넘게 바뀐 계정 ${diffs.filter((value) => Math.abs(value) > 0.1).length}명`;
      if (process.argv.includes("--movers")) {
        shift += "\n        " + players.map((player, index) => ({ job: player.job, before: baselineWinRate!.get(player.userId) ?? 0, diff: diffs[index] }))
          .sort((x, y) => y.diff - x.diff)
          .map((row) => `${row.job} ${Math.round(100 * row.before)}%→${Math.round(100 * (row.before + row.diff))}%`).join(" · ");
      }
    }
  }
  return `행동 수 중앙 ${median(turns)} · 즉사급 한 방 ${pct(lethal, games)} · 첫 두 행동 안 ${pct(early, games)}` +
    ` · 사망 극복 ${pct(overcome, games)} · 선공 승률 ${pct(firstWin, firstKnown)} · 패자 행동 1회 이하 ${pct(loserLe1, decided)}` +
    ` · 무승부 ${pct(draws, games)} (${games}판)` + shift;
}

// ── 성소 ────────────────────────────────────────────────────────────────────

/** sim-sanctuary-hard.ts와 같은 진행 규칙. 완주하면 true. */
function simulateRun(player: SimPlayer, depthBonus: number): boolean {
  const base = player.combat.player;
  const maxHp = base.maxHp;
  const baseMaxMp = base.maxMp ?? 0;
  let active = createSanctuaryActive(maxHp, baseMaxMp);
  while (true) {
    const node = sanctuaryNode(active);
    if (node.kind !== "battle") {
      const choiceId = pickSanctuaryAutoChoice(active, DEFAULT_SANCTUARY_AUTO_PREFERENCES);
      const chosen = choiceId ? applyChoice(active, node.kind, choiceId, maxHp, baseMaxMp) : null;
      if (!chosen) throw new Error(`choice failed at ${node.id}`);
      active = advanceSanctuary(chosen)!;
      continue;
    }
    const kind = node.encounterKind!;
    const maxMp = stormEffectiveMaxMp(baseMaxMp, active.boons, null);
    const fighter = applyBattleBonuses({ ...base, hp: Math.min(maxHp, active.hp), mp: Math.min(maxMp, active.mp), maxHp, maxMp }, active, kind);
    const used = new Set(active.usedRecoverySkillIds);
    const skills = { ...player.skills, equipped: player.skills.equipped.filter((id) => !used.has(id as LimitedRecoverySkillId)) };
    const battle = resolveBattle(fighter, stormExpeditionEnemy("wreckage", kind, active.encounterIndex, depthBonus), "시뮬레이션 모험가", {
      pickAction: (state) => pickAutoAction(state, { rules: [], potions: {} }),
      potions: {}, v2Skills: skills, maxTurns: 100,
      isBoss: kind === "guardian" || kind === "final_boss",
    });
    if (battle.outcome !== "win") return false;
    const next = advanceSanctuary({
      ...active, maxHp, maxMp,
      hp: Math.min(maxHp, Math.max(0, battle.finalState.playerHp) + (active.boons.includes("victory_vigor") ? Math.floor(maxHp * 0.08) : 0)),
      mp: Math.max(0, battle.finalState.playerMp), defeatedCount: active.defeatedCount + 1,
      nextBattleEffects: consumeBattleEffects(active.nextBattleEffects, kind),
      usedRecoverySkillIds: [...new Set([...active.usedRecoverySkillIds, ...LIMITED_RECOVERY_SKILL_IDS.filter((id) => (battle.finalState.v2SkillCooldowns[id] ?? 0) > 0)])],
    });
    if (!next) return true;
    active = next;
  }
}

function highestClearedBonus(player: SimPlayer): number {
  let best = -1;
  for (const bonus of [0, ...Array.from({ length: (BONUS_MAX - 24) / BONUS_STEP + 1 }, (_, index) => 24 + index * BONUS_STEP)]) {
    let clears = 0;
    for (let run = 0; run < RUNS; run += 1) if (simulateRun(player, bonus)) clears += 1;
    if (clears * 2 < RUNS) break;
    best = bonus;
  }
  return best;
}

// ── 본문 ────────────────────────────────────────────────────────────────────

const primaryAttack = (player: SimPlayer) => Math.max(player.combat.player.atk ?? 0, player.combat.player.magicAtk ?? 0);

async function main(): Promise<void> {
  if (!SNAPSHOT) throw new Error("--snapshot=<파일>이 필요합니다.");
  const rows = JSON.parse(readFileSync(SNAPSHOT, "utf8")) as SnapshotRow[];
  const bracketIds = new Set(rows.filter((row) => row.qr != null).map((row) => row.user_id));
  console.log(`스냅샷 ${rows.length}명(본선 ${bracketIds.size}명) · 하루 ${WINS_PER_DAY}승 가정 · seed ${SEED}`);

  if (process.argv.includes("--actual")) {
    const actual = (await derivePlayers(rows.map((row) => ({ ...row, saves: arenaSaves(row.saves) }))))
      .filter((player) => bracketIds.has(player.userId) && Number((player.character as { level?: number }).level) >= 100);
    console.log(`[검증] 스냅샷 그대로(본선 Lv.100 ${actual.length}명) · 공격 중앙 ${median(actual.map(primaryAttack))} · HP 중앙 ${median(actual.map((p) => p.combat.maxHp))}`);
    if (!NO_PVP) for (const variant of ARENA_VARIANTS) console.log(`   ${variant.label} · ${arenaLeague(actual, variant)}`);
    // --pvehp=1,2,3: 전 콘텐츠 HP를 배율만큼 키웠을 때 성소 진행도(전망 없이 스냅샷 그대로).
    const pveHp = arg("pvehp")?.split(",").map(Number) ?? [];
    if (pveHp.length > 0) {
      const pvePlayers = (await derivePlayers(rows)).filter((player) => Number((player.character as { level?: number }).level) >= 100);
      const base = new Map<string, number>();
      for (const mult of pveHp) {
        const bonuses: number[] = [], deltas: number[] = [];
        const originalRandom = Math.random;
        for (const player of pvePlayers) {
          const maxHp = Math.floor(player.combat.maxHp * mult);
          const scaled = { ...player, combat: { ...player.combat, maxHp, player: { ...player.combat.player, maxHp, hp: maxHp } } } as SimPlayer;
          Math.random = seededRandom(SEED);
          try {
            const bonus = highestClearedBonus(scaled);
            bonuses.push(bonus);
            if (!base.has(player.userId)) base.set(player.userId, bonus);
            deltas.push(bonus - base.get(player.userId)!);
          } finally {
            Math.random = originalRandom;
          }
        }
        const sorted = [...bonuses].sort((a, b) => a - b);
        const at = (p: number) => sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))];
        console.log(`   [성소] 전체 HP ×${mult} · ${pvePlayers.length}명 최고 가산치 10%/중앙/90%: ${at(0.1)}/${at(0.5)}/${at(0.9)}` +
          ` · 기준 대비 평균 ${(deltas.reduce((sum, value) => sum + value, 0) / Math.max(1, deltas.length)).toFixed(1)} · 오른 인원 ${deltas.filter((value) => value > 0).length}명`);
      }
    }
    if (process.argv.includes("--actual-only")) return;
  }

  const reference = new Map<string, { atk: number; hp: number; bonus?: number }>();
  for (const days of DAYS) {
    for (const candidate of HP_CANDIDATES) {
      const projected = rows.map((row) => ({
        ...row,
        saves: {
          ...row.saves,
          "character.v2": withLevel100(row.saves["character.v2"]),
          "proficiency.v2": projectProficiency(row, candidate, days),
        },
      }));
      const arenaPlayers = await derivePlayers(projected.map((row) => ({ ...row, saves: arenaSaves(row.saves) })));
      const bracket = arenaPlayers.filter((player) => bracketIds.has(player.userId));
      const isReference = days === DAYS[0] && candidate === HP_CANDIDATES[0];
      const atkChange: number[] = [], hpChange: number[] = [], ratioChange: number[] = [];
      for (const player of bracket) {
        const atk = primaryAttack(player), hp = player.combat.maxHp;
        if (isReference) reference.set(player.userId, { atk, hp });
        const ref = reference.get(player.userId)!;
        atkChange.push(atk / ref.atk - 1);
        hpChange.push(hp / ref.hp - 1);
        ratioChange.push((atk / hp) / (ref.atk / ref.hp) - 1);
      }
      const signed = (value: number) => `${value >= 0 ? "+" : ""}${(value * 100).toFixed(1)}%`;
      console.log(
        `${String(days).padStart(3)}일 · ${candidate.label} · 본선 ${bracket.length}명 공격 중앙 ${Math.round(median(bracket.map(primaryAttack)))} (${signed(median(atkChange))})` +
        ` · HP 중앙 ${Math.round(median(bracket.map((p) => p.combat.maxHp)))} (${signed(median(hpChange))})` +
        ` · 공격/HP 비 변화 중앙 ${signed(median(ratioChange))}`,
      );
      if (!NO_PVP) {
        for (const variant of ARENA_VARIANTS) console.log(`      아레나 ${variant.label} · ${arenaLeague(bracket, variant)}`);
      }
      if (PVE) {
        const pvePlayers = await derivePlayers(projected);
        const bonuses: number[] = [], deltas: number[] = [];
        const originalRandom = Math.random;
        for (const player of pvePlayers) {
          Math.random = seededRandom(SEED);
          try {
            const bonus = highestClearedBonus(player);
            bonuses.push(bonus);
            const key = `pve:${player.userId}`;
            if (isReference) reference.set(key, { atk: 0, hp: 0, bonus });
            deltas.push(bonus - (reference.get(key)?.bonus ?? bonus));
          } finally {
            Math.random = originalRandom;
          }
        }
        const sorted = [...bonuses].sort((a, b) => a - b);
        const at = (p: number) => sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))];
        console.log(
          `      성소 ${pvePlayers.length}명 최고 가산치 10%/중앙/90%: ${at(0.1)}/${at(0.5)}/${at(0.9)}` +
          ` · 기준 대비 평균 ${(deltas.reduce((sum, value) => sum + value, 0) / Math.max(1, deltas.length)).toFixed(1)}` +
          ` · 오른 인원 ${deltas.filter((value) => value > 0).length}명`,
        );
      }
    }
  }
}

void main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
