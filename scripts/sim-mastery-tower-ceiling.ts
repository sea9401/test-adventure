// 숙련의 탑 도달 층 측정: 운영 상위 빌드가 지금 탑 수호자 산식으로 몇 층까지 오르는지 잰다.
// 입력은 운영에서 읽기 전용으로 받은 익명 스냅숏(JSON 배열: { key: md5(user_id), saves })이다.
// 이 스크립트는 DB·네트워크에 접근하지 않는다. 분석이 끝나면 스냅숏 파일은 지운다.
//
// 실제 탑 도전(`/api/v2/mastery-tower/attempt`)과 같은 조건으로 싸운다:
//   SP 예산으로 정리한 장착 스킬, 끼운 룬, 체력·MP 가득, 회복약 없음, 자동 행동, 80턴 제한.
// 층마다 세 판 가운데 두 판을 이기면 통과로 보고, 처음 막히는 층의 앞 층을 도달 층으로 적는다.
//
// 실행(워크트리 루트):
//   export NEXT_PUBLIC_V2_CORE_LOOP_V2=true NEXT_PUBLIC_V2_ATB_SKILLS=true NEXT_PUBLIC_V2_SKILL_PROC_IN_PATTERN=true
//   NODE_PATH=./scripts/server-only-stub npx tsx scripts/sim-mastery-tower-ceiling.ts <snapshot.json> [out.json]
//   (TOWER_SIM_START=91 처럼 모든 계정의 시작층을 고정할 수 있다. 기본은 게임과 같은 체크포인트 시작층이다.)
import { readFileSync, writeFileSync } from "node:fs";
import { derivePlayerCombatV2FromSaves, type SavedCharacterV2 } from "../src/lib/server/derivePlayerCombatV2";
import { parseV2SkillsState, type V2SkillsState } from "../src/adventure/data/v2/v2Skills";
import {
  MASTERY_TOWER_MAX_FLOOR,
  masteryTowerCheckpointStartFloor,
  masteryTowerGuardianForFloor,
  parseMasteryTowerState,
} from "../src/adventure/data/v2/masteryTower";
import { sanitizeCombatLoadout } from "../src/lib/server/v2Skills";
import { codexSpBonusFromRaw } from "../src/lib/server/codexSpBonus";
import { jobUnlockContextFromSaves } from "../src/lib/server/jobUnlockContext";
import { parseClaimed } from "../src/lib/server/v2QuestContext";
import { jobDisplayName, parseV2Class } from "../src/adventure/data/v2/classes";
import { resolveBattle } from "../src/adventure/v2/combat/engine";
import { pickAutoAction } from "../src/adventure/v2/combat/pickAutoAction";
import { SKILL_SECRETS_SAVE_KEY } from "../src/adventure/data/v2/skillSecretSave";

type SaveMap = Record<string, unknown>;
type SnapshotRow = { key: string; saves: SaveMap };

const SEED = 20261214;
const TRIALS = 3;
const PASS_WINS = 2;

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

/** 탑 도전 라우트의 prepareV2BattleActor(deriveSkills: "sanitized")와 같은 준비. */
function prepare(saves: SaveMap) {
  const character = saves["character.v2"] as (SavedCharacterV2 & { specChoice?: unknown }) | undefined;
  if (!character) return null;
  const stored = parseV2SkillsState(saves["skills.v2"]);
  const codexBonus = codexSpBonusFromRaw(saves["fishing-codex.v1"], saves["equipment-codex.v1"]);
  const unlockContext = jobUnlockContextFromSaves({
    farmRaw: saves["farm.v2"],
    cookingRaw: saves["cooking.v2"],
    woodcuttingRaw: saves["woodcutting-log.v1"],
    miningRaw: saves["mining-log.v1"],
    completedQuestIds: parseClaimed(saves["guide-quests.v2"]),
  });
  const skills: V2SkillsState = sanitizeCombatLoadout(stored, character, saves["proficiency.v2"], codexBonus.total, unlockContext);
  const combat = derivePlayerCombatV2FromSaves({
    character,
    equipmentSave: saves["equipment.v2"],
    proficiencyRaw: saves["proficiency.v2"],
    skillsRaw: { ...stored, equipped: skills.equipped },
    skillSecretsRaw: saves[SKILL_SECRETS_SAVE_KEY],
  });
  if (!combat) return null;
  const spec = typeof character.specChoice === "string" ? character.specChoice : null;
  return { combat, skills, job: jobDisplayName(parseV2Class(character.class), spec) };
}

function winsAt(prepared: NonNullable<ReturnType<typeof prepare>>, floor: number, index: number): number {
  let wins = 0;
  for (let trial = 0; trial < TRIALS; trial += 1) {
    const { combat, skills } = prepared;
    const battle = resolveBattle(
      { ...combat.player, hp: combat.maxHp, mp: combat.player.maxMp ?? combat.player.mp },
      masteryTowerGuardianForFloor(floor),
      "측정",
      {
        pickAction: (state) => pickAutoAction(state, { rules: [], potions: {} }),
        potions: {},
        v2Skills: skills,
        maxTurns: 80,
        logMode: "summary",
        random: seededRandom(SEED + index * 100_000 + floor * 10 + trial),
      },
    );
    if (battle.outcome === "win") wins += 1;
  }
  return wins;
}

const [snapshotPath, outPath] = process.argv.slice(2);
if (!snapshotPath) {
  console.error("사용법: sim-mastery-tower-ceiling.ts <snapshot.json> [out.json]");
  process.exit(1);
}
const rows = JSON.parse(readFileSync(snapshotPath, "utf8")) as SnapshotRow[];
const fixedStart = process.env.TOWER_SIM_START ? Number(process.env.TOWER_SIM_START) : null;
const report = rows.flatMap((row, index) => {
  const prepared = prepare(row.saves);
  if (!prepared) return [];
  const actual = Number((row.saves["mastery-tower.v1"] as { lifetimeBestFloor?: number } | undefined)?.lifetimeBestFloor ?? 0);
  const checkpoint = masteryTowerCheckpointStartFloor(parseMasteryTowerState(row.saves["mastery-tower.v1"]));
  let floor = fixedStart ?? checkpoint ?? 1;
  for (; floor <= MASTERY_TOWER_MAX_FLOOR; floor += 1) {
    if (winsAt(prepared, floor, index) < PASS_WINS) break;
  }
  const reached = floor - 1;
  console.log(`${row.key.slice(0, 6)} ${prepared.job} 실제 ${actual}층 · ${floor === (fixedStart ?? checkpoint ?? 1) ? "시작층에서 막힘" : "측정"} ${reached}층`);
  return [{ key: row.key, job: prepared.job, actual, reached }];
});
const sorted = [...report].sort((a, b) => b.reached - a.reached);
const counts = new Map<number, number>();
for (const entry of sorted) counts.set(entry.reached, (counts.get(entry.reached) ?? 0) + 1);
console.log(`최대 층 ${MASTERY_TOWER_MAX_FLOOR} · ${report.length}명 · 도달 층 분포: ${[...counts].map(([f, n]) => `${f}층 ${n}명`).join(", ")}`);
if (outPath) writeFileSync(outPath, JSON.stringify(sorted, null, 1));
