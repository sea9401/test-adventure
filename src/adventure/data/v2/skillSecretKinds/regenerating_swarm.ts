// 재생 군체 · 화염·성기사·사제. 설계 6절 표의 순서대로 적는다.
//   범위는 측정 전 임시값이다. 부품이 없는 종류는 combat/skillSecretCustom/regenerating_swarm.ts가 처리한다.
import { CUSTOM, kind } from "../skillSecretFrames";

const BURNING = { kind: "enemyStatus", tag: "burn", min: 1 } as const;
const OWN_SKILL_DAMAGE = { channel: "damagePct", ownSkillOnly: true } as const;

export const REGENERATING_SWARM_SKILL_SECRET_KINDS = [
  // 홍련술
  kind("yeonhwa", "v2c_firemage_inferno", "연화", "boost",
    { frame: "conditional", modifiers: [{ ...OWN_SKILL_DAMAGE, when: BURNING }] },
    [[8, 11], [14, 18], [21, 24], [26, 32]],
    "홍련술이 이미 연소 중인 적에게 주는 직접 피해가 n% 늘어납니다."),
  // 홍염의 낙인
  kind("nagyeom", "v2c_pyromancer_brand", "낙염", "boost",
    { frame: "conditional", modifiers: [{ channel: "dotDamagePct", when: { kind: "enemyDotVuln" } }] },
    [[8, 11], [14, 17], [20, 23], [25, 31]],
    "홍염의 낙인을 장착하면 적에게 지속 피해 취약이 걸려 있는 동안 지속 피해가 n% 늘어납니다."),
  // 겁화 붕괴
  kind("geoppok", "v2c_infernomancer_collapse", "겁폭", "convert",
    {
      frame: "trade",
      effects: [{ op: "scale", kind: "damage", field: "pierceDamagePct", pct: 0 }],
      modifiers: [{ ...OWN_SKILL_DAMAGE, when: BURNING }],
    },
    [[38, 40], [42, 44], [46, 48], [50, 52]],
    "겁화 붕괴가 방어 무시 추가 피해를 주지 않고, 연소 중인 적에게 최종 피해가 n% 늘어납니다."),
  // 불씨의 지배
  kind("hwasim", "v2c_firemage_ember", "화심", "convert",
    { frame: "trade", passive: [{ op: "drop", key: "statPct.int" }, { op: "set", key: "magicSkillDamagePct" }] },
    [[15, 15.8], [16.6, 17.4], [18.2, 19], [19.7, 20.9]],
    "불씨의 지배가 지능을 올리지 않고 마법 스킬 피해 증가가 n%가 됩니다.",
    { step: 0.1 }),
  kind("yeosin", "v2c_firemage_ember", "여신", "boost",
    { frame: "widen", passive: [{ op: "add", key: "burnDamagePct" }] },
    [[8, 11], [14, 18], [21, 24], [26, 32]],
    "불씨의 지배를 장착하면 연소 피해도 n% 늘어납니다."),
  // 성역 선포
  kind("seongchuk", "v2c_radiantknight_verdict", "성축", "convert", CUSTOM,
    [[17, 19], [20, 22], [23, 24], [25, 29]],
    "성역 선포가 체력을 회복하지 않고 행동마다 얻는 성력이 n이 됩니다."),
  kind("seonggye", "v2c_radiantknight_verdict", "성계", "boost",
    { frame: "conditional", modifiers: [{ channel: "damageTakenReductionPct", when: { kind: "sanctuary" } }] },
    [[4, 5], [6, 8], [9, 10], [12, 14]],
    "성역 선포가 이어지는 동안 받는 피해가 n% 줄어듭니다."),
  // 성휘의 가호
  kind("hwigap", "v2c_radiantknight_grace", "휘갑", "convert",
    { frame: "trade", passive: [{ op: "drop", key: "statPct.spi" }, { op: "set", key: "damageTakenReductionPct" }] },
    [[10, 11], [12, 13], [15, 15], [16, 18]],
    "성휘의 가호가 정신을 올리지 않고 받는 피해 감소가 n%가 됩니다."),
  kind("hwigwang", "v2c_radiantknight_grace", "휘광", "boost",
    { frame: "conditional", modifiers: [{ channel: "damagePct", when: { kind: "selfHp", op: "gte", pct: 50 } }] },
    [[1.3, 2], [2.1, 2.4], [3, 3.6], [5.8, 6.6]],
    "성휘의 가호를 장착하면 체력이 절반 이상일 때 직접 피해가 n% 늘어납니다.",
    { step: 0.1 }),
  // 신성한 가호
  kind("seongyu", "v2c_templar_aegis", "성유", "convert",
    { frame: "trade", passive: [{ op: "drop", key: "healPowerPct" }, { op: "set", key: "defPct" }] },
    [[20, 23], [25, 27], [29, 30], [31, 37]],
    "신성한 가호가 회복량을 올리지 않고 방어력 증가가 n%가 됩니다."),
  kind("seongmak", "v2c_templar_aegis", "성막", "boost", { frame: "shield" },
    [[16, 22], [28, 34], [40, 46], [50, 62]],
    "신성한 가호를 장착하면 회복 스킬의 넘친 회복량의 n%만큼 보호막을 얻습니다."),
  // 심판의 빛
  kind("jeongjoe", "v2c_templar_smite", "정죄", "convert",
    { frame: "trade", effects: [{ op: "remove", kind: "heal" }], modifiers: [OWN_SKILL_DAMAGE] },
    [[20, 24], [28, 32], [36, 39], [40, 50]],
    "심판의 빛이 체력을 회복하지 않고 최종 피해가 n% 늘어납니다."),
  kind("jagwang", "v2c_templar_smite", "자광", "boost", { frame: "shield" },
    [[29, 35], [36, 46], [56, 70], [90, 110]],
    "심판의 빛이 회복한 체력의 n%만큼 보호막을 얻습니다."),
  // 영원의 서약
  kind("seogeom", "v2c_dawnpaladin_covenant", "서검", "convert",
    { frame: "trade", passive: [{ op: "drop", key: "healPowerPct" }, { op: "set", key: "statPct.str" }] },
    [[22.6, 23.6], [24, 25], [26.4, 27.4], [28.4, 29.8]],
    "영원의 서약이 회복량을 올리지 않고 힘 증가가 n%가 됩니다.",
    { step: 0.1 }),
  kind("seogwang", "v2c_dawnpaladin_covenant", "서광", "boost",
    { frame: "conditional", modifiers: [{ channel: "damagePct", when: { kind: "holyPower", min: 50 } }] },
    [[1.8, 2.4], [3.2, 3.9], [4.6, 5.2], [6, 7]],
    "영원의 서약을 장착하면 성력이 50 이상일 때 직접 피해가 n% 늘어납니다.",
    { step: 0.1 }),
  // 회복 계열
  kind("hosin", "v2c_acolyte_mana", "호신", "convert",
    { frame: "shield", passive: [{ op: "scale", key: "healPowerPct", pct: 50 }] },
    [[11, 13], [15, 17], [19, 21], [24, 26]],
    "회복의 회복량 증가가 절반이 되고, 회복 스킬을 쓸 때 회복량의 n%만큼 보호막을 얻습니다."),
  kind("sosaeng", "v2c_acolyte_mana", "소생", "boost",
    { frame: "next", modifiers: [{ channel: "damagePct", attack: "skill", when: { kind: "flag", flag: "afterHeal" } }] },
    [[8, 11], [14, 18], [21, 24], [26, 32]],
    "회복을 장착하면 회복 스킬을 쓴 뒤 다음 공격 스킬의 피해가 n% 늘어납니다."),
  // 성전의 심판
  kind("seongto", "v2c_crusader_judgment", "성토", "convert",
    { frame: "trade", effects: [{ op: "remove", kind: "selfBuffPct" }], modifiers: [OWN_SKILL_DAMAGE] },
    [[12, 12], [14, 14], [24, 26], [29, 31]],
    "성전의 심판이 받는 피해 감소를 걸지 않고 최종 피해가 n% 늘어납니다."),
  kind("seonggap", "v2c_crusader_judgment", "성갑", "boost",
    {
      frame: "extend",
      effects: [
        { op: "set", kind: "selfBuffPct", field: "pct" },
        { op: "const", kind: "selfBuffPct", field: "turns", value: 5 },
      ],
    },
    [[10, 10], [12, 12], [14, 14], [15, 17]],
    "성전의 심판의 받는 피해 감소가 n%가 되고 5행동 동안 걸립니다."),
  // 불굴의 맹세
  kind("cheolmaeng", "v2c_crusader_oath", "철맹", "convert",
    { frame: "trade", passive: [{ op: "drop", key: "healPowerPct" }, { op: "set", key: "defPct" }] },
    [[24, 27], [29, 31], [33, 34], [35, 41]],
    "불굴의 맹세가 회복량을 올리지 않고 방어력 증가가 n%가 됩니다."),
  kind("seowon", "v2c_crusader_oath", "서원", "boost",
    {
      frame: "next",
      modifiers: [{ channel: "damageTakenReductionPct", when: { kind: "since", mark: "heal", within: 2 } }],
    },
    [[5, 7], [9, 11], [13, 15], [16, 20]],
    "불굴의 맹세를 장착하면 회복 스킬을 쓴 뒤 2행동 동안 받는 피해가 n% 줄어듭니다."),
] as const;
