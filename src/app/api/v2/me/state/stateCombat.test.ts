import { describe, expect, it } from "vitest";
import { SKILL_SECRETS_SAVE_KEY } from "@/adventure/data/v2/skillSecretSave";
import { deriveStateCombat } from "./stateCombat";
import { CORE_STATE_SAVE_KEYS, STATE_SAVE_KEYS, type StateSaveKey } from "./stateSaveKeys";

// 건의(르비 12-14): 천양 룬을 끼든 빼든 캐릭터 화면 공격력이 그대로였다.
//   전투는 룬을 반영했지만 상태 조회가 룬 저장을 읽지 않았다.
const cheonyangSave = {
  items: [{ iid: "s", kindId: "cheonyang", grade: "high", value: 51.9, bound: true, locked: false, obtainedAt: "", seen: true }],
  slots: ["s", null, null],
};

function saves(skillSecrets?: unknown): ReadonlyMap<StateSaveKey, unknown> {
  const map = new Map<StateSaveKey, unknown>([
    ["character.v2", { class: "archer", level: 100 }],
    ["equipment.v2", {}],
    // 적중도가 50을 넘게 민첩을 키운다.
    ["proficiency.v2", { caps: { dex: 2000 }, grown: { dex: 2000 }, growthScaleVersion: 1 }],
    ["skills.v2", { learned: ["v2c_marksman_insight"], equipped: ["v2c_marksman_insight"] }],
  ]);
  if (skillSecrets !== undefined) map.set(SKILL_SECRETS_SAVE_KEY, skillSecrets);
  return map;
}

describe("상태 조회의 전투 능력치", () => {
  it("끼운 룬을 반영한다(천양: 명궁의 안목 전환 비율이 45%에서 룬 수치로)", () => {
    const plain = deriveStateCombat(saves())!.player.atk;
    const withRune = deriveStateCombat(saves(cheonyangSave))!.player.atk;
    expect(withRune).toBeGreaterThan(plain);
  });

  it("전체 조회와 홈 조회 모두 룬 저장을 읽는다", () => {
    expect(STATE_SAVE_KEYS).toContain(SKILL_SECRETS_SAVE_KEY);
    expect(CORE_STATE_SAVE_KEYS).toContain(SKILL_SECRETS_SAVE_KEY);
  });
});
