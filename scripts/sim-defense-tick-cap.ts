// 전투 틱 상한과 방어·반격·회복 구성의 관계를 운영 스냅숏으로 잰다.
// 입력은 읽기 전용으로 받은 익명 스냅숏(JSON 배열: { user_id: md5, qr, saves })이며 DB·네트워크에 접근하지 않는다.
// 틱 상한과 반격 계수는 측정할 때만 전투 코드를 임시로 고쳐서 바꾼다(커밋하지 않는다).
//   combatTimeline.ts: ATB_TIMELINE_TICK_CAP = Number(process.env.SIM_TICK_CAP) || 6_000
//   martialCounter.ts: 반격 원량에 방어력 × SIM_COUNTER_DEF_COEF를 더하고 활력 몫에 SIM_COUNTER_VIT_MULT를 곱한다
// 임시 수정이 없으면 두 환경 변수는 아무 효과가 없고 현재 규칙 그대로 잰다.
// 2026-12-13에 이 측정 뒤 상한은 6,000틱, 반격 원량의 방어력 계수는 200%로 정해져 코드에 들어갔다.
// 실행(워크트리 루트):
//   export NEXT_PUBLIC_V2_CORE_LOOP_V2=true NEXT_PUBLIC_V2_ATB_SKILLS=true NEXT_PUBLIC_V2_SKILL_PROC_IN_PATTERN=true
//   SIM_TICK_CAP=3000 NODE_PATH=./scripts/server-only-stub npx tsx scripts/sim-defense-tick-cap.ts <snapshot.json> <out.json> [profile|pve|arena|probe]
// profile: 계정별 행동 간격·반격·회복 스킬 요약. pve: 미개척지(자기 난이도와 +10)·토벌전·숙련의 탑·태초의 성소.
// arena: 본선 진출자 리그전의 시간 초과. probe: SIM_KEYS 계정을 본선 진출자(또는 SIM_OPP=near로 숙련도가 가까운 계정)와 붙인다.
// 씨앗이 계정 순번에 묶여 있어 탑·미개척지는 같은 SIM_KEYS로 돌린 실행끼리만 견준다.
// 환경 변수: SIM_TURN_SCALE(탑 80·성소 100 턴 제한 배율, 기본 1), SIM_TOP(전투력 순 상위 몇 명, 기본 전원), SIM_KEYS(계정 키 앞 6자리 쉼표 목록)
import { readFileSync, writeFileSync } from "node:fs";
import { derivePlayerCombatV2FromSaves, type SavedCharacterV2 } from "../src/lib/server/derivePlayerCombatV2";
import { LIMITED_RECOVERY_SKILL_IDS, parseV2SkillsState, V2_SKILLS, type LimitedRecoverySkillId, type V2SkillsState } from "../src/adventure/data/v2/v2Skills";
import { MASTERY_TOWER_MAX_FLOOR, masteryTowerGuardianForFloor } from "../src/adventure/data/v2/masteryTower";
import { sanitizeCombatLoadout } from "../src/lib/server/v2Skills";
import { codexSpBonusFromRaw } from "../src/lib/server/codexSpBonus";
import { jobUnlockContextFromSaves } from "../src/lib/server/jobUnlockContext";
import { parseClaimed } from "../src/lib/server/v2QuestContext";
import { parseProficiency, totalCumLevel } from "../src/adventure/data/v2/proficiency";
import { jobDisplayName, parseV2Class } from "../src/adventure/data/v2/classes";
import { resolveBattle } from "../src/adventure/v2/combat/engine";
import { resolveBattlePvP } from "../src/adventure/v2/combat/engine-pvp";
import { pickAutoAction } from "../src/adventure/v2/combat/pickAutoAction";
import { autoDuelContext } from "../src/adventure/v2/combat/duelOptions";
import { ATB_TIMELINE_TICK_CAP, actionInterval } from "../src/adventure/v2/combat/combatTimeline";
import { createCombatDiagnostics, withCombatDiagnostics } from "../src/adventure/v2/combat/combatDiagnostics";
import { ARENA_DAMAGE_MULTIPLIER, ARENA_HEALING_MULTIPLIER, ARENA_SUSTAIN_MULTIPLIER, withArenaMaxHp } from "../src/lib/server/arena";
import { resolveGuildRaidBattle } from "../src/lib/server/guildRaidBattle";
import { withSeededRandom } from "./sim-v2-coop-boss";
import { unexploredBaseProxyMonsters, unexploredSpecialMonsters } from "../src/adventure/data/v2/unexploredSimulationMonsters";
import type { UnexploredSimulationDifficulty } from "../src/adventure/data/v2/unexploredSimulationBalance";
import { parseUnexploredSave } from "../src/adventure/data/v2/unexploredState";
import { deriveUnexploredEffects } from "../src/adventure/data/v2/unexploredTree";
import { stormExpeditionEnemy } from "../src/adventure/data/v2/stormExpedition";
import {
  DEFAULT_SANCTUARY_AUTO_PREFERENCES, advanceSanctuary, createSanctuaryActive, pickSanctuaryAutoChoice, sanctuaryNode,
} from "../src/adventure/data/v2/sanctuaryDungeon";
import { applyBattleBonuses, applyChoice, consumeBattleEffects, stormEffectiveMaxMp } from "../src/lib/server/expeditionEffects";
import { loadoutEquipmentForApply, loadoutSkillsForApply, parseActiveArenaLoadout } from "../src/adventure/data/v2/arenaLoadout";
import { parseEquipmentSave } from "../src/adventure/data/v2/v2Equipment";

