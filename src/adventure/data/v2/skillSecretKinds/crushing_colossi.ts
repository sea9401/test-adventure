// 분쇄 거상 · 대지·검성·구조. 설계 6절 표의 순서대로 적는다.
//   범위는 측정 전 임시값이다. 이 무리는 모두 부품으로 된다.
import { kind } from "../skillSecretFrames";

const SHIELDED = { kind: "selfShield" } as const;

export const CRUSHING_COLOSSI_SKILL_SECRET_KINDS = [
  // 지각진
  kind("jinwon", "v2c_earthmage_tectonic", "진원", "boost",
    { frame: "conditional", modifiers: [{ channel: "damagePct", ownSkillOnly: true, when: SHIELDED }] },
    [[6, 8], [10, 12], [15, 18], [22, 27]],
    "지각진이 내 보호막이 남아 있을 때 피해를 n% 더 줍니다."),
  // 불동의 터
  kind("banseok", "v2c_tectomancer_ground", "반석", "convert",
    {
      frame: "widen",
      passive: [{ op: "drop", key: "shieldedMagicSkillDamagePct" }, { op: "add", key: "magicSkillDamagePct" }],
    },
    [[10, 11], [12, 13], [14, 15], [16, 18]],
    "불동의 터가 보호막이 없어도 걸리고 마법 스킬 피해 증가가 n%가 됩니다."),
  // 일검필살
  kind("gwiil", "v2c_swordsaint_transcendence", "귀일", "convert",
    {
      frame: "trade",
      passive: [{ op: "drop", key: "skillCritDmgPct" }, { op: "set", key: "singleHitPhysicalSkillDamagePct" }],
    },
    [[38, 40], [42, 45], [48, 52], [56, 62]],
    "일검필살이 스킬 치명타 피해를 올리지 않고 단일 타격 물리 스킬 피해 증가가 n%가 됩니다."),
  // 무심검
  kind("munyeom", "v2c_swordsaint_flash", "무념", "convert",
    { frame: "trade", effects: [{ op: "remove", kind: "enemyDelay" }, { op: "set", kind: "damage", field: "pierceDamagePct" }] },
    [[22, 24], [26, 29], [32, 36], [40, 46]],
    "무심검이 행동 지연을 걸지 않고 방어 무시 피해가 n%가 됩니다."),
  kind("musang", "v2c_swordsaint_flash", "무상", "boost",
    { frame: "conditional", modifiers: [{ channel: "damagePct", ownSkillOnly: true, when: { kind: "enemyDebuffed" } }] },
    [[6, 8], [10, 12], [15, 18], [22, 27]],
    "무심검이 이미 약화가 걸린 적에게 피해를 n% 더 줍니다."),
  // 검의 집중
  kind("yegeom", "v2c_swordmaster_focus", "예검", "convert",
    { frame: "trade", passive: [{ op: "drop", key: "critDmgPct" }, { op: "set", key: "statPct.str" }] },
    [[22, 23], [24, 26], [28, 31], [34, 38]],
    "검의 집중이 기본 공격 치명타 피해를 올리지 않고 힘 증가가 n%가 됩니다."),
  kind("yeose", "v2c_swordmaster_focus", "여세", "boost",
    { frame: "next", modifiers: [{ channel: "damagePct", attack: "skill", when: { kind: "flag", flag: "afterSkillCrit" } }] },
    [[5, 6], [8, 10], [12, 15], [18, 22]],
    "검의 집중을 장착하면 스킬이 치명타였을 때 다음 공격 스킬의 피해가 n% 늘어납니다."),
  // 지맥 융기
  kind("bunchul", "v2c_geomancer_upheaval", "분출", "convert",
    { frame: "split", effects: [{ op: "scale", kind: "shield", field: "pctMaxHp", pct: 50 }, { op: "damagePct" }] },
    [[108, 110], [112, 115], [118, 122], [126, 132]],
    "지맥 융기의 보호막이 절반이 되고 피해가 n%가 됩니다."),
  kind("jiban", "v2c_geomancer_upheaval", "지반", "boost",
    { frame: "widen", effects: [{ op: "set", kind: "shield", field: "pctMaxHp" }] },
    [[27, 28], [30, 32], [34, 37], [40, 45]],
    "지맥 융기의 보호막이 최대 체력의 n%가 됩니다."),
  // 암반 결계
  kind("papyeon", "v2c_geomancer_barrier", "파편", "convert",
    { frame: "trade", passive: [{ op: "drop", key: "skillShieldPowerPct" }, { op: "add", key: "magicSkillDamagePct" }] },
    [[6, 7], [8, 10], [12, 14], [16, 19]],
    "암반 결계가 보호막 생성량을 올리지 않고 마법 스킬 피해를 n% 올립니다."),
  kind("huam", "v2c_geomancer_barrier", "후암", "boost",
    { frame: "widen", passive: [{ op: "set", key: "skillShieldPowerPct" }] },
    [[36, 38], [40, 43], [46, 50], [55, 62]],
    "암반 결계의 보호막 생성량 증가가 n%가 됩니다."),
  // 지맥의 심장
  kind("jisim", "v2c_geomancer_heart", "지심", "convert",
    { frame: "trade", passive: [{ op: "drop", key: "statPct.spi" }, { op: "set", key: "statPct.int" }] },
    [[25, 26], [27, 29], [31, 34], [37, 41]],
    "지맥의 심장이 정신을 올리지 않고 지능 증가가 n%가 됩니다."),
  kind("jigi", "v2c_geomancer_heart", "지기", "boost",
    { frame: "conditional", modifiers: [{ channel: "damagePct", attack: "magicSkill", when: SHIELDED }] },
    [[3, 4], [5, 6], [8, 9], [11, 13]],
    "지맥의 심장을 장착하면 보호막이 있는 동안 마법 스킬 피해가 n% 늘어납니다."),
  // 생환
  kind("hoesaeng", "v2c_returner_survive", "회생", "convert",
    { frame: "shield", effects: [{ op: "remove", kind: "heal" }, { op: "set", kind: "shield", field: "pctMaxHp" }] },
    [[20, 22], [24, 27], [30, 34], [38, 44]],
    "생환이 체력을 회복하지 않고 보호막이 최대 체력의 n%가 됩니다."),
  kind("jaegi", "v2c_returner_survive", "재기", "boost",
    { frame: "conditional", modifiers: [{ channel: "damagePct", when: SHIELDED }] },
    [[3, 4], [5, 6], [8, 9], [11, 13]],
    "생환을 장착하면 보호막이 있는 동안 직접 피해가 n% 늘어납니다."),
  // 긴급 구조
  kind("gumyeong", "v2c_rescueexpert_rescue", "구명", "convert",
    {
      frame: "trade",
      effects: [
        { op: "remove", kind: "shield" },
        { op: "add", effect: { kind: "selfBuffPct", target: "damageReduction", pct: 0, turns: 3 }, field: "pct" },
      ],
    },
    [[6, 7], [8, 10], [12, 14], [16, 19]],
    "긴급 구조가 보호막을 주지 않고, 쓴 뒤 3행동 동안 받는 피해가 n% 줄어듭니다."),
  kind("geupgu", "v2c_rescueexpert_rescue", "급구", "boost",
    {
      frame: "widen",
      effects: [{ op: "const", kind: "shield", field: "turns", value: 5 }, { op: "set", kind: "shield", field: "pctMaxHp" }],
    },
    [[10, 11], [12, 13], [14, 16], [18, 21]],
    "긴급 구조의 보호막이 5행동 동안 남고 크기가 최대 체력의 n%가 됩니다."),
  // 사투
  kind("saryeok", "v2c_extremesurvivor_struggle", "사력", "convert",
    {
      frame: "trade",
      effects: [{ op: "remove", kind: "heal" }],
      modifiers: [{ channel: "damagePct", attack: "skill", when: { kind: "flag", flag: "afterOwnSkill" } }],
    },
    [[12, 14], [16, 19], [22, 26], [30, 36]],
    "사투가 체력을 회복하지 않고, 쓴 뒤 다음 공격 스킬의 피해가 n% 늘어납니다."),
  kind("baesu", "v2c_extremesurvivor_struggle", "배수", "boost",
    { frame: "guard", modifiers: [{ channel: "damageTakenReductionPct", when: SHIELDED }] },
    [[3, 4], [5, 6], [7, 8], [10, 12]],
    "사투를 장착하면 보호막이 있는 동안 받는 피해가 n% 줄어듭니다."),
] as const;
