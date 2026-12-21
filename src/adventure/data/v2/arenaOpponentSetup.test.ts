import { describe, expect, it } from "vitest";
import {
  buildArenaOpponentSetup,
  parseArenaOpponentSetup,
} from "./arenaOpponentSetup";
import { toDeferredReplayPayload, type ReplayPayload } from "./replayPayload";
import { SKILL_SECRET_KINDS, skillSecretKindSkillIds } from "./skillSecrets";
import { V2_EQUIPMENT } from "./v2Equipment";
import { V2_SKILLS, emptyV2SkillsState, isLifestyleSkill } from "./v2Skills";

const weapon = Object.values(V2_EQUIPMENT).find((item) => item.slot === "weapon")!;
const armor = Object.values(V2_EQUIPMENT).find((item) => item.slot === "armor")!;
const runeKind = SKILL_SECRET_KINDS[0];
const runeSkill = skillSecretKindSkillIds(runeKind)[0];
const otherKind = SKILL_SECRET_KINDS.find(
  (kind) => !skillSecretKindSkillIds(kind).includes(runeSkill),
)!;
const lifeSkill = Object.values(V2_SKILLS).find((skill) => isLifestyleSkill(skill))!;

const equipmentSave = {
  owned: [
    {
      iid: "w1",
      id: weapon.id,
      enhance: { level: 7, bonusPct: 3 },
      locked: true,
      bound: true,
    },
    { iid: "a1", id: armor.id },
    { iid: "spare", id: armor.id },
  ],
  equipped: { weapon: "w1", armor: "a1" },
};
const skills = {
  ...emptyV2SkillsState(),
  learned: [runeSkill, lifeSkill.id],
  equipped: [runeSkill, lifeSkill.id],
};
const skillSecretsRaw = {
  items: [
    { iid: "r1", kindId: runeKind.id, grade: "low", value: runeKind.ranges.low[0] },
    { iid: "r2", kindId: otherKind.id, grade: "low", value: otherKind.ranges.low[0] },
  ],
  slots: ["r1", "r2", null],
};

describe("buildArenaOpponentSetup", () => {
  const setup = buildArenaOpponentSetup({ equipmentSave, skills, skillSecretsRaw });

  it("착용한 장비만 칸별로 담고 잠금·귀속 같은 사적 표시는 뺀다", () => {
    expect(Object.keys(setup.equipment).sort()).toEqual(["armor", "weapon"]);
    expect(setup.equipment.weapon?.id).toBe(weapon.id);
    expect(setup.equipment.weapon?.enhance?.level).toBe(7);
    expect(setup.equipment.armor?.id).toBe(armor.id);
    expect(JSON.stringify(setup.equipment)).not.toMatch(/locked|bound|iid|spare/);
  });

  it("전투 스킬만 장착 순서대로 담고 생활 스킬은 뺀다", () => {
    expect(setup.skills).toEqual([runeSkill]);
  });

  it("대상 스킬을 장착해 효과가 난 룬만 담는다", () => {
    expect(setup.runes).toEqual([
      { kindId: runeKind.id, grade: "low", value: runeKind.ranges.low[0] },
    ]);
  });

  it("전투 패턴은 담지 않는다", () => {
    expect(JSON.stringify(setup)).not.toContain("pattern");
  });
});

describe("parseArenaOpponentSetup", () => {
  it("저장한 세팅을 그대로 되읽는다", () => {
    const setup = buildArenaOpponentSetup({ equipmentSave, skills, skillSecretsRaw });
    expect(parseArenaOpponentSetup(JSON.parse(JSON.stringify(setup)))).toEqual(setup);
  });

  it("세팅이 없는 옛 기록은 null이다", () => {
    expect(parseArenaOpponentSetup(undefined)).toBeNull();
    expect(parseArenaOpponentSetup("x")).toBeNull();
  });

  it("없어진 장비·스킬·룬은 건너뛴다", () => {
    expect(
      parseArenaOpponentSetup({
        equipment: { weapon: { id: "no_such_item" }, armor: { id: armor.id }, hat: { id: armor.id } },
        skills: ["no_such_skill", runeSkill],
        runes: [
          { kindId: "no_such_rune", grade: "low", value: 1 },
          { kindId: runeKind.id, grade: "low", value: runeKind.ranges.low[0] },
        ],
      }),
    ).toEqual({
      equipment: { armor: { id: armor.id } },
      skills: [runeSkill],
      runes: [{ kindId: runeKind.id, grade: "low", value: runeKind.ranges.low[0] }],
    });
  });
});

describe("다시보기에 싣는 상대 세팅", () => {
  it("기록 목록에 넣는 가벼운 참조에는 싣지 않는다", () => {
    const payload: ReplayPayload = {
      enemy: { name: "상대", hp: 100 },
      playerMaxHp: 100,
      playerMaxMp: 0,
      log: [{ kind: "info", text: "시작" }],
      opponentSetup: buildArenaOpponentSetup({ equipmentSave, skills, skillSecretsRaw }),
    };
    const deferred = toDeferredReplayPayload(payload, "replay-1");
    expect(deferred.replayId).toBe("replay-1");
    expect("opponentSetup" in deferred).toBe(false);
  });
});