type SaveMap = Record<string, unknown>;
type SnapshotRow = { user_id: string; qr: number | null; saves: SaveMap };
type Prepared = {
  key: string; qr: number | null; rank: number; difficulty: number; job: string; saves: SaveMap;
  character: SavedCharacterV2; skills: V2SkillsState;
  combat: NonNullable<ReturnType<typeof derivePlayerCombatV2FromSaves>>;
};

const SEED = 20261213;
const TURN_SCALE = Number(process.env.SIM_TURN_SCALE ?? 1);
const TOWER_TURNS = Math.round(80 * TURN_SCALE);
const SANCTUARY_TURNS = Math.round(100 * TURN_SCALE);
const SANCTUARY_RUNS = Number(process.env.SIM_S_RUNS ?? 2);
const SANCTUARY_STEP = Number(process.env.SIM_S_STEP ?? 32);
const U_MONSTERS = Number(process.env.SIM_U_MONSTERS ?? 12);
const U_TRIALS = Number(process.env.SIM_U_TRIALS ?? 3);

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

function loadoutOf(saves: SaveMap, character: SavedCharacterV2): V2SkillsState {
  const codexBonus = codexSpBonusFromRaw(saves["fishing-codex.v1"], saves["equipment-codex.v1"]);
  const unlockContext = jobUnlockContextFromSaves({
    farmRaw: saves["farm.v2"], cookingRaw: saves["cooking.v2"], woodcuttingRaw: saves["woodcutting-log.v1"],
    miningRaw: saves["mining-log.v1"], completedQuestIds: parseClaimed(saves["guide-quests.v2"]),
  });
  return sanitizeCombatLoadout(parseV2SkillsState(saves["skills.v2"]), character, saves["proficiency.v2"], codexBonus.total, unlockContext);
}

function difficultyOf(saves: SaveMap): number {
  const character = saves["character.v2"] as { unexplored?: unknown } | undefined;
  const save = parseUnexploredSave(character?.unexplored);
  const preset = save.nodePresets[save.activePresetIndex] ?? save.selectedNodeIds;
  return deriveUnexploredEffects(preset, save.difficultyCaps[save.activePresetIndex]).difficulty;
}

function prepare(rows: readonly SnapshotRow[], arena = false): Prepared[] {
  const out: Prepared[] = [];
  for (const row of rows) {
    const saves = arena ? arenaSaves(row.saves) : row.saves;
    const character = saves["character.v2"] as (SavedCharacterV2 & { specChoice?: unknown; level?: number }) | undefined;
    if (!character || Number(character.level) < 100) continue;
    const skills = loadoutOf(saves, character);
    const combat = derivePlayerCombatV2FromSaves({
      character, equipmentSave: saves["equipment.v2"], proficiencyRaw: saves["proficiency.v2"], skillsRaw: skills,
    });
    if (!combat) continue;
    out.push({
      key: row.user_id.slice(0, 6), qr: row.qr, rank: totalCumLevel(parseProficiency(saves["proficiency.v2"])),
      difficulty: difficultyOf(saves),
      job: jobDisplayName(parseV2Class(character.class), typeof character.specChoice === "string" ? character.specChoice : null),
      saves, character, skills, combat,
    });
  }
  return out.sort((a, b) => b.rank - a.rank);
}

