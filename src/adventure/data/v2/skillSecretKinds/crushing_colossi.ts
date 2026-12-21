// 분쇄 거상 · 대지·검성·구조. 설계 6절 표의 순서대로 적는다.
//   범위는 측정 전 임시값이다. 이 무리는 모두 부품으로 된다.
import { kind } from "../skillSecretFrames";

const SHIELDED = { kind: "selfShield" } as const;

export const CRUSHING_COLOSSI_SKILL_SECRET_KINDS = [
  // 지각진
  kind("jinwon", "v2c_earthmage_tectonic", "진원", "boost",
    { frame: "conditional", modifiers: [{ channel: "damagePct", ownSkillOnly: true, when: SHIELDED }] },
    [[12, 17], [22, 26], [31, 36], [38, 48]],
    "지각진이 내 보호막이 남아 있을 때 주는 피해가 n% 늘어납니다."),
  // 불동의 터
  kind("banseok", "v2c_tectomancer_ground", "반석", "convert",
    {
      frame: "widen",
      // 불동의 터에는 조건 없는 마법 스킬 피해 증가가 없어서 더하기와 같다. 문장대로 바꾸기로 적는다.
      passive: [{ op: "drop", key: "shieldedMagicSkillDamagePct" }, { op: "set", key: "magicSkillDamagePct" }],
    },
    [[21.6, 22.3], [23, 23.6], [24.3, 25], [25.6, 26.6]],
    "불동의 터가 보호막이 없어도 걸리고 마법 스킬 피해 증가가 n%가 됩니다.",
    { step: 0.1 }),
  // 일검필살
  kind("gwiil", "v2c_swordsaint_transcendence", "귀일", "convert",
    {
      frame: "trade",
      passive: [{ op: "drop", key: "skillCritDmgPct" }, { op: "set", key: "singleHitPhysicalSkillDamagePct" }],
    },
    [[45.4, 46.3], [47.2, 48], [48.9, 49.8], [50.7, 51.9]],
    "일검필살이 스킬 치명타 피해를 올리지 않고 단일 타격 물리 스킬 피해 증가가 n%가 됩니다.",
    { step: 0.1 }),
  // 무심검
  kind("munyeom", "v2c_swordsaint_flash", "무념", "convert",
    { frame: "trade", effects: [{ op: "remove", kind: "enemyDelay" }, { op: "set", kind: "damage", field: "pierceDamagePct" }] },
    [[10, 12], [13, 15], [16, 18], [20, 22]],
    "무심검이 행동 지연을 걸지 않고 방어 무시 피해가 n%가 됩니다."),
  kind("musang", "v2c_swordsaint_flash", "무상", "boost",
    { frame: "conditional", modifiers: [{ channel: "damagePct", ownSkillOnly: true, when: { kind: "enemyDebuffed" } }] },
    [[2, 2.8], [3.6, 4.4], [5.2, 6], [7, 8]],
    "무심검이 이미 약화가 걸린 적에게 주는 피해가 n% 늘어납니다.",
    { step: 0.1 }),
  // 검의 집중
  kind("yegeom", "v2c_swordmaster_focus", "예검", "convert",
    { frame: "trade", passive: [{ op: "drop", key: "critDmgPct" }, { op: "set", key: "statPct.str" }] },
    [[19.9, 20.7], [21.4, 22.2], [22.9, 23.7], [24.6, 25.6]],
    "검의 집중이 기본 공격 치명타 피해를 올리지 않고 힘 증가가 n%가 됩니다.",
    { step: 0.1 }),
  kind("yeose", "v2c_swordmaster_focus", "여세", "boost",
    { frame: "next", modifiers: [{ channel: "damagePct", attack: "skill", when: { kind: "flag", flag: "afterSkillCrit" } }] },
    [[1.8, 2.5], [3.2, 4], [4.7, 5.4], [6.1, 7.2]],
    "검의 집중을 장착하면 스킬이 치명타였을 때 다음 공격 스킬의 피해가 n% 늘어납니다.",
    { step: 0.1 }),
  // 지맥 융기
  kind("bunchul", "v2c_geomancer_upheaval", "분출", "convert",
    { frame: "split", effects: [{ op: "scale", kind: "shield", field: "pctMaxHp", pct: 50 }, { op: "damagePct" }] },
    [[107, 109], [112, 114], [117, 119], [121, 125]],
    "지맥 융기의 보호막이 절반이 되고 피해가 원래의 n%가 됩니다."),
  kind("jiban", "v2c_geomancer_upheaval", "지반", "boost",
    { frame: "widen", effects: [{ op: "set", kind: "shield", field: "pctMaxHp" }] },
    [[36, 40], [43, 47], [50, 52], [53, 63]],
    "지맥 융기의 보호막이 최대 체력의 n%가 됩니다."),
  // 암반 결계
  kind("papyeon", "v2c_geomancer_barrier", "파편", "convert",
    { frame: "trade", passive: [{ op: "drop", key: "skillShieldPowerPct" }, { op: "add", key: "magicSkillDamagePct" }] },
    [[1.7, 2.4], [3.1, 3.7], [4.4, 5.1], [5.8, 6.8]],
    "암반 결계가 보호막 생성량을 올리지 않고 마법 스킬 피해가 n% 늘어납니다.",
    { step: 0.1 }),
  kind("huam", "v2c_geomancer_barrier", "후암", "boost",
    { frame: "widen", passive: [{ op: "set", key: "skillShieldPowerPct" }] },
    [[49, 54], [59, 65], [70, 73], [74, 88]],
    "암반 결계의 보호막 생성량 증가가 n%가 됩니다."),
  // 지맥의 심장
  kind("jisim", "v2c_geomancer_heart", "지심", "convert",
    { frame: "trade", passive: [{ op: "drop", key: "statPct.spi" }, { op: "set", key: "statPct.int" }] },
    [[25, 26], [27, 27], [31, 31], [36, 36]],
    "지맥의 심장이 정신을 올리지 않고 지능 증가가 n%가 됩니다."),
  kind("jigi", "v2c_geomancer_heart", "지기", "boost",
    { frame: "conditional", modifiers: [{ channel: "damagePct", attack: "magicSkill", when: SHIELDED }] },
    [[1.5, 2.1], [2.7, 3.3], [3.9, 4.5], [5.2, 6]],
    "지맥의 심장을 장착하면 보호막이 있는 동안 마법 스킬 피해가 n% 늘어납니다.",
    { step: 0.1 }),
  // 생환
  kind("hoesaeng", "v2c_returner_survive", "회생", "convert",
    { frame: "shield", effects: [{ op: "remove", kind: "heal" }, { op: "set", kind: "shield", field: "pctMaxHp" }] },
    [[32, 37], [42, 46], [51, 55], [56, 68]],
    "생환이 체력을 회복하지 않고 보호막이 최대 체력의 n%가 됩니다."),
  kind("jaegi", "v2c_returner_survive", "재기", "boost",
    { frame: "conditional", modifiers: [{ channel: "damagePct", when: SHIELDED }] },
    [[1.6, 2.2], [2.8, 3.4], [4, 4.6], [5.2, 6.2]],
    "생환을 장착하면 보호막이 있는 동안 직접 피해가 n% 늘어납니다.",
    { step: 0.1 }),
  // 긴급 구조
  kind("gumyeong", "v2c_rescueexpert_rescue", "구명", "convert",
    {
      frame: "trade",
      effects: [
        { op: "remove", kind: "shield" },
        { op: "add", effect: { kind: "selfBuffPct", target: "damageReduction", pct: 0, turns: 3 }, field: "pct" },
      ],
    },
    [[12, 15], [18, 20], [23, 25], [26, 32]],
    "긴급 구조가 보호막을 주지 않고, 쓴 뒤 3행동 동안 받는 피해가 n% 줄어듭니다."),
  kind("geupgu", "v2c_rescueexpert_rescue", "급구", "boost",
    {
      frame: "widen",
      effects: [{ op: "const", kind: "shield", field: "turns", value: 5 }, { op: "set", kind: "shield", field: "pctMaxHp" }],
    },
    [[16, 18], [20, 22], [24, 25], [26, 32]],
    "긴급 구조의 보호막이 5행동 동안 남고 크기가 최대 체력의 n%가 됩니다."),
  // 사투
  kind("saryeok", "v2c_extremesurvivor_struggle", "사력", "convert",
    {
      frame: "trade",
      effects: [{ op: "remove", kind: "heal" }],
      modifiers: [{ channel: "damagePct", attack: "skill", when: { kind: "flag", flag: "afterOwnSkill" } }],
    },
    [[24, 29], [34, 38], [43, 47], [48, 60]],
    "사투가 체력을 회복하지 않고, 쓴 뒤 다음 공격 스킬의 피해가 n% 늘어납니다."),
  kind("baesu", "v2c_extremesurvivor_struggle", "배수", "boost",
    { frame: "guard", modifiers: [{ channel: "damageTakenReductionPct", when: SHIELDED }] },
    [[6, 7], [10, 12], [14, 16], [17, 21]],
    "사투를 장착하면 보호막이 있는 동안 받는 피해가 n% 줄어듭니다."),
] as const;
