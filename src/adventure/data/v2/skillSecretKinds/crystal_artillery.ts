// 수정 포대 · 바람·원소. 설계 6절 표의 순서대로 적는다.
//   범위는 측정 전 임시값이다. 부품이 없는 종류는 combat/skillSecretCustom/crystal_artillery.ts가 처리한다.
import { CUSTOM, kind } from "../skillSecretFrames";

const OWN_SKILL_DAMAGE = { channel: "damagePct", ownSkillOnly: true } as const;
const WIND_FULL = { kind: "windFull" } as const;

export const CRYSTAL_ARTILLERY_SKILL_SECRET_KINDS = [
  // 오원소 폭주
  kind("dawon", "v2c_elementallord_surge", "다원", "convert", CUSTOM,
    [[6, 6], [8, 8], [10, 10], [11, 13]],
    "오원소 폭주가 개벽을 쓰지 않고, 장착한 하위 원소 주문 하나마다 피해가 n% 늘어납니다."),
  // 마력탄
  kind("chungtan", "v2c_mage_boltcast", "충탄", "boost",
    { frame: "conditional", modifiers: [{ ...OWN_SKILL_DAMAGE, scale: { by: "selfMpPct", full: 100 } }] },
    [[10, 14], [18, 21], [26, 29], [31, 39]],
    "마력탄이 MP가 많이 남아 있을수록 강해져 피해가 최대 n% 늘어납니다."),
  // 템페스트 버스트
  kind("janpung", "v2c_stormbringer_burst", "잔풍", "boost", CUSTOM,
    [[6, 9], [12, 14], [17, 20], [22, 26]],
    "템페스트 버스트가 기류를 소비할 때 n% 확률로 기류 하나를 남깁니다."),
  // 질풍술
  kind("jeongpung", "v2c_windmage_tempest", "정풍", "convert",
    { frame: "trade", effects: [{ op: "remove", kind: "selfHaste" }], modifiers: [OWN_SKILL_DAMAGE] },
    [[10, 12], [14, 16], [18, 21], [25, 30]],
    "질풍술이 다음 행동 간격을 줄이지 않고 피해가 n% 늘어납니다."),
  kind("yeonpung", "v2c_windmage_tempest", "연풍", "boost", CUSTOM,
    [[16, 23], [30, 36], [43, 50], [54, 66]],
    "질풍술이 맞으면 n% 확률로 기류를 하나 더 얻습니다."),
  // 에어 블레이드
  kind("champung", "v2c_aeromancer_blade", "참풍", "convert",
    {
      frame: "trade",
      effects: [{ op: "remove", kind: "selfHaste" }, { op: "set", kind: "damage", field: "pierceDamagePct" }],
    },
    [[0.1, 0.8], [1.6, 2.3], [3.5, 4.3], [6.6, 7.7]],
    "에어 블레이드가 다음 행동 간격을 줄이지 않고 방어 무시 추가 피해가 n%가 됩니다.",
    { step: 0.1 }),
  kind("seonpung", "v2c_aeromancer_blade", "선풍", "boost",
    { frame: "conditional", modifiers: [{ channel: "critDmgPct", ownSkillOnly: true, when: WIND_FULL }] },
    [[14, 20], [25, 31], [37, 42], [44, 56]],
    "에어 블레이드가 기류가 가득 찼을 때 치명타 피해가 n% 늘어납니다."),
  // 기류 제어
  kind("nongnyu", "v2c_aeromancer_current", "농류", "convert",
    { frame: "stacks", passive: [{ op: "set", key: "windCurrentDamagePctPerStack" }] },
    [[1.8, 2.4], [3.2, 3.9], [4.6, 5.2], [6.2, 7]],
    "기류 제어의 기류가 2개까지만 쌓이고 기류당 피해 증가가 n%가 됩니다.",
    { step: 0.1 }),
  kind("seollyu", "v2c_aeromancer_current", "선류", "boost",
    { frame: "conditional", modifiers: [{ channel: "critPct", attack: "magicSkill", when: WIND_FULL }] },
    [[5, 7], [9, 11], [13, 15], [16, 20]],
    "기류 제어를 장착하면 기류가 가득 찼을 때 마법 스킬의 치명타 확률이 n%p 오릅니다. 치명타 확률 상한 75%는 그대로입니다."),
  // 바람의 정신
  kind("pungmak", "v2c_aeromancer_spirit", "풍막", "convert",
    {
      frame: "shield",
      passive: [{ op: "drop", key: "windCurrentMpRestorePctPerStack" }, { op: "set", key: "windCurrentShieldPctPerStack" }],
    },
    [[10, 11], [12, 13], [14, 14], [15, 19]],
    "바람의 정신이 MP를 회복하지 않고 기류당 보호막이 최대 MP의 n%가 됩니다."),
  kind("pungsik", "v2c_aeromancer_spirit", "풍식", "boost", { frame: "refund" },
    [[0.2, 0.2], [0.4, 0.4], [0.6, 0.8], [1.2, 1.4]],
    "바람의 정신이 기류를 소비할 때도 소비한 기류당 최대 MP의 n%를 회복합니다.",
    { step: 0.1 }),
  // 폭풍의 의지
  kind("pogui", "v2c_stormbringer_will", "폭의", "convert",
    { frame: "trade", passive: [{ op: "drop", key: "windCurrentReleaseEvades" }] },
    [[22, 26], [29, 33], [40, 44], [46, 56]],
    "폭풍의 의지가 확정 회피를 주지 않고, 기류를 가득 소비한 뒤 다음 질풍술이나 에어 블레이드의 피해가 n% 늘어납니다."),
  kind("pungan", "v2c_stormbringer_will", "풍안", "boost", { frame: "widen" },
    [[29, 35], [47, 55], [71, 75], [90, 100]],
    "폭풍의 의지가 기류 2개만 소비해도 n% 확률로 발동합니다."),
  // 바람의 흐름
  kind("sunpung", "v2c_windmage_flow", "순풍", "convert",
    { frame: "trade", passive: [{ op: "drop", key: "evasionPct" }, { op: "set", key: "accuracyPct" }] },
    [[24, 26], [30, 32], [36, 37], [38, 46]],
    "바람의 흐름이 회피를 올리지 않고 적중도 증가가 n%가 됩니다."),
  kind("yeokpung", "v2c_windmage_flow", "역풍", "boost", { frame: "extra" },
    [[22, 30], [38, 47], [58, 64], [69, 85]],
    "바람의 흐름을 장착하면 회피할 때마다 n% 확률로 기류를 하나 얻습니다."),
  // 원소 공명
  kind("gongjin", "v2c_elementallord_resonance", "공진", "convert", CUSTOM,
    [[85, 103], [121, 139], [157, 175], [180, 220]],
    "원소 공명이 마나 환류를 주지 않고 오원소 폭주에 더하는 추가 피해가 n% 늘어납니다."),
  kind("hwanwon", "v2c_elementallord_resonance", "환원", "boost", { frame: "refund" },
    [[18, 24], [32, 38], [46, 52], [54, 70]],
    "원소 공명의 마나 환류가 n% 늘어납니다."),
] as const;
