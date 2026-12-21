// 가짜 산타 토벌(2026 크리스마스)의 단계별 체력을 정하려고 하루 총피해를 잰다.
// 입력은 읽기 전용으로 받은 익명 스냅숏(JSON 배열: { user_id: md5, saves })이며 DB·네트워크에 접근하지 않는다.
// 계정마다 지금 착용 그대로와 저장한 프리셋 하나하나를 입혀 본 경우를 모두 재고,
// "지금 그대로"(낮은 쪽)와 "가장 센 프리셋"(높은 쪽) 두 합계를 낸다.
// 실행(워크트리 루트):
//   NODE_PATH=./scripts/server-only-stub node --env-file=.env.production --import tsx scripts/sim-santa-raid-hp.ts <snapshot.json> [out.json]
// 환경 변수: SIM_TRIALS(구성마다 전투 횟수, 기본 3 = 하루 공격 횟수)
import { readFileSync, writeFileSync } from "node:fs";
import { derivePlayerCombatV2FromSaves, type SavedCharacterV2 } from "../src/lib/server/derivePlayerCombatV2";
import { parseV2SkillsState, type V2SkillsState } from "../src/adventure/data/v2/v2Skills";
import { sanitizeCombatLoadout } from "../src/lib/server/v2Skills";
import { codexSpBonusFromRaw } from "../src/lib/server/codexSpBonus";
import { jobUnlockContextFromSaves } from "../src/lib/server/jobUnlockContext";
import { parseClaimed } from "../src/lib/server/v2QuestContext";
import { parseEquipmentSave } from "../src/adventure/data/v2/v2Equipment";
import {
  eligiblePresetEquipment,
  eligiblePresetSkills,
  parseCombatLoadoutPresets,
} from "../src/adventure/data/v2/combatLoadoutPresets";
import { applyPresetSkillSecrets } from "../src/adventure/data/v2/skillSecretLoadout";
import { parseSkillSecretSave } from "../src/adventure/data/v2/skillSecretSave";
import { resolveSantaRaidBattle } from "../src/lib/server/guildRaidBattle";
import { SANTA_RAID_DAILY_ATTACKS, santaRaidMaxHp } from "../src/adventure/data/v2/santaRaid";

type SaveMap = Record<string, unknown>;
type SnapshotRow = { user_id: string; saves: SaveMap };

const TRIALS = Number(process.env.SIM_TRIALS ?? SANTA_RAID_DAILY_ATTACKS);

function sanitize(saves: SaveMap, skills: V2SkillsState, mode: "existing" | "strict") {
  const codexBonus = codexSpBonusFromRaw(saves["fishing-codex.v1"], saves["equipment-codex.v1"]);
  const unlockContext = jobUnlockContextFromSaves({
    farmRaw: saves["farm.v2"], cookingRaw: saves["cooking.v2"], woodcuttingRaw: saves["woodcutting-log.v1"],
    miningRaw: saves["mining-log.v1"], completedQuestIds: parseClaimed(saves["guide-quests.v2"]),
  });
  return sanitizeCombatLoadout(skills, saves["character.v2"], saves["proficiency.v2"], codexBonus.total, unlockContext, mode);
}

/** 프리셋 적용 라우트(/api/v2/me/combat-loadout-presets, action=apply)와 같은 순서로 저장을 바꾼다. */
function presetVariants(saves: SaveMap): SaveMap[] {
  const presets = parseCombatLoadoutPresets(saves["combat-loadout-presets.v1"]);
  const skills = parseV2SkillsState(saves["skills.v2"]);
  const equipment = parseEquipmentSave(saves["equipment.v2"]);
  const variants: SaveMap[] = [];
  for (const preset of presets) {
    if (!preset) continue;
    const eligibleSkills = eligiblePresetSkills(preset, skills.learned);
    const sanitized = sanitize(saves, { ...skills, equipped: eligibleSkills.skills }, "strict");
    const next: SaveMap = {
      ...saves,
      "skills.v2": { ...sanitized, pattern: preset.pattern ?? undefined },
      "equipment.v2": { owned: equipment.owned, equipped: eligiblePresetEquipment(preset, equipment.owned).equipment },
    };
    if (preset.skillSecrets) {
      next["skill-secrets.v1"] = applyPresetSkillSecrets(parseSkillSecretSave(saves["skill-secrets.v1"]), preset.skillSecrets);
    }
    variants.push(next);
  }
  return variants;
}