/** 아레나용 세이브: 아레나 세팅의 장비·스킬을 입히고 음식 효과를 뺀다(운영 본선과 같은 조건). */
function arenaSaves(saves: SaveMap): SaveMap {
  const loadout = parseActiveArenaLoadout(saves["arena-loadouts.v2"]);
  const character = { ...(saves["character.v2"] as Record<string, unknown>), activeFoodBuff: undefined };
  if (!loadout) return { ...saves, "character.v2": character };
  const { owned } = parseEquipmentSave(saves["equipment.v2"]);
  const skills = parseV2SkillsState(saves["skills.v2"]);
  return {
    ...saves, "character.v2": character,
    "equipment.v2": { owned, equipped: loadoutEquipmentForApply(loadout, new Set(owned.map((item) => item.iid))) },
    "skills.v2": { ...skills, equipped: loadoutSkillsForApply(loadout, skills.learned), pattern: loadout.pattern ?? undefined },
  };
}

function profile(player: Prepared) {
  const combat = player.combat.player as Record<string, unknown>;
  const num = (key: string) => Number(combat[key] ?? 0) || 0;
  const equipped = player.skills.equipped.map((id) => V2_SKILLS[id]).filter(Boolean);
  const effectKinds = (def: (typeof equipped)[number]): string[] => def.effects.map((effect) => effect.kind);
  const heals = equipped.filter((def) => effectKinds(def).some((kind) => kind === "heal" || kind === "healFromDamage")).map((def) => def.name);
  const shields = equipped.filter((def) => effectKinds(def).includes("shield")).map((def) => def.name);
  const limited = player.skills.equipped.filter((id) => (LIMITED_RECOVERY_SKILL_IDS as readonly string[]).includes(id)).map((id) => V2_SKILLS[id].name);
  const sustainKeys = Object.keys(combat).filter((key) => /lifesteal|regen/i.test(key) && !/^mp|Mp/.test(key) && typeof combat[key] === "number" && (combat[key] as number) > 0);
  return {
    key: player.key, qr: player.qr, rank: player.rank, job: player.job, difficulty: player.difficulty,
    interval: actionInterval(num("spd")), atk: Math.max(num("atk"), num("magicAtk")), def: num("def"), magicDef: num("magicDef"), maxHp: player.combat.maxHp,
    counterPct: num("passiveCounterChancePct"), thornsDefPct: num("thornsDefPct"),
    heals, shields, limited, sustain: Object.fromEntries(sustainKeys.map((key) => [key, combat[key]])),
  };
}

function fighter(player: Prepared) {
  return { ...player.combat.player, hp: player.combat.maxHp, mp: player.combat.player.maxMp ?? 0 };
}

const monsterCache = new Map<number, ReturnType<typeof unexploredBaseProxyMonsters>>();
function sampledMonsters(difficulty: UnexploredSimulationDifficulty) {
  const cached = monsterCache.get(difficulty);
  if (cached) return cached;
  const all = [...unexploredBaseProxyMonsters(difficulty), ...unexploredSpecialMonsters(difficulty, "stats"), ...unexploredSpecialMonsters(difficulty, "mechanics")];
  const stride = Math.max(1, all.length / U_MONSTERS);
  const picked = Array.from({ length: Math.min(all.length, U_MONSTERS) }, (_, index) => all[Math.floor(index * stride)]);
  monsterCache.set(difficulty, picked);
  return picked;
}

function unexplored(player: Prepared, index: number, difficulty: number) {
  const clamped = Math.max(90, Math.min(130, Math.floor(difficulty / 5) * 5)) as UnexploredSimulationDifficulty;
  let wins = 0, timeouts = 0, battles = 0, winTurns = 0;
  sampledMonsters(clamped).forEach((entry, monsterIndex) => {
    for (let trial = 0; trial < U_TRIALS; trial += 1) {
      const result = resolveBattle(fighter(player), entry.monster, "측정", {
        pickAction: (state) => pickAutoAction(state, { rules: [], potions: {} }), potions: {}, v2Skills: player.skills,
        depth: entry.difficulty, logMode: "summary", random: seededRandom(SEED + index * 100_000 + monsterIndex * 1_000 + trial),
      });
      battles += 1;
      if (result.outcome === "win") { wins += 1; winTurns += result.turns; } else if (result.endReason === "timeout") timeouts += 1;
    }
  });
  return { difficulty: clamped, winRate: wins / battles, timeoutRate: timeouts / battles, turnsPerWin: wins ? winTurns / wins : 0 };
}

