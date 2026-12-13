// 숙련도 차이가 스탯·HP·공격력·표시 전투력에 얼마나 반영되는지 운영 스냅숏으로 본다.
// 스냅숏은 이름·이메일 없이 내려받은 JSONL(한 줄에 { user_id: md5, saves })이며 DB에 접속하지 않는다.
// 계정마다 (1) 지금 값과 (2) 가정별 "다음 생애 Lv.100 기대값"을 만든다. 성장 식은 sim-hp-growth-tail.ts의
// projectProficiency와 같고, 가정은 SCENARIOS(JSON 배열)로 바꾼다:
//   mastery: 스탯별 숙련도 배율 · capMode: same(한계 그대로) | sqrt(포인트도 같은 배율로 벌었다고 보고 한계 이득 ×√배율) | free(한계 없음)
//   tailScale: 레벨업 성장 선형 항의 분모(현행 200,000) · capScale: 한계 이득 배율 · capPerMastery: 한계에 숙련도 ÷ n을 더함
//   hpAll: 레벨당 HP에 (여섯 스탯 숙련도 평균 ÷ 20만) × n을 더함(HP 성장 단계 하나가 1)
// 실행: set -a; source <(grep "^NEXT_PUBLIC_V2" .env.production); set +a;
//   NODE_PATH=./scripts/server-only-stub node_modules/.bin/tsx scripts/sim-mastery-gap.ts <snapshot.jsonl> <out.json>
import { readFileSync, writeFileSync } from "node:fs";
import { EMBLEM_GROWTH_MAX, parseEmblemState } from "../src/adventure/data/v2/emblems";
import { capGain, effectiveStatCap, parseProficiency, usablePoints, totalCapGains } from "../src/adventure/data/v2/proficiency";
import { masteryGrowthBonus, statGrowthMasteryTotals } from "../src/adventure/data/v2/statGrowthMastery";
import { computeStatFloors } from "../src/adventure/data/v2/statGrowth";
import { lifeResourceRanges } from "../src/adventure/data/v2/lifeResourceGrowth";
import { V2_STAT_KEYS, type V2StatKey } from "../src/adventure/data/v2/v2StatKeys";
import { derivePlayerCombatV2FromSaves } from "../src/lib/server/derivePlayerCombatV2FromSaves";
import { derivePowerScore } from "../src/adventure/data/v2/power";
import { powerInputFromPlayer } from "../src/lib/server/playerPowerInput";
import { jobDisplayName, parseV2Class } from "../src/adventure/data/v2/classes";