/** 한 구성으로 TRIALS번 공격한 합계. 전투를 준비할 수 없으면 null. */
function dailyDamage(saves: SaveMap): number | null {
  const character = saves["character.v2"] as SavedCharacterV2 | undefined;
  if (!character) return null;
  const skills = sanitize(saves, parseV2SkillsState(saves["skills.v2"]), "existing");
  const combat = derivePlayerCombatV2FromSaves({
    character, equipmentSave: saves["equipment.v2"], proficiencyRaw: saves["proficiency.v2"],
    skillsRaw: saves["skills.v2"], skillSecretsRaw: saves["skill-secrets.v1"],
  });
  if (!combat) return null;
  let total = 0;
  for (let trial = 0; trial < TRIALS; trial += 1) {
    total += resolveSantaRaidBattle({ player: combat.player, playerMaxHp: combat.maxHp, skills, playerName: "모험가" }).damageDealt;
  }
  return total;
}

const rows = JSON.parse(readFileSync(process.argv[2], "utf8")) as SnapshotRow[];
const started = Date.now();
const results: { key: string; level: number; current: number; best: number; presets: number }[] = [];
for (const row of rows) {
  const current = dailyDamage(row.saves);
  if (current === null) continue;
  const variants = presetVariants(row.saves);
  let best = current;
  for (const variant of variants) best = Math.max(best, dailyDamage(variant) ?? 0);
  results.push({
    key: row.user_id.slice(0, 6), level: Number((row.saves["character.v2"] as { level?: number }).level ?? 1),
    current, best, presets: variants.length,
  });
}
results.sort((a, b) => b.best - a.best);

const eok = (value: number) => Math.round(value / 100_000_000).toLocaleString("ko-KR");
const sum = (pick: (row: (typeof results)[number]) => number) => results.reduce((total, row) => total + pick(row), 0);
const totalCurrent = sum((row) => row.current);
const totalBest = sum((row) => row.best);
console.log(`계정 ${results.length}명 · 구성마다 ${TRIALS}회 · ${((Date.now() - started) / 1000).toFixed(0)}초`);
console.log(`하루 총피해(전원 참여): 지금 착용 그대로 ${eok(totalCurrent)}억 · 가장 센 프리셋 ${eok(totalBest)}억`);
for (const top of [1, 5, 10, 20, 50]) {
  console.log(`  상위 ${top}명 몫(가장 센 프리셋): ${eok(results.slice(0, top).reduce((total, row) => total + row.best, 0))}억`);
}
console.log("상위 10명(억): " + results.slice(0, 10).map((row) => `${row.key} ${eok(row.current)}→${eok(row.best)}`).join(", "));

function killsAfter(totalDamage: number): number {
  let stage = 1;
  let remaining = totalDamage;
  while (remaining >= santaRaidMaxHp(stage)) { remaining -= santaRaidMaxHp(stage); stage += 1; }
  return stage - 1;
}
console.log("지금 체력표로 날짜별 누적 처치 수(참여율 100% / 60%):");
for (const [label, perDay] of [["지금 그대로", totalCurrent], ["가장 센 프리셋", totalBest]] as const) {
  const line = [1, 2, 3, 5, 7, 10].map((day) => `${day}일 ${killsAfter(perDay * day)}/${killsAfter(perDay * day * 0.6)}`).join(" · ");
  console.log(`  ${label}: ${line}`);
}
if (process.argv[3]) writeFileSync(process.argv[3], JSON.stringify({ totalCurrent, totalBest, results }, null, 1));