function raid(player: Prepared, index: number) {
  let damage = 0, died = 0, turns = 0;
  for (let trial = 0; trial < 3; trial += 1) {
    const result = withSeededRandom(SEED + index * 1_000 + trial, () => resolveGuildRaidBattle({
      bossId: "canyon_predator_raid", player: player.combat.player, playerMaxHp: player.combat.maxHp, skills: player.skills, playerName: "측정",
    }));
    damage += result.damageDealt / 3; turns += result.turns / 3; if (result.diedEarly) died += 1;
  }
  return { damage: Math.round(damage), died, turns: Math.round(turns) };
}

function tower(player: Prepared, index: number) {
  const best = Number((player.saves["mastery-tower.v1"] as { lifetimeBestFloor?: number } | undefined)?.lifetimeBestFloor ?? 0);
  let floor = Math.max(1, best - 12), wallTimeouts = 0, wallLosses = 0;
  for (; floor <= MASTERY_TOWER_MAX_FLOOR; floor += 1) {
    let wins = 0, timeouts = 0;
    for (let trial = 0; trial < 3; trial += 1) {
      const battle = resolveBattle(fighter(player), masteryTowerGuardianForFloor(floor), "측정", {
        pickAction: (state) => pickAutoAction(state, { rules: [], potions: {} }), potions: {}, v2Skills: player.skills,
        maxTurns: TOWER_TURNS, logMode: "summary", random: seededRandom(SEED + index * 100_000 + floor * 10 + trial),
      });
      if (battle.outcome === "win") wins += 1; else if (battle.endReason === "timeout") timeouts += 1;
    }
    if (wins < 2) { wallTimeouts = timeouts; wallLosses = 3 - wins; break; }
  }
  return { floor: floor - 1, liveBest: best, wallTimeouts, wallLosses };
}

function sanctuaryRun(player: Prepared, depthBonus: number): { clear: boolean; timeout: boolean } {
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
    const self = applyBattleBonuses({ ...base, hp: Math.min(maxHp, active.hp), mp: Math.min(maxMp, active.mp), maxHp, maxMp }, active, kind);
    const used = new Set(active.usedRecoverySkillIds);
    const skills = { ...player.skills, equipped: player.skills.equipped.filter((id) => !used.has(id as LimitedRecoverySkillId)) };
    const battle = resolveBattle(self, stormExpeditionEnemy("wreckage", kind, active.encounterIndex, depthBonus), "측정", {
      pickAction: (state) => pickAutoAction(state, { rules: [], potions: {} }), potions: {}, v2Skills: skills, maxTurns: SANCTUARY_TURNS,
      logMode: "summary", isBoss: kind === "guardian" || kind === "final_boss",
    });
    if (battle.outcome !== "win") return { clear: false, timeout: battle.endReason === "timeout" };
    const next = advanceSanctuary({
      ...active, maxHp, maxMp,
      hp: Math.min(maxHp, Math.max(0, battle.finalState.playerHp) + (active.boons.includes("victory_vigor") ? Math.floor(maxHp * 0.08) : 0)),
      mp: Math.max(0, battle.finalState.playerMp), defeatedCount: active.defeatedCount + 1,
      nextBattleEffects: consumeBattleEffects(active.nextBattleEffects, kind),
      usedRecoverySkillIds: [...new Set([...active.usedRecoverySkillIds, ...LIMITED_RECOVERY_SKILL_IDS.filter((id) => (battle.finalState.v2SkillCooldowns[id] ?? 0) > 0)])],
    });
    if (!next) return { clear: true, timeout: false };
    active = next;
  }
}

function sanctuary(player: Prepared) {
  let best = -1, wallTimeouts = 0, wallLosses = 0;
  const original = Math.random;
  Math.random = seededRandom(SEED);
  try {
    for (const bonus of [0, ...Array.from({ length: Math.ceil(960 / SANCTUARY_STEP) + 1 }, (_, i) => 24 + i * SANCTUARY_STEP)]) {
      let clears = 0, timeouts = 0;
      for (let run = 0; run < SANCTUARY_RUNS; run += 1) {
        const result = sanctuaryRun(player, bonus);
        if (result.clear) clears += 1; else if (result.timeout) timeouts += 1;
      }
      if (clears * 2 < SANCTUARY_RUNS) { wallTimeouts = timeouts; wallLosses = SANCTUARY_RUNS - clears; break; }
      best = bonus;
    }
  } finally { Math.random = original; }
  return { bonus: best, wallTimeouts, wallLosses };
}

