// 마력 결계 · 마법·결계. 설계 6절 표의 순서대로 적는다.
//   범위는 측정 전 임시값이다. 부품이 없는 종류는 combat/skillSecretCustom/mana_barrier.ts가 처리한다.
import { CUSTOM, kind } from "../skillSecretFrames";

const MP_HALF_UP = { kind: "selfMp", op: "gte", pct: 50 } as const;

export const MANA_BARRIER_SKILL_SECRET_KINDS = [
  // 비전 붕괴
  kind("apgoe", "v2c_archmage_collapse", "압괴", "boost",
    {
      frame: "conditional",
      modifiers: [{ channel: "damagePct", ownSkillOnly: true, when: { kind: "enemyHp", op: "gte", pct: 50 } }],
    },
    [[3, 4], [5, 6], [7, 9], [11, 14]],
    "비전 붕괴가 체력이 절반 이상인 적에게 최종 피해를 n% 더 줍니다."),
  // 만법불침
  kind("eunggyeol", "v2c_lawguardian_inviolable", "응결", "convert",
    { frame: "trade", effects: [{ op: "remove", kind: "shield" }, { op: "set", kind: "selfBuffPct", field: "pct" }] },
    [[26, 28], [30, 32], [34, 37], [40, 45]],
    "만법불침이 보호막을 주지 않고 받는 피해 감소가 n%가 됩니다."),
  // 흉조 계열
  kind("simhyung", "v2c_shaman_omen3", "심흉", "convert",
    { frame: "stacks", passive: [{ op: "scaleToN", key: "enemyMagicVulnPctPerStack" }] },
    [[160, 165], [170, 180], [185, 195], [205, 220]],
    "흉조의 마법취약이 5중첩까지만 쌓이고 중첩당 효과가 원래의 n%가 됩니다."),
  // 만법수호영역
  kind("eungyeok", "v2c_lawguardian_domain", "응역", "convert", { frame: "stacks" },
    [[7, 7], [8, 8], [9, 9], [10, 11]],
    "만법수호영역의 영역 안정이 2중첩까지만 쌓이고 중첩당 받는 피해 감소가 n%가 됩니다."),
  kind("bulgoe", "v2c_lawguardian_domain", "불괴", "boost", { frame: "extra" },
    [[8, 10], [12, 14], [16, 19], [23, 28]],
    "만법수호영역의 결계가 소모될 때 n% 확률로 그 결계가 소모되지 않습니다."),
  // 대마도 이론
  kind("pyeonri", "v2c_archmage_theory", "편리", "convert",
    {
      frame: "trade",
      passive: [
        { op: "drop", key: "maxHpPct" },
        { op: "drop", key: "damageTakenReductionPct" },
        { op: "set", key: "magicSkillDamagePct" },
      ],
    },
    [[19, 20], [21, 22], [23, 25], [27, 30]],
    "대마도 이론이 최대 체력과 받는 피해 감소를 주지 않고 마법 스킬 피해 증가가 n%가 됩니다."),
  kind("simri", "v2c_archmage_theory", "심리", "boost",
    { frame: "conditional", modifiers: [{ channel: "damagePct", attack: "magicSkill", when: { kind: "selfShield" } }] },
    [[2, 3], [4, 5], [6, 7], [9, 11]],
    "대마도 이론을 장착하면 보호막이 있는 동안 마법 스킬 피해가 n% 늘어납니다."),
  // 마력 해체 계열
  kind("gwanma", "v2c_sage_magicdismantle", "관마", "convert",
    {
      frame: "trade",
      passive: [{ op: "drop", key: "enemyMagicDefReductionPct" }, { op: "add", key: "magicSkillDamagePct" }],
    },
    [[4, 5], [6, 7], [8, 9], [11, 13]],
    "마력 해체가 적 마법 방어를 낮추지 않고 마법 스킬 피해가 n% 늘어납니다."),
  kind("chimma", "v2c_sage_magicdismantle", "침마", "boost",
    { frame: "widen", modifiers: [{ channel: "dotDamagePct" }] },
    [[2, 3], [4, 5], [6, 7], [9, 11]],
    "마력 해체를 장착하면 지속 피해가 n% 늘어납니다."),
  // 마나 실드
  kind("maryu", "v2c_caster_acumen", "마류", "convert",
    { frame: "trade", modifiers: [{ channel: "damagePct", attack: "magicSkill", when: { kind: "selfBarrier" } }] },
    [[5, 6], [7, 8], [9, 11], [13, 16]],
    "마나 실드의 경감률이 절반이 되고, 실드가 남아 있는 동안 마법 스킬 피해가 n% 늘어납니다."),
  kind("jaemak", "v2c_caster_acumen", "재막", "boost", CUSTOM,
    [[8, 10], [12, 15], [18, 22], [27, 33]],
    "마나 실드의 내구도가 n% 늘어납니다."),
  // 봉마대법
  kind("geumma", "v2c_spellsealer_greatward", "금마", "convert",
    {
      frame: "trade",
      passive: [
        { op: "drop", key: "openingMagicDamageReductionPct" },
        { op: "drop", key: "openingMagicDamageReductionPhases" },
        { op: "set", key: "magicDefPct" },
      ],
    },
    [[42, 44], [46, 48], [50, 53], [57, 62]],
    "봉마대법이 전투 초반 마법 피해를 억누르지 않고 마법 방어력 증가가 n%가 됩니다."),
  kind("jibong", "v2c_spellsealer_greatward", "지봉", "boost",
    { frame: "widen", passive: [{ op: "add", key: "openingMagicDamageReductionPct" }] },
    [[2, 3], [4, 5], [6, 7], [9, 11]],
    "봉마대법의 전투 초반 마법 피해 억제가 n%p 늘어납니다."),
  // 비전 이론
  kind("sunji", "v2c_arcanist_theory", "순지", "convert",
    { frame: "trade", passive: [{ op: "drop", key: "critPct" }, { op: "set", key: "statPct.int" }] },
    [[21, 22], [23, 24], [25, 26], [28, 30]],
    "비전 이론이 치명타 확률을 올리지 않고 지능 증가가 n%가 됩니다."),
  kind("myeongcheol", "v2c_arcanist_theory", "명철", "boost",
    { frame: "conditional", modifiers: [{ channel: "critPct", when: MP_HALF_UP }] },
    [[2, 2], [3, 3], [4, 5], [7, 8]],
    "비전 이론을 장착하면 MP가 절반 이상일 때 스킬 치명타 확률이 n%p 오릅니다."),
  // 총명 계열
  kind("jihae", "v2c_mage_acumen", "지해", "convert",
    { frame: "split", passive: [{ op: "scale", key: "statPct.int", pct: 50 }, { op: "add", key: "maxMpPct" }] },
    [[8, 10], [12, 14], [16, 18], [21, 25]],
    "총명의 지능 증가가 절반이 되고 최대 MP가 n% 늘어납니다."),
  kind("chonghye", "v2c_mage_acumen", "총혜", "boost",
    { frame: "conditional", modifiers: [{ channel: "damagePct", attack: "magicSkill", when: MP_HALF_UP }] },
    [[1, 2], [3, 4], [5, 6], [8, 10]],
    "총명을 장착하면 MP가 절반 이상일 때 마법 스킬 피해가 n% 늘어납니다."),
  // 명상
  kind("gimak", "v2c_mage_meditate", "기막", "convert",
    {
      frame: "shield",
      effects: [
        { op: "remove", kind: "manaRestore" },
        { op: "add", effect: { kind: "shield", pctMaxMp: 0, turns: 3 }, field: "pctMaxMp" },
      ],
    },
    [[8, 9], [10, 12], [14, 16], [19, 23]],
    "명상이 MP를 회복하지 않고 최대 MP n%의 보호막을 3행동 동안 줍니다."),
  kind("jeongjwa", "v2c_mage_meditate", "정좌", "boost", { frame: "conditional" },
    [[8, 8], [9, 9], [10, 11], [13, 14]],
    "명상이 MP가 절반 이하일 때 MP를 최대 MP의 n%만큼 회복합니다."),
  // 문장 회로
  kind("gakhoe", "v2c_runecaster_circuit", "각회", "convert",
    { frame: "trade", passive: [{ op: "drop", key: "maxMpPct" }, { op: "set", key: "critPct" }] },
    [[8, 8], [9, 9], [10, 11], [13, 14]],
    "문장 회로가 최대 MP를 올리지 않고 치명타 확률 증가가 n%가 됩니다."),
  kind("gwiryu", "v2c_runecaster_circuit", "귀류", "boost", { frame: "refund" },
    [[10, 12], [14, 17], [20, 24], [30, 36]],
    "문장 회로를 장착하면 스킬이 치명타일 때 소비한 MP의 n%를 돌려받습니다."),
] as const;