type StatMap = Record<V2StatKey, number>;
type CharacterSave = { level?: number; class?: unknown; specChoice?: unknown; emblems?: unknown } & Record<string, unknown>;
type Row = { user_id: string; saves: Record<string, unknown> };
const characterOf = (row: Row) => row.saves["character.v2"] as CharacterSave | undefined;
const proficiencyOf = (row: Row) => row.saves["proficiency.v2"] as Record<string, unknown> | undefined;
const statMap = (fn: (stat: V2StatKey) => number) => Object.fromEntries(V2_STAT_KEYS.map((s) => [s, fn(s)])) as StatMap;
const rows: Row[] = readFileSync(process.argv[2], "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
const OUT = process.argv[3];

type Scenario = { label: string; mastery: number; capMode: "same" | "sqrt" | "free"; tailScale: number; logMult?: number; hpAll?: number; hpSv?: number; capFlat?: number; capScale?: number; capPerMastery?: number; hpMult?: number };

function project(row: Row, sc: Scenario) {
  const raw = proficiencyOf(row);
  const prof = parseProficiency(raw);
  const emblems = parseEmblemState(characterOf(row)?.emblems);
  const emblemAvg = statMap(() => 0);
  for (const iid of emblems.slots) {
    const e = emblems.owned.find((x) => x.iid === iid);
    if (e && e.kind !== "hp" && e.kind !== "mp") emblemAvg[e.kind] += EMBLEM_GROWTH_MAX.stat[e.grade] / 2;
  }
  const base = statGrowthMasteryTotals(prof);
  const totals = statMap((s) => base[s] * sc.mastery);
  const bonus = (m: number) => (sc.logMult ?? 1) * masteryGrowthBonus(m);
  const start = statMap((s) => 15 + Math.floor(22 * masteryGrowthBonus(totals[s])));
  const natural = statMap((s) => start[s] + 99 * ((1 + bonus(totals[s]) + totals[s] / sc.tailScale) / 2 + emblemAvg[s]));
  const gainScale = sc.capMode === "sqrt" ? Math.sqrt(sc.mastery) : 1;
  const caps = statMap((s) => Math.round(capGain(prof, s) * gainScale * (sc.capScale ?? 1) + (sc.capFlat ?? 0) + (sc.capPerMastery ? totals[s] / sc.capPerMastery : 0)));
  const capOf = (s: V2StatKey) => (sc.capMode === "free" ? 1e9 : effectiveStatCap(caps[s]));
  const final = statMap((s) => Math.round(Math.min(capOf(s), natural[s])));
  const grown = statMap((s) => Math.max(0, final[s] - start[s]));
  const capsOut = sc.capMode === "free" ? statMap((s) => Math.max(caps[s], final[s])) : caps;
  const ranges = lifeResourceRanges({ strFloor: start.str, vitCap: effectiveStatCap(capsOut.vit), spiFloor: start.spi, intCap: effectiveStatCap(capsOut.int) });
  const mean = V2_STAT_KEYS.reduce((sum, s) => sum + totals[s], 0) / V2_STAT_KEYS.length;
  const hpExtra = (sc.hpAll ?? 0) * (mean / 200_000) + (sc.hpSv ?? 0) * (totals.str / 200_000 + totals.vit / 400_000);
  const hpPerLevel = (ranges.hpPerLevel.min + ranges.hpPerLevel.max) / 2 + 3 * masteryGrowthBonus(totals.str) + (3 * masteryGrowthBonus(totals.vit)) / 2 + hpExtra;
  const mpPerLevel = (ranges.mpPerLevel.min + ranges.mpPerLevel.max) / 2 + 0.1 * masteryGrowthBonus(totals.spi) + (0.1 * masteryGrowthBonus(totals.int)) / 2;
  const life = prof.lifeResourceGrowth;
  const lifeResourceGrowth = life ? { ...life, rolledLevel: 100, gainedHp: Math.round(99 * hpPerLevel), gainedMp: Math.round(99 * mpPerLevel) } : undefined;
  const proficiencyRaw = { ...raw, caps: capsOut, grown, lifeStartStats: start, ...(lifeResourceGrowth ? { lifeResourceGrowth } : {}) };
  const character = { ...characterOf(row), level: 100, hp: undefined, mp: undefined, activeFoodBuff: undefined };
  const combat = derivePlayerCombatV2FromSaves({ character, equipmentSave: row.saves["equipment.v2"], proficiencyRaw, skillsRaw: row.saves["skills.v2"], includeCookingBuff: false });
  if (!combat) return null;
  const capped = V2_STAT_KEYS.filter((s) => natural[s] >= capOf(s)).length;
  return {
    final, natural: statMap((s) => Math.round(natural[s])), caps: statMap((s) => effectiveStatCap(caps[s])), capped,
    statSum: V2_STAT_KEYS.reduce((sum, s) => sum + final[s], 0),
    atk: Math.round(Math.max(combat.player.atk ?? 0, combat.player.magicAtk ?? 0)), def: Math.round(combat.player.def), spd: Math.round(combat.player.spd),
    maxHp: combat.maxHp, maxMp: combat.player.maxMp ?? 0,
    power: derivePowerScore(powerInputFromPlayer(combat.player, combat.maxHp, combat.player.maxMp)),
  };
}

const SCENARIOS: Scenario[] = JSON.parse(process.env.SCENARIOS ?? "null") ?? [
  { label: "현행", mastery: 1, capMode: "same", tailScale: 200_000 },
  { label: "숙련도 절반(한계 그대로)", mastery: 0.5, capMode: "same", tailScale: 200_000 },
  { label: "숙련도 2배(한계 그대로)", mastery: 2, capMode: "same", tailScale: 200_000 },
  { label: "숙련도 2배(한계도 포인트 2배만큼)", mastery: 2, capMode: "sqrt", tailScale: 200_000 },
  { label: "현행·한계 없음", mastery: 1, capMode: "free", tailScale: 200_000 },
  { label: "숙련도 2배·한계 없음", mastery: 2, capMode: "free", tailScale: 200_000 },
];

const out: unknown[] = [];
for (const row of rows) {
  const ch = characterOf(row); const raw = proficiencyOf(row);
  if (!ch || !raw) continue;
  const prof = parseProficiency(raw);
  const mastery = Object.values(prof.jobCumLevel ?? {}).reduce((sum: number, v) => sum + Math.max(0, Math.floor(Number(v) || 0)), 0);
  const totals = statGrowthMasteryTotals(prof);
  const floors = computeStatFloors(prof);
  const nowStats = statMap((s) => Math.min(effectiveStatCap(capGain(prof, s)), (floors[s] ?? 0) + (prof.grown?.[s] ?? 0)));
  const actual = derivePlayerCombatV2FromSaves({ character: ch, equipmentSave: row.saves["equipment.v2"], proficiencyRaw: raw, skillsRaw: row.saves["skills.v2"], includeCookingBuff: false });
  if (!actual) continue;
  const scen = Object.fromEntries(SCENARIOS.map((sc) => [sc.label, project(row, sc)]));
  out.push({
    key: row.user_id, level: ch.level, job: jobDisplayName(parseV2Class(ch.class), typeof ch.specChoice === "string" ? ch.specChoice : null),
    mastery, statMastery: statMap((s) => Math.round(totals[s])), points: usablePoints(prof), capGains: Math.round(totalCapGains(prof)),
    now: { stats: nowStats, caps: statMap((s) => effectiveStatCap(capGain(prof, s))), maxHp: actual.maxHp,
      atk: Math.round(Math.max(actual.player.atk ?? 0, actual.player.magicAtk ?? 0)),
      power: derivePowerScore(powerInputFromPlayer(actual.player, actual.maxHp, actual.player.maxMp)) },
    scen,
  });
}
writeFileSync(OUT, JSON.stringify(out));
console.log("rows", rows.length, "out", out.length);