function arenaLeague(players: Prepared[]) {
  const stat = new Map(players.map((player) => [player.key, { wins: 0, games: 0, timeouts: 0, timeoutWins: 0 }]));
  let games = 0, timeouts = 0;
  const turns: number[] = [];
  for (let i = 0; i < players.length; i += 1) for (let j = i + 1; j < players.length; j += 1) for (let game = 0; game < 2; game += 1) {
    const [a, b] = game % 2 === 0 ? [players[i], players[j]] : [players[j], players[i]];
    const battle = resolveBattlePvP(withArenaMaxHp(a.combat.player, a.combat.maxHp), withArenaMaxHp(b.combat.player, b.combat.maxHp), "가", "나", {
      ...autoDuelContext(), random: seededRandom(SEED + i * 10_000 + j * 100 + game),
      damageMultiplier: ARENA_DAMAGE_MULTIPLIER, sustainMultiplier: ARENA_SUSTAIN_MULTIPLIER, healingMultiplier: ARENA_HEALING_MULTIPLIER,
      v2Skills: { p1: a.skills, p2: b.skills },
    });
    const timeout = battle.finalState.log.some((entry) => typeof entry.text === "string" && entry.text.includes("틱 경과"));
    games += 1; turns.push(battle.turns);
    const sa = stat.get(a.key)!, sb = stat.get(b.key)!;
    sa.games += 1; sb.games += 1;
    if (timeout) { timeouts += 1; sa.timeouts += 1; sb.timeouts += 1; }
    if (battle.outcome === "p1_win") { sa.wins += 1; if (timeout) sa.timeoutWins += 1; }
    else if (battle.outcome === "p2_win") { sb.wins += 1; if (timeout) sb.timeoutWins += 1; }
    else { sa.wins += 0.5; sb.wins += 0.5; }
  }
  turns.sort((x, y) => x - y);
  return { games, timeouts, medianTurns: turns[Math.floor(turns.length / 2)], players: Object.fromEntries(stat) };
}

/** 지정한 계정(아레나 세팅)을 본선 진출자 전원과 붙여 승률·시간 초과·피해 출처를 본다. */
function probe(player: Prepared, opponents: Prepared[], index: number) {
  let wins = 0, games = 0, timeouts = 0, timeoutWins = 0, turns = 0, dealt = 0, taken = 0;
  const sources = new Map<string, number>();
  opponents.forEach((foe, foeIndex) => {
    if (foe.key === player.key) return;
    for (let game = 0; game < 2; game += 1) {
      const selfFirst = game % 2 === 0;
      const self = withArenaMaxHp(player.combat.player, player.combat.maxHp), other = withArenaMaxHp(foe.combat.player, foe.combat.maxHp);
      const diagnostics = createCombatDiagnostics();
      const battle = withCombatDiagnostics(diagnostics, () => resolveBattlePvP(selfFirst ? self : other, selfFirst ? other : self, "가", "나", {
        ...autoDuelContext(), random: seededRandom(SEED + index * 10_000 + foeIndex * 100 + game),
        damageMultiplier: ARENA_DAMAGE_MULTIPLIER, sustainMultiplier: ARENA_SUSTAIN_MULTIPLIER, healingMultiplier: ARENA_HEALING_MULTIPLIER,
        v2Skills: selfFirst ? { p1: player.skills, p2: foe.skills } : { p1: foe.skills, p2: player.skills },
      }));
      const me = selfFirst ? "p1" : "p2", them = selfFirst ? "p2" : "p1";
      const timeout = battle.finalState.log.some((entry) => typeof entry.text === "string" && entry.text.includes("틱 경과"));
      games += 1; turns += battle.turns;
      if (timeout) timeouts += 1;
      if (battle.outcome === `${me}_win`) { wins += 1; if (timeout) timeoutWins += 1; } else if (battle.outcome === "draw") wins += 0.5;
      for (const row of diagnostics.snapshot()) {
        if (row.metric !== "hp_damage") continue;
        if (row.target === them) { dealt += row.total; sources.set(row.source, (sources.get(row.source) ?? 0) + row.total); }
        if (row.target === me) taken += row.total;
      }
    }
  });
  const top = [...sources.entries()].sort((x, y) => y[1] - x[1]).slice(0, 6).map(([source, total]) => `${source} ${Math.round((total / Math.max(1, dealt)) * 100)}%`);
  return {
    key: player.key, job: player.job, games, winRate: wins / games, timeouts, timeoutWins, turns: Math.round(turns / games),
    dealtPerGame: Math.round(dealt / games), takenPerGameHpX: Number((taken / games / (player.combat.maxHp * 3)).toFixed(2)), top,
  };
}

