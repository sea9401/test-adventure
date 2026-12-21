// 폭주 기계 · 번개·마검·용기사. 설계 6절 표의 순서대로 적는다.
//   범위는 측정 전 임시값이다. 부품이 없는 종류는 combat/skillSecretCustom/runaway_machines.ts가 처리한다.
import { kind } from "../skillSecretFrames";

const AFTER_SKILL_CRIT = { kind: "flag", flag: "afterSkillCrit" } as const;

export const RUNAWAY_MACHINES_SKILL_SECRET_KINDS = [
  // 천뢰격
  kind("byeongnyeok", "v2c_lightningmage_thunderbolt", "벽력", "convert",
    {
      frame: "trade",
      effects: [{ op: "remove", kind: "enemyVuln" }],
      modifiers: [{ channel: "damagePct", ownSkillOnly: true }],
    },
    [[8, 12], [16, 20], [24, 30], [36, 44]],
    "천뢰격이 취약을 걸지 않고 최종 피해가 n% 늘어납니다."),
  // 축전
  kind("nujeon", "v2c_electromancer_capacitor", "누전", "convert",
    {
      frame: "trade",
      passive: [{ op: "drop", key: "skillCritDmgPct" }],
      modifiers: [{ channel: "critPct", attack: "skill" }],
    },
    [[4, 6], [8, 10], [12, 16], [20, 24]],
    "축전이 스킬 치명타 피해를 올리지 않고 스킬 치명타 확률이 n%p 오릅니다. 치명타 확률 상한 75%는 그대로입니다."),
  // 과충전
  kind("imgye", "v2c_lightningmage_overcharge", "임계", "boost",
    { frame: "conditional", modifiers: [{ channel: "critPct", attack: "skill", scale: { by: "selfMpPct", full: 100 } }] },
    [[2, 4], [6, 8], [10, 14], [18, 22]],
    "과충전을 장착하면 MP가 많이 남아 있을수록 스킬 치명타 확률이 최대 n%p 오릅니다. 치명타 확률 상한 75%는 그대로입니다."),
  // 뇌정
  kind("noemyeong", "v2c_thundersovereign_thunderclap", "뇌명", "convert",
    {
      frame: "trade",
      passive: [{ op: "drop", key: "skillCritDmgPct" }],
      modifiers: [{ channel: "damagePct", attack: "skill", when: { kind: "notCrit" } }],
    },
    [[5, 7], [9, 11], [15, 19], [23, 29]],
    "뇌정이 스킬 치명타 피해를 올리지 않고, 치명타가 아닌 스킬 피해가 n% 늘어납니다."),
  kind("noehu", "v2c_thundersovereign_thunderclap", "뇌후", "boost",
    { frame: "next", modifiers: [{ channel: "critDmgPct", attack: "skill", when: AFTER_SKILL_CRIT }] },
    [[2, 2], [6, 8], [12, 14], [22, 24]],
    "뇌정을 장착하면 스킬 치명타 뒤 다음 공격 스킬의 치명타 피해가 n% 늘어납니다."),
  // 치명타 II
  kind("piljung", "v2c_sage_insight", "필중", "convert",
    { frame: "split", passive: [{ op: "scale", key: "critPct", pct: 50 }, { op: "add", key: "accuracyPct" }] },
    [[4, 6], [8, 12], [16, 18], [26, 30]],
    "치명타의 치명타 확률 증가가 절반이 되고 적중도가 n% 늘어납니다."),
  kind("yegam", "v2c_sage_insight", "예감", "boost",
    {
      frame: "stacks",
      modifiers: [{ channel: "critPct", attack: "skill", scale: { by: "critDrought", full: 5 }, factor: 5 }],
    },
    [[1, 1], [3, 3], [5, 5], [7, 9]],
    "치명타를 장착하면 공격 스킬이 치명타가 아닐 때마다 스킬 치명타 확률이 n%p 오릅니다(최대 5중첩, 치명타가 나면 초기화). 치명타 확률 상한 75%는 그대로입니다."),
  // 룬 각인
  kind("dangak", "v2c_runeknight_inscription", "단각", "convert",
    { frame: "split", passive: [{ op: "focusStat", mode: "only" }] },
    [[15, 15], [17, 19], [21, 23], [27, 29]],
    "룬 각인의 힘·지능 증가가 둘 가운데 더 많이 기른 쪽에만 걸리고 n%가 됩니다."),
  kind("gyogak", "v2c_runeknight_inscription", "교각", "boost",
    {
      frame: "next",
      modifiers: [
        { channel: "damagePct", attack: "magicSkill", when: { kind: "flag", flag: "afterPhysicalSkill" } },
        { channel: "damagePct", attack: "physicalSkill", when: { kind: "flag", flag: "afterMagicSkill" } },
      ],
    },
    [[2, 2], [4, 6], [8, 10], [16, 18]],
    "룬 각인을 장착하면 물리 스킬 다음의 마법 스킬, 마법 스킬 다음의 물리 스킬 피해가 n% 늘어납니다."),
  // 마검 합일
  kind("gwigeom", "v2c_spellblade_unity", "귀검", "convert",
    { frame: "trade", passive: [{ op: "drop", key: "statPct.int" }, { op: "set", key: "statPct.str" }] },
    [[12, 13], [14, 15], [16.4, 17.4], [20.6, 22]],
    "마검 합일이 지능을 올리지 않고 힘 증가가 n%가 됩니다.",
    { step: 0.1 }),
  kind("hapgi", "v2c_spellblade_unity", "합기", "boost", { frame: "widen" },
    [[2, 2], [4, 6], [10, 12], [18, 22]],
    "마검 합일을 장착하면 마법 공격력이 물리 공격력에 가까울수록 물리 스킬 피해가 최대 n% 늘어납니다."),
  // 용의 기백
  kind("yongwi", "v2c_dragonwing_spirit", "용위", "convert",
    { frame: "trade", passive: [{ op: "drop", key: "critDmgPct" }, { op: "set", key: "skillCritDmgPct" }] },
    [[15, 17], [19, 21], [23, 25], [31, 31]],
    "용의 기백이 기본 공격 치명타 피해를 올리지 않고 스킬 치명타 피해 증가가 n%가 됩니다."),
  kind("yongeum", "v2c_dragonwing_spirit", "용음", "boost",
    {
      frame: "stacks",
      modifiers: [{ channel: "critDmgPct", attack: "skill", scale: { by: "critStreak", full: 3 }, factor: 3 }],
    },
    [[0.2, 1], [2, 3], [4.4, 5.4], [8.4, 9.8]],
    "용의 기백을 장착하면 스킬 치명타가 잇달아 날 때마다 스킬 치명타 피해가 n% 늘어납니다(최대 3중첩, 치명타가 아니면 초기화).",
    { step: 0.1 }),
  // 용혈
  kind("yongnyeok", "v2c_dragonknight_blood", "용력", "convert",
    { frame: "trade", passive: [{ op: "drop", key: "defPct" }, { op: "set", key: "statPct.str" }] },
    [[12, 13], [14, 15], [16.4, 17.6], [20.6, 22]],
    "용혈이 방어력을 올리지 않고 힘 증가가 n%가 됩니다.",
    { step: 0.1 }),
  kind("yeokhyeol", "v2c_dragonknight_blood", "역혈", "boost",
    { frame: "conditional", modifiers: [{ channel: "damageTakenReductionPct", when: { kind: "selfHp", op: "lte", pct: 50 } }] },
    [[2, 2], [4, 4], [6, 8], [12, 14]],
    "용혈을 장착하면 체력이 절반 이하일 때 받는 피해가 n% 줄어듭니다."),
  // 용왕의 심장
  kind("yongsim", "v2c_dragonsovereign_heart", "용심", "convert",
    { frame: "trade", passive: [{ op: "drop", key: "statPct.vit" }, { op: "set", key: "statPct.str" }] },
    [[30.6, 31.6], [32.6, 33.6], [35, 36], [39, 40.4]],
    "용왕의 심장이 활력을 올리지 않고 힘 증가가 n%가 됩니다.",
    { step: 0.1 }),
  kind("yongmaek", "v2c_dragonsovereign_heart", "용맥", "boost",
    { frame: "conditional", modifiers: [{ channel: "damagePct", scale: { by: "selfHpPct", full: 100 } }] },
    [[0.2, 0.4], [1, 1.4], [2.2, 2.6], [4, 4.6]],
    "용왕의 심장을 장착하면 체력이 가득에 가까울수록 직접 피해가 최대 n% 늘어납니다.",
    { step: 0.1 }),
  // 용린 갑주
  kind("yonggap", "v2c_drakeblood_scales", "용갑", "convert",
    { frame: "trade", passive: [{ op: "drop", key: "statPct.vit" }, { op: "set", key: "damageTakenReductionPct" }] },
    [[6, 6], [8, 8], [10, 12], [14, 16]],
    "용린 갑주가 활력을 올리지 않고 받는 피해 감소가 n%가 됩니다."),
  kind("ingap", "v2c_drakeblood_scales", "인갑", "boost",
    { frame: "guard", modifiers: [{ channel: "damageTakenReductionPct", scale: { by: "selfHpPct", full: 100 } }] },
    [[2, 2], [4, 4], [6, 8], [12, 14]],
    "용린 갑주를 장착하면 체력이 가득에 가까울수록 받는 피해가 최대 n% 줄어듭니다."),
] as const;
