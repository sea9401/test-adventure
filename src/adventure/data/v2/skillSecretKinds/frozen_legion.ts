// 빙결 군단 · 냉기·근원 마법·모험가. 설계 6절 표의 순서대로 적는다.
//   범위는 측정 전 임시값이다. 부품이 없는 종류는 combat/skillSecretCustom/frozen_legion.ts와
//   combat/skillSecretDefinitions.ts(영겁빙옥·태초회귀)가 처리한다.
import { kind } from "../skillSecretFrames";

const CHILLED = { kind: "enemyStatus", tag: "chill", min: 1 } as const;

export const FROZEN_LEGION_SKILL_SECRET_KINDS = [
  // 강인함
  kind("gyeonin", "v2c_none_toughness", "견인", "convert",
    { frame: "trade", passive: [{ op: "drop", key: "maxHpPct" }, { op: "add", key: "damageTakenReductionPct" }] },
    [[3, 3], [5, 5], [7, 9], [11, 13]],
    "강인함이 최대 체력을 올리지 않고 받는 피해가 n% 줄어듭니다."),
  kind("hwalgi", "v2c_none_toughness", "활기", "boost",
    { frame: "conditional", modifiers: [{ channel: "damagePct", when: { kind: "selfHp", op: "gte", pct: 90 } }] },
    [[0.2, 0.6], [1.2, 1.6], [2.6, 3], [4.8, 5.6]],
    "강인함을 장착하면 체력이 90% 이상일 때 직접 피해가 n% 늘어납니다.",
    { step: 0.1 }),
  // 빙하진
  kind("hanpa", "v2c_frostmage_glacier", "한파", "boost",
    { frame: "conditional", modifiers: [{ channel: "damagePct", ownSkillOnly: true, when: CHILLED }] },
    [[6, 10], [14, 18], [24, 30], [38, 48]],
    "빙하진이 이미 한기가 있는 적에게 주는 피해가 n% 늘어납니다."),
  // 빙점 지배
  kind("yeohan", "v2c_cryomancer_freezingpoint", "여한", "boost",
    {
      frame: "next",
      modifiers: [{ channel: "damagePct", attack: "magicSkill", when: { kind: "since", mark: "freeze", within: 3 } }],
    },
    [[2, 2], [6, 8], [12, 14], [22, 24]],
    "빙점 지배를 장착하면 적을 빙결시킨 뒤 3행동 동안 마법 스킬 피해가 n% 늘어납니다."),
  // 영겁빙옥
  kind("bingwan", "v2c_frostsovereign_eternalprison", "빙관", "convert",
    { frame: "stacks", effects: [{ op: "damagePct" }] },
    [[102, 102], [104, 106], [108, 110], [116, 118]],
    "영겁빙옥이 한기를 2중첩만 쌓고 피해가 원래의 n%가 됩니다."),
  // 얼어붙은 심장
  kind("bingsim", "v2c_frostmage_frozenheart", "빙심", "convert",
    { frame: "trade", passive: [{ op: "drop", key: "maxMpPct" }, { op: "set", key: "magicDefPct" }] },
    [[16, 18], [20, 24], [28, 32], [38, 46]],
    "얼어붙은 심장이 최대 MP를 올리지 않고 마법 방어력 증가가 n%가 됩니다."),
  kind("naengcheol", "v2c_frostmage_frozenheart", "냉철", "boost",
    { frame: "guard", modifiers: [{ channel: "damageTakenReductionPct", when: CHILLED }] },
    [[3, 5], [7, 9], [11, 13], [17, 21]],
    "얼어붙은 심장을 장착하면 한기가 걸린 적에게 받는 피해가 n% 줄어듭니다."),
  // 태초회귀
  kind("wonjeom", "v2c_primordialmage_return", "원점", "convert", { frame: "trade" },
    [[15, 21], [29, 37], [45, 57], [69, 85]],
    "태초회귀가 주문식 변형을 쓰지 않고 기본 효과의 피해가 n% 늘어납니다."),
  kind("gwiwon", "v2c_primordialmage_return", "귀원", "boost", { frame: "widen" },
    [[80, 84], [88, 92], [96, 100], [106, 110]],
    "근원공명과 원소 주문 다섯을 함께 끼면 장착 순서가 가장 앞선 원소 주문 하나가 공명 재료로 흡수되지 않고 따로 발동합니다(SP는 그대로). 그때 태초회귀의 개벽 피해가 원래의 n%가 됩니다."),
  // 근원공명
  kind("geullyu", "v2c_primordialmage_resonance", "근류", "convert",
    { frame: "trade", passive: [{ op: "drop", key: "maxMpPct" }, { op: "set", key: "magicSkillDamagePct" }] },
    [[16, 16.6], [17.4, 18], [19, 19.8], [21.8, 22.8]],
    "근원공명이 최대 MP를 올리지 않고 마법 스킬 피해 증가가 n%가 됩니다.",
    { step: 0.1 }),
  kind("myeongdong", "v2c_primordialmage_resonance", "명동", "boost",
    {
      frame: "conditional",
      modifiers: [{ channel: "damagePct", attack: "magicSkill", when: { kind: "selfMp", op: "gte", pct: 50 } }],
    },
    [[0.2, 0.6], [1.2, 1.8], [2.8, 3.4], [5.2, 6]],
    "근원공명을 장착하면 MP가 절반 이상일 때 마법 스킬 피해가 n% 늘어납니다.",
    { step: 0.1 }),
  // 원초 증폭
  kind("chobyeon", "v2c_primordialmage_amplification", "초변", "convert", { frame: "split" },
    [[35, 35], [37, 39], [43, 45], [49, 51]],
    "원초 증폭이 장비의 치명타 피해 대신 내 치명타 확률을 마법 스킬 치명타 피해로 바꿉니다(확률 1%마다 0.5%, 최대 n%)."),
  kind("chogeuk", "v2c_primordialmage_amplification", "초극", "boost", { frame: "widen" },
    [[2, 2], [4, 6], [10, 12], [18, 20]],
    "원초 증폭의 변환 상한이 n%p 오릅니다."),
  // 완전식
  kind("yaksik", "v2c_primordialsage_completeformula", "약식", "convert", { frame: "stacks" },
    [[0.2, 0.8], [1.4, 2], [3, 3.6], [5.2, 6]],
    "완전식이 합계 2단계로 완성되고 완성 주문의 피해 증가가 n%가 됩니다. 완성 주문이 다음 행동을 앞당기지 않습니다.",
    { step: 0.1 }),
  kind("jeongsik", "v2c_primordialsage_completeformula", "정식", "boost", { frame: "widen" },
    [[35.1, 35.9], [36.7, 37.5], [38.7, 39.5], [41.9, 43.1]],
    "완전식의 완성 주문 관통이 n%가 됩니다.",
    { step: 0.1 }),
  // 수련
  kind("jeonnyeom", "v2c_none_diligence", "전념", "convert",
    { frame: "trade", passive: [{ op: "drop", key: "profPerKillBonus" }], modifiers: [{ channel: "damagePct" }] },
    [[0.2, 0.6], [1.2, 1.8], [2.6, 3.2], [5, 5.8]],
    "수련이 숙달 포인트를 더 주지 않고 직접 피해가 n% 늘어납니다.",
    { step: 0.1 }),
  kind("myeollyeo", "v2c_none_diligence", "면려", "boost", { frame: "extra" },
    [[20, 28], [36, 46], [56, 70], [90, 100]],
    "수련이 사냥에서 이길 때 n% 확률로 숙달 포인트를 하나 더 줍니다."),
] as const;