/** SIM_FORCE_COUNTER=68: 고른 계정에 반격 확률을 SP 비용 없이 얹어 본다(상위 계정이 반격을 달았을 때의 상한선). */
const FORCE_COUNTER = Number(process.env.SIM_FORCE_COUNTER ?? 0);
function forced(player: Prepared): Prepared {
  if (!FORCE_COUNTER) return player;
  const combatPlayer = { ...player.combat.player, passiveCounterChancePct: FORCE_COUNTER, passiveCounterVitCoef: 1 };
  return { ...player, combat: { ...player.combat, player: combatPlayer } as Prepared["combat"] };
}

const [snapshotPath, outPath, mode = "pve"] = process.argv.slice(2);
if (!snapshotPath || !outPath) throw new Error("사용법: sim-defense-tick-cap.ts <snapshot.json> <out.json> [profile|pve|arena]");
const rows = JSON.parse(readFileSync(snapshotPath, "utf8")) as SnapshotRow[];
const keys = process.env.SIM_KEYS ? new Set(process.env.SIM_KEYS.split(",")) : null;
let players = prepare(rows);
if (process.env.SIM_TOP) players = players.slice(0, Number(process.env.SIM_TOP));
if (keys) players = players.filter((player) => keys.has(player.key)).map(forced);
console.log(`틱 상한 ${ATB_TIMELINE_TICK_CAP} · 탑 ${TOWER_TURNS}턴 · 성소 ${SANCTUARY_TURNS}턴 · Lv.100 ${players.length}명 · ${mode}`);

if (mode === "profile") {
  writeFileSync(outPath, JSON.stringify(players.map(profile)));
} else if (mode === "probe") {
  const finalists = prepare(rows.filter((row) => row.qr != null), true);
  const picked = prepare(rows, true).filter((player) => keys?.has(player.key)).map(forced);
  // SIM_OPP=near: 숙련도가 가장 가까운 계정 SIM_OPP_N명(기본 24)과 붙인다. 기본은 본선 진출자 전원.
  const everyone = prepare(rows, true);
  const near = (player: Prepared) => everyone.filter((foe) => foe.key !== player.key)
    .sort((x, y) => Math.abs(Math.log(x.rank / player.rank)) - Math.abs(Math.log(y.rank / player.rank))).slice(0, Number(process.env.SIM_OPP_N ?? 24));
  const out = picked.map((player, index) => probe(player, process.env.SIM_OPP === "near" ? near(player) : finalists, index));
  for (const row of out) console.log(JSON.stringify(row));
  writeFileSync(outPath, JSON.stringify(out));
} else if (mode === "arena") {
  const finalists = prepare(rows.filter((row) => row.qr != null), true);
  const league = arenaLeague(finalists);
  console.log(`본선 ${finalists.length}명 ${league.games}판 · 시간 초과 ${league.timeouts}판 · 행동 수 중앙 ${league.medianTurns}`);
  writeFileSync(outPath, JSON.stringify({ cap: ATB_TIMELINE_TICK_CAP, ...league }));
} else {
  const only = new Set((process.env.SIM_PARTS ?? "unexplored,raid,tower,sanctuary").split(","));
  const out = players.map((player, index) => {
    const started = Date.now();
    const row = {
      key: player.key,
      ...(only.has("unexplored") ? { own: unexplored(player, index, Math.min(player.difficulty, 130)), wall: unexplored(player, index, Math.min(player.difficulty + 10, 130)) } : {}),
      ...(only.has("raid") ? { raid: raid(player, index) } : {}),
      ...(only.has("tower") ? { tower: tower(player, index) } : {}),
      ...(only.has("sanctuary") ? { sanctuary: sanctuary(player) } : {}),
    };
    console.log(`${index + 1}/${players.length} ${player.key} ${player.job} ${((Date.now() - started) / 1000).toFixed(0)}s ${JSON.stringify(row).slice(0, 400)}`);
    return row;
  });
  writeFileSync(outPath, JSON.stringify({ cap: ATB_TIMELINE_TICK_CAP, towerTurns: TOWER_TURNS, sanctuaryTurns: SANCTUARY_TURNS, players: out }));
}
