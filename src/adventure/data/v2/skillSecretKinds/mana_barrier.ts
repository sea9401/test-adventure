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
    [[2, 2], [4, 8], [10, 12], [20, 22]],
    "비전 붕괴가 체력이 절반 이상인 적에게 주는 최종 피해가 n% 늘어납니다."),
  // 만법불침
  kind("eunggyeol", "v2c_lawguardian_inviolable", "응결", "convert",
    { frame: "trade", effects: [{ op: "remove", kind: "shield" }, { op: "set", kind: "selfBuffPct", field: "pct" }] },
    [[26, 30], [34, 38], [42, 48], [54, 64]],
    "만법불침이 보호막을 주지 않고 받는 피해 감소가 n%가 됩니다."),
  // 흉조 계열
  kind("simhyung", "v2c_shaman_omen3", "심흉", "convert",
    { frame: "stacks", passive: [{ op: "scaleToN", key: "enemyMagicVulnPctPerStack" }] },
    [[120, 124], [126, 130], [134, 138], [148, 152]],
    "흉조의 마법취약이 5중첩까지만 쌓이고 중첩당 효과가 원래의 n%가 됩니다."),
  // 만법수호영역
  kind("eungyeok", "v2c_lawguardian_domain", "응역", "convert", { frame: "stacks" },
    [[7, 7], [9, 9], [11, 11], [13, 13]],
    "만법수호영역의 영역 안정이 2중첩까지만 쌓이고 중첩당 받는 피해 감소가 n%가 됩니다."),
  kind("bulgoe", "v2c_lawguardian_domain", "불괴", "boost", { frame: "extra" },
    [[2, 4], [6, 10], [16, 18], [28, 34]],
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
    [[16, 16.6], [17.2, 18], [19, 19.8], [21.8, 22.8]],
    "대마도 이론이 최대 체력과 받는 피해 감소를 주지 않고 마법 스킬 피해 증가가 n%가 됩니다.",
    { step: 0.1 }),
  kind("simri", "v2c_archmage_theory", "심리", "boost",
    { frame: "conditional", modifiers: [{ channel: "damagePct", attack: "magicSkill", when: { kind: "selfShield" } }] },
    [[0.2, 0.6], [1.2, 1.8], [2.8, 3.2], [5, 6]],
    "대마도 이론을 장착하면 보호막이 있는 동안 마법 스킬 피해가 n% 늘어납니다.",
    { step: 0.1 }),
  // 마력 해체 계열
  kind("gwanma", "v2c_sage_magicdismantle", "관마", "convert",
    {
      frame: "trade",
      passive: [{ op: "drop", key: "enemyMagicDefReductionPct" }, { op: "add", key: "magicSkillDamagePct" }],
    },
    [[4, 5.1], [6.1, 7.1], [8.8, 9.9], [13.1, 14.6]],
    "마력 해체가 적 마법 방어를 낮추지 않고 마법 스킬 피해가 n% 늘어납니다.",
    { step: 0.1 }),
  kind("chimma", "v2c_sage_magicdismantle", "침마", "boost",
    { frame: "widen", modifiers: [{ channel: "dotDamagePct" }] },
    [[2, 4], [6, 8], [10, 12], [16, 20]],
    "마력 해체를 장착하면 지속 피해가 n% 늘어납니다."),
  // 마나 실드
  kind("maryu", "v2c_caster_acumen", "마류", "convert",
    { frame: "trade", modifiers: [{ channel: "damagePct", attack: "magicSkill", when: { kind: "selfBarrier" } }] },
    [[0.1, 0.2], [0.3, 0.5], [0.6, 0.8], [1.1, 1.3]],
    "마나 실드의 경감률이 절반이 되고, 실드가 남아 있는 동안 마법 스킬 피해가 n% 늘어납니다.",
    { step: 0.1 }),
  kind("jaemak", "v2c_caster_acumen", "재막", "boost", CUSTOM,
    [[8, 12], [16, 22], [28, 36], [46, 58]],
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
    [[42, 46], [50, 54], [58, 64], [72, 82]],
    "봉마대법이 전투 초반 마법 피해를 억누르지 않고 마법 방어력 증가가 n%가 됩니다."),
  kind("jibong", "v2c_spellsealer_greatward", "지봉", "boost",
    { frame: "widen", passive: [{ op: "add", key: "openingMagicDamageReductionPct" }] },
    [[2, 4], [6, 8], [10, 12], [16, 20]],
    "봉마대법의 전투 초반 마법 피해 억제가 n%p 오릅니다."),
  // 비전 이론
  kind("sunji", "v2c_arcanist_theory", "순지", "convert",
    { frame: "trade", passive: [{ op: "drop", key: "critPct" }, { op: "set", key: "statPct.int" }] },
    [[19, 19], [21, 23], [25, 27], [31, 33]],
    "비전 이론이 치명타 확률을 올리지 않고 지능 증가가 n%가 됩니다."),
  kind("myeongcheol", "v2c_arcanist_theory", "명철", "boost",
    { frame: "conditional", modifiers: [{ channel: "critPct", when: MP_HALF_UP }] },
    [[2, 2], [4, 4], [6, 8], [12, 14]],
    "비전 이론을 장착하면 MP가 절반 이상일 때 스킬 치명타 확률이 n%p 오릅니다. 치명타 확률 상한 75%는 그대로입니다."),
  // 총명 계열
  kind("jihae", "v2c_mage_acumen", "지해", "convert",
    { frame: "split", passive: [{ op: "scale", key: "statPct.int", pct: 50 }, { op: "add", key: "maxMpPct" }] },
    [[8, 12], [16, 20], [24, 28], [34, 42]],
    "총명의 지능 증가가 절반이 되고 최대 MP가 n% 늘어납니다."),
  kind("chonghye", "v2c_mage_acumen", "총혜", "boost",
    { frame: "conditional", modifiers: [{ channel: "damagePct", attack: "magicSkill", when: MP_HALF_UP }] },
    [[0.2, 0.6], [1.2, 1.8], [2.8, 3.4], [5.2, 6]],
    "총명을 장착하면 MP가 절반 이상일 때 마법 스킬 피해가 n% 늘어납니다.",
    { step: 0.1 }),
  // 명상
  kind("gimak", "v2c_mage_meditate", "기막", "convert",
    {
      frame: "shield",
      effects: [
        { op: "remove", kind: "manaRestore" },
        { op: "add", effect: { kind: "shield", pctMaxMp: 0, turns: 3 }, field: "pctMaxMp" },
      ],
    },
    [[8, 10], [12, 16], [20, 24], [30, 38]],
    "명상이 MP를 회복하지 않고 최대 MP n%의 보호막을 3행동 동안 줍니다."),
  kind("jeongjwa", "v2c_mage_meditate", "정좌", "boost", { frame: "conditional" },
    [[1, 1], [3, 3], [5, 5], [7, 9]],
    "명상이 MP가 절반 이하일 때 n% 확률로 MP를 두 배 회복합니다."),
  // 문장 회로
  kind("gakhoe", "v2c_runecaster_circuit", "각회", "convert",
    { frame: "trade", passive: [{ op: "drop", key: "maxMpPct" }, { op: "set", key: "critPct" }] },
    [[8, 8], [10, 10], [12, 14], [18, 20]],
    "문장 회로가 최대 MP를 올리지 않고 치명타 확률 증가가 n%가 됩니다."),
  kind("gwiryu", "v2c_runecaster_circuit", "귀류", "boost", { frame: "refund" },
    [[0.2, 0.9], [1.6, 2.4], [3.7, 4.4], [6.8, 8]],
    "문장 회로를 장착하면 스킬이 치명타일 때 소비한 MP의 n%를 돌려받습니다.",
    { step: 0.1 }),
] as const;
