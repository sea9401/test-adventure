import { afterEach, describe, expect, it, vi } from "vitest";
import { unexploredSpecialMonsters } from "@/adventure/data/v2/unexploredSimulationMonsters";
import { parseV2SkillsState, V2_SKILLS, type V2SkillId } from "@/adventure/data/v2/v2Skills";
import { seededCombatRandom } from "@/adventure/v2/combat/combatRandom";
import { derivePlayerCombatV2FromSaves } from "@/lib/server/derivePlayerCombatV2";
import { computeHuntBattle, type HuntBattleInput } from "./compute";

const LOADOUT_SIZE = 6;
const skillIds = Object.keys(V2_SKILLS) as V2SkillId[];
const loadouts = Array.from({ length: Math.ceil(skillIds.length / LOADOUT_SIZE) }, (_, index) =>
  skillIds.slice(index * LOADOUT_SIZE, (index + 1) * LOADOUT_SIZE));
const monsters = unexploredSpecialMonsters(90, "normal").map((entry) =>
  "monster" in entry ? entry.monster as HuntBattleInput["enemy"] : entry);

function battleInput(index: number, fullReplay: boolean): HuntBattleInput {
  const equipped = loadouts[index % loadouts.length];
  const skillsRaw = { learned: equipped, equipped };
  const derived = derivePlayerCombatV2FromSaves({
    character: { class: "warrior", level: 100 },
    equipmentSave: {
      owned: [{ iid: "w1", id: "v2_storm_gale_bow" }], equipped: { weapon: "w1" },
    },
    proficiencyRaw: {
      groups: { warrior: { tier: 4, points: 0, cumLevel: 100 } },
      grown: { str: 5_000, vit: 50_000, dex: 5_000, int: 5_000, spi: 5_000, luk: 500 },
    },
    skillsRaw,
  });
  if (!derived) throw new Error("character derivation failed");
  return {
    player: { ...derived.player, hp: derived.player.maxHp },
    enemy: monsters[index % monsters.length],
    playerName: "모험가",
    v2Skills: parseV2SkillsState(skillsRaw),
    depth: 95,
    fullReplay,
  };
}

function compute(input: HuntBattleInput, seed: number) {
  vi.spyOn(Math, "random").mockImplementation(seededCombatRandom(seed));
  try { return computeHuntBattle(input); } finally { vi.restoreAllMocks(); }
}

afterEach(() => vi.restoreAllMocks());

describe("computeHuntBattle", () => {
  it.each([true, false])("스레드로 넘긴 값도 원본과 결과가 같다 (전체 기록 %s)", (fullReplay) => {
    let turns = 0;
    const count = Math.max(loadouts.length, monsters.length);
    for (let index = 0; index < count; index += 1) {
      const input = battleInput(index, fullReplay);
      const direct = compute(input, index);
      const crossed = structuredClone(compute(structuredClone(input), index));
      expect(crossed).toEqual(direct);
      expect(direct.replay.log.length > 0).toBe(fullReplay);
      turns += direct.turns;
    }
    expect(turns).toBeGreaterThan(count);
  });
});
