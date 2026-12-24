// 정밀 사냥꾼 · 궁수·추적자·도적. 설계 6절 표의 순서대로 적는다.
//   범위는 측정 전 임시값이다. 부품이 없는 종류는 combat/skillSecretCustom/precision_hunters.ts가 처리한다.
import { CUSTOM, kind } from "../skillSecretFrames";

const BLEED_HUNT = { kind: "enemyStatus", tag: "bleed", min: 5 } as const;

export const PRECISION_HUNTERS_SKILL_SECRET_KINDS = [
  // 속박 사격
  kind("jaebak", "v2c_archer_volley", "재박", "boost",
    { frame: "conditional", modifiers: [{ channel: "damagePct", ownSkillOnly: true, when: { kind: "enemyVuln" } }] },
    [[10, 14], [18, 21], [26, 29], [31, 39]],
    "속박 사격이 이미 취약이 걸린 적에게 주는 직접 피해가 n% 늘어납니다."),
  // 명궁의 안목
  kind("simyan", "v2c_marksman_insight", "심안", "convert",
    { frame: "split", passive: [{ op: "drop", key: "accuracyToAtkCoef" }] },
    [[1, 1.1], [1.2, 1.2], [1.4, 1.4], [1.5, 1.5]],
    "명궁의 안목이 적중도 초과분을 공격력 대신 스킬 치명타 피해로 바꿉니다(초과분 100마다 n%).",
    { step: 0.1 }),
  // 성도 조준
  kind("yuseong", "v2c_heavenlybow_starpath", "유성", "convert",
    { frame: "trade", passive: [{ op: "drop", key: "spdToAtkMaxPct" }, { op: "set", key: "skillCritDmgPct" }] },
    [[50, 50], [52, 54], [56, 58], [64, 66]],
    "성도 조준이 속도를 공격력으로 바꾸지 않고 스킬 치명타 피해 증가가 n%가 됩니다."),
  // 조준
  kind("jeongjo", "v2c_marksman_aim", "정조", "convert",
    { frame: "trade", passive: [{ op: "drop", key: "statPct.dex" }, { op: "set", key: "accuracyPct" }] },
    [[42, 47], [52, 56], [61, 65], [66, 78]],
    "조준이 민첩을 올리지 않고 적중도 증가가 n%가 됩니다."),
  kind("eungsi", "v2c_marksman_aim", "응시", "boost",
    {
      frame: "stacks",
      modifiers: [{ channel: "critPct", attack: "skill", scale: { by: "hitStreak", full: 3 }, factor: 3 }],
    },
    [[2, 3], [4, 5], [6, 6], [7, 9]],
    "조준을 장착하면 공격 스킬이 맞을 때마다 스킬 치명타 확률이 n%p 오릅니다(최대 3중첩, 빗나가면 초기화). 치명타 확률 상한 75%는 그대로입니다."),
  // 매의 눈
  kind("eungan", "v2c_chief_afterimage", "응안", "convert",
    { frame: "split", passive: [{ op: "scale", key: "accuracyPct", pct: 50 }, { op: "add", key: "critPct" }] },
    [[5, 7], [9, 11], [13, 15], [16, 20]],
    "매의 눈의 적중도 증가가 절반이 되고 치명타 확률이 n%p 오릅니다."),
  kind("seongyeon", "v2c_chief_afterimage", "선견", "boost",
    { frame: "next", modifiers: [{ channel: "accuracyPct", attack: "skill", when: { kind: "flag", flag: "afterMiss" } }] },
    [[14, 20], [25, 31], [37, 42], [44, 56]],
    "매의 눈을 장착하면 공격 스킬이 빗나간 뒤 다음 공격 스킬의 적중도가 n% 늘어납니다."),
  // 민첩 계열
  kind("gyeongsin", "v2c_archer_agility", "경신", "convert",
    { frame: "split", passive: [{ op: "scale", key: "statPct.dex", pct: 50 }, { op: "add", key: "evasionPct" }] },
    [[5, 7], [9, 11], [13, 15], [16, 20]],
    "민첩의 민첩 증가가 절반이 되고 회피가 n% 늘어납니다."),
  kind("gimin", "v2c_archer_agility", "기민", "boost",
    { frame: "conditional", modifiers: [{ channel: "accuracyPct", when: { kind: "selfHp", op: "gte", pct: 50 } }] },
    [[8, 11], [14, 17], [20, 23], [25, 31]],
    "민첩을 장착하면 체력이 절반 이상일 때 적중도가 n% 늘어납니다."),
  // 관통사
  kind("geupsa", "v2c_chief_strike", "급사", "convert",
    {
      frame: "trade",
      effects: [{ op: "scale", kind: "damage", field: "pierceDamagePct", pct: 0 }],
      modifiers: [{ channel: "critPct", ownSkillOnly: true }],
    },
    [[10, 15], [19, 23], [27, 32], [34, 42]],
    "관통사가 방어 무시 추가 피해를 주지 않고 치명타 확률이 n%p 오릅니다. 치명타 확률 상한 75%는 그대로입니다."),
  kind("cheonsi", "v2c_chief_strike", "천시", "boost",
    { frame: "widen", effects: [{ op: "set", kind: "damage", field: "pierceDamagePct" }] },
    [[36, 41], [46, 50], [55, 59], [60, 72]],
    "관통사의 방어 무시 추가 피해가 n%가 됩니다."),
  // 연사
  kind("ilsi", "v2c_ranger_ambush", "일시", "convert", CUSTOM,
    [[104, 110], [114, 120], [124, 129], [130, 142]],
    "연사가 한 번만 쏘고 피해가 세 발 합계의 n%가 됩니다."),
  kind("sasi", "v2c_ranger_ambush", "사시", "boost", { frame: "extra" },
    [[16, 23], [30, 36], [43, 50], [54, 66]],
    "연사가 맞으면 n% 확률로 네 번째 화살을 쏩니다."),
  // 추격 본능
  kind("chuheun", "v2c_tracker_instinct", "추흔", "convert", CUSTOM,
    [[4, 4.4], [4.8, 5.2], [5.6, 6], [6.4, 7]],
    "추격 본능이 다음 행동 간격을 줄이지 않고, 출혈 5중첩 이상인 적에게 직접 물리 스킬 피해가 n% 늘어납니다.",
    { step: 0.1 }),
  kind("pochak", "v2c_tracker_instinct", "포착", "boost",
    { frame: "conditional", modifiers: [{ channel: "accuracyPct", when: BLEED_HUNT }] },
    [[8, 11], [14, 18], [21, 24], [26, 32]],
    "추격 본능을 장착하면 출혈 5중첩 이상인 적에게 적중도가 n% 늘어납니다."),
  // 예기
  kind("yohaeng", "v2c_rogue_finesse", "요행", "convert",
    { frame: "split", passive: [{ op: "drop", key: "atkPerDexCoef" }, { op: "add", key: "atkPerLukCoef", factor: 0.01 }] },
    [[13, 15], [17, 19], [21, 23], [24, 28]],
    "예기가 민첩 대신 행운으로 공격력을 보조합니다(행운의 n%)."),
  kind("yeonma", "v2c_rogue_finesse", "연마", "boost",
    { frame: "next", modifiers: [{ channel: "damagePct", attack: "skill", when: { kind: "flag", flag: "afterSkillCrit" } }] },
    [[1.9, 2.7], [3.4, 4.2], [4.9, 5.7], [6.6, 7.6]],
    "예기를 장착하면 스킬이 치명타였을 때 다음 공격 스킬의 피해가 n% 늘어납니다.",
    { step: 0.1 }),
] as const;
