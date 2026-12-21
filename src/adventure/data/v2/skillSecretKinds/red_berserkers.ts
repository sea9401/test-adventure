// 붉은 광전사 · 무투·조화·생환. 설계 6절 표의 순서대로 적는다.
//   범위는 측정 전 임시값이다. 부품이 없는 종류는 combat/skillSecretCustom/red_berserkers.ts가 처리한다.
import { CUSTOM, kind } from "../skillSecretFrames";

const HP_HALF_UP = { kind: "selfHp", op: "gte", pct: 50 } as const;
const HP_HALF_DOWN = { kind: "selfHp", op: "lte", pct: 50 } as const;

export const RED_BERSERKERS_SKILL_SECRET_KINDS = [
  // 천룡난무
  kind("yongyak", "v2c_celestialdragon_combo", "용약", "boost",
    {
      frame: "extend",
      effects: [
        { op: "set", kind: "selfBuffPct", field: "pct" },
        { op: "const", kind: "selfBuffPct", field: "turns", value: 5 },
      ],
    },
    [[15, 16], [17, 18], [19, 19], [20, 24]],
    "천룡난무의 회피 증가가 n%가 되고 5행동 동안 걸립니다."),
  // 천룡의 호흡
  kind("josik", "v2c_celestialdragon_breath", "조식", "boost",
    { frame: "widen", passive: [{ op: "add", key: "comboFinisherBonusPct" }] },
    [[6, 9], [12, 14], [17, 20], [22, 26]],
    "천룡의 호흡의 폭발 피해 증가가 n%p 오릅니다."),
  // 무극보법
  kind("jungbo", "v2c_dragonfist_footwork", "중보", "convert",
    { frame: "trade", passive: [{ op: "drop", key: "evasionPct" }, { op: "set", key: "accuracyPct" }] },
    [[28, 30], [34, 36], [40, 41], [42, 50]],
    "무극보법이 회피를 올리지 않고 적중도 증가가 n%가 됩니다."),
  // 파진경 계열
  kind("chimgyeong", "v2c_sensei_formationbreak", "침경", "convert",
    {
      frame: "trade",
      passive: [{ op: "drop", key: "enemyPhysicalDefReductionPct" }, { op: "add", key: "physicalSkillDamagePct" }],
    },
    [[2.2, 3], [3.9, 4.7], [5.6, 6.4], [7.4, 8.6]],
    "파진경이 적 방어를 낮추지 않고 물리 스킬 피해가 n% 늘어납니다.",
    { step: 0.1 }),
  kind("jinpa", "v2c_sensei_formationbreak", "진파", "boost",
    {
      frame: "conditional",
      modifiers: [{ channel: "defIgnorePct", attack: "physical", when: { kind: "enemyHp", op: "gte", pct: 50 } }],
    },
    [[1.4, 1.9], [2.4, 3], [3.5, 4.1], [4.6, 5.4]],
    "파진경을 장착하면 체력이 절반 이상인 적에게 물리 공격이 방어를 n% 더 무시합니다.",
    { step: 0.1 }),
  // 강건 계열
  kind("naegyeong", "v2c_martial_fortitude", "내경", "convert",
    {
      frame: "split",
      passive: [{ op: "scale", key: "statPct.vit", pct: 50 }, { op: "add", key: "damageTakenReductionPct" }],
    },
    [[4, 5], [6, 6], [7, 7], [8, 10]],
    "강건의 활력 증가가 절반이 되고 받는 피해가 n% 줄어듭니다."),
  kind("geumsin", "v2c_martial_fortitude", "금신", "boost",
    { frame: "conditional", modifiers: [{ channel: "damageTakenReductionPct", when: HP_HALF_UP }] },
    [[3, 4], [5, 6], [8, 8], [9, 11]],
    "강건을 장착하면 체력이 절반 이상일 때 받는 피해가 n% 줄어듭니다."),
  // 보법 계열
  kind("dapbo", "v2c_boxer_fortitude", "답보", "convert",
    { frame: "split", passive: [{ op: "scale", key: "evasionPct", pct: 50 }, { op: "add", key: "accuracyPct" }] },
    [[12, 14], [16, 18], [20, 21], [22, 28]],
    "보법의 회피 증가가 절반이 되고 적중도가 n% 늘어납니다."),
  kind("yusu", "v2c_boxer_fortitude", "유수", "boost",
    { frame: "next", modifiers: [{ channel: "damagePct", attack: "skill", when: { kind: "flag", flag: "afterDodge" } }] },
    [[8, 11], [14, 18], [21, 24], [26, 32]],
    "보법을 장착하면 회피할 때마다 다음 공격 스킬의 피해가 n% 늘어납니다."),
  // 절대 조화
  kind("geugil", "v2c_absolute_harmony", "극일", "convert",
    { frame: "split", passive: [{ op: "focusStat", mode: "boost" }] },
    [[2.8, 3.9], [5, 6.1], [7.2, 8.3], [9.7, 11.1]],
    "절대 조화에서 민첩을 뺀 능력치 가운데 가장 많이 기른 하나가 n% 더 늘어나고, 나머지 능력치 증가는 절반이 됩니다.",
    { step: 0.1 }),
  kind("jungyong", "v2c_absolute_harmony", "중용", "boost",
    {
      frame: "conditional",
      modifiers: [{ channel: "damagePct", when: { kind: "all", of: [HP_HALF_UP, { kind: "selfMp", op: "gte", pct: 50 }] } }],
    },
    [[1.5, 2.1], [2.7, 3.3], [3.9, 4.5], [5, 6]],
    "절대 조화를 장착하면 체력과 MP가 모두 절반 이상일 때 직접 피해가 n% 늘어납니다.",
    { step: 0.1 }),
  // 초월 조화
  kind("ilgeuk", "v2c_transcendent_harmony", "일극", "convert",
    { frame: "split", passive: [{ op: "focusStat", mode: "only" }] },
    [[13.9, 15.3], [16.7, 18.1], [19.5, 20.9], [22.4, 24.4]],
    "초월 조화의 능력치 증가가 민첩을 뺀 능력치 가운데 가장 많이 기른 하나에만 걸리고 n%가 됩니다.",
    { step: 0.1 }),
  kind("yukhap", "v2c_transcendent_harmony", "육합", "boost", CUSTOM,
    [[6, 8], [10, 12], [15, 16], [20, 22]],
    "초월 조화를 장착하면 여섯 능력치의 차이가 작을수록 스킬 피해가 최대 n% 늘어납니다."),
  // 불굴
  kind("tuhon", "v2c_returner_undying", "투혼", "convert",
    {
      frame: "trade",
      passive: [{ op: "drop", key: "damageTakenReductionPct" }],
      modifiers: [{ channel: "damagePct", when: HP_HALF_DOWN }],
    },
    [[13, 16], [19, 21], [24, 27], [28, 34]],
    "불굴이 받는 피해를 줄이지 않고, 체력이 절반 이하일 때 직접 피해가 n% 늘어납니다."),
  kind("ingo", "v2c_returner_undying", "인고", "boost",
    { frame: "conditional", modifiers: [{ channel: "damageTakenReductionPct", when: HP_HALF_DOWN }] },
    [[4, 5], [6, 8], [9, 10], [12, 14]],
    "불굴을 장착하면 체력이 절반 이하일 때 받는 피해가 n% 더 줄어듭니다."),
  // 극한 적응
  kind("suneung", "v2c_extremesurvivor_adaptation", "순응", "convert",
    { frame: "trade", passive: [{ op: "drop", key: "maxHpPct" }, { op: "add", key: "statusDamageReductionPct" }] },
    [[6, 8], [11, 13], [16, 18], [20, 24]],
    "극한 적응이 최대 체력을 올리지 않고 받는 상태 피해가 n% 줄어듭니다."),
  kind("naeseong", "v2c_extremesurvivor_adaptation", "내성", "boost",
    { frame: "flow", modifiers: [{ channel: "damageTakenReductionPct", when: { kind: "actions", op: "gte", count: 5 } }] },
    [[2.5, 3.5], [4.5, 5.5], [6.5, 7.5], [8.6, 10]],
    "극한 적응을 장착하면 내 행동이 5번 끝난 뒤부터 받는 피해가 n% 줄어듭니다.",
    { step: 0.1 }),
] as const;
