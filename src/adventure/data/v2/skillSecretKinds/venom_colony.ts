// 맹독 군락 · 독·생존. 설계 6절 표의 순서대로 적는다.
//   범위는 측정 전 임시값이다. 전용 처리는 combat/skillSecretVenom.ts(급독)와 combat/skillSecretCustom/regenerating_swarm.ts(명의)에 있다.
import { kind } from "../skillSecretFrames";

const DEEP_POISON = { kind: "enemyStatus", tag: "poison", min: 5 } as const;

export const VENOM_COLONY_SKILL_SECRET_KINDS = [
  // 독침
  kind("nongchim", "v2c_rogue_poison", "농침", "convert",
    {
      frame: "stacks",
      effects: [
        { op: "const", kind: "dot", field: "stacks", value: 1 },
        { op: "scale", kind: "dot", field: "flatPerStack" },
        { op: "scale", kind: "dot", field: "pctMaxHpPerStack" },
      ],
    },
    [[155, 167], [179, 191], [203, 214], [215, 245]],
    "독침이 중독을 1중첩만 걸고 중첩당 피해가 원래의 n%가 됩니다."),
  // 만독개화
  kind("geupwa", "v2c_myriadvenom_mutation", "급화", "convert",
    {
      frame: "stacks",
      effects: [
        { op: "const", kind: "dot", field: "stacks", value: 3 },
        { op: "scale", kind: "stackPayoffDamage", field: "perStackFlat", plus: 100 },
        { op: "scale", kind: "stackPayoffDamage", field: "spCostPerStackFlat", plus: 100 },
      ],
    },
    [[22, 27], [32, 36], [41, 45], [46, 58]],
    "만독개화가 중독을 3중첩만 심고, 독 깊이에 따른 추가 피해가 n% 늘어납니다."),
  // 무저갱 개방
  kind("mugan", "v2c_abaddon_abyss", "무간", "convert",
    {
      frame: "trade",
      effects: [
        { op: "remove", kind: "enemyDotVuln" },
        { op: "scale", kind: "stackPayoffDamage", field: "perStackFlat", plus: 100 },
      ],
    },
    [[24, 29], [34, 38], [43, 47], [48, 60]],
    "무저갱 개방이 지속 피해 증가를 걸지 않고, 중독과 마법 취약 중첩에 따른 추가 피해가 n% 늘어납니다."),
  // 맹독 계열
  kind("geupdok", "v2c_venomist_virulence", "급독", "convert",
    { frame: "split", passive: [{ op: "scale", key: "poisonDamagePct", pct: 50 }] },
    [[23, 26], [29, 33], [36, 39], [43, 47]],
    "맹독의 중독 피해 증가가 절반이 되고, 중독을 걸 때 그 독 1회분 피해의 n%만큼 바로 피해를 줍니다."),
  kind("chukdok", "v2c_venomist_virulence", "축독", "boost",
    { frame: "conditional", modifiers: [{ channel: "dotDamagePct", when: DEEP_POISON }] },
    [[1.6, 2.2], [2.8, 3.4], [4, 4.6], [5.4, 6.2]],
    "맹독을 장착하면 중독 5중첩 이상인 적에게 지속 피해가 n% 늘어납니다.",
    { step: 0.1 }),
  // 만독지배
  kind("jeondok", "v2c_myriadvenom_body", "전독", "convert",
    {
      frame: "trade",
      passive: [{ op: "drop", key: "maxHpPct" }, { op: "drop", key: "evasionPct" }, { op: "set", key: "poisonDamagePct" }],
    },
    [[26.2, 27], [27.7, 28.5], [29.2, 30], [30.8, 31.8]],
    "만독지배가 최대 체력과 회피를 올리지 않고 중독 피해 증가가 n%가 됩니다.",
    { step: 0.1 }),
  kind("chimdok", "v2c_myriadvenom_body", "침독", "boost",
    { frame: "widen", passive: [{ op: "set", key: "poisonedEnemyDefReductionPct" }] },
    [[18, 18.5], [18.6, 18.7], [20.2, 20.7], [21.3, 21.9]],
    "만독지배의 중독된 적 방어 감소가 n%가 됩니다.",
    { step: 0.1 }),
  // 부식 I
  kind("sansik", "v2c_venomist_corrosion", "산식", "convert",
    { frame: "trade", passive: [{ op: "drop", key: "statPct.luk" }, { op: "set", key: "poisonedEnemyDefReductionPct" }] },
    [[13, 15], [16, 18], [19, 20], [21, 25]],
    "부식이 행운을 올리지 않고 중독된 적의 방어 감소가 n%가 됩니다."),
  kind("buran", "v2c_venomist_corrosion", "부란", "boost",
    { frame: "conditional", modifiers: [{ channel: "defIgnorePct", when: DEEP_POISON }] },
    [[2, 3], [4, 5], [6, 6], [7, 9]],
    "부식을 장착하면 중독 5중첩 이상인 적의 방어를 n% 더 무시합니다."),
  // 변이 적응
  kind("dokgi", "v2c_mutant_adaptation", "독기", "convert",
    {
      frame: "trade",
      passive: [{ op: "drop", key: "statusDamageReductionPct" }],
      modifiers: [{ channel: "damagePct", when: { kind: "selfDot" } }],
    },
    [[8, 11], [14, 18], [21, 24], [26, 32]],
    "변이 적응이 상태 피해를 줄이지 않고, 내게 지속 피해가 걸려 있는 동안 직접 피해가 n% 늘어납니다."),
  kind("hangche", "v2c_mutant_adaptation", "항체", "boost",
    { frame: "widen", passive: [{ op: "set", key: "statusDamageReductionPct" }] },
    [[18, 20], [24, 26], [30, 31], [32, 40]],
    "변이 적응의 상태 피해 감소가 n%가 됩니다."),
  // 야영
  kind("cheonmak", "v2c_camper_camp", "천막", "convert",
    {
      frame: "shield",
      effects: [{ op: "remove", kind: "heal" }, { op: "add", effect: { kind: "shield", pctMaxHp: 0, turns: 3 }, field: "pctMaxHp" }],
    },
    [[13, 16], [19, 21], [24, 27], [28, 34]],
    "야영이 체력을 회복하지 않고 최대 체력 n%의 보호막을 3행동 동안 줍니다."),
  kind("sugyeong", "v2c_camper_camp", "숙영", "boost",
    { frame: "next", modifiers: [{ channel: "damagePct", attack: "skill", when: { kind: "flag", flag: "afterOwnSkill" } }] },
    [[10, 14], [18, 21], [26, 29], [31, 39]],
    "야영을 쓴 뒤 다음 공격 스킬의 피해가 n% 늘어납니다."),
  // 비상식량
  kind("geollyang", "v2c_camper_ration", "건량", "convert",
    { frame: "trade", passive: [{ op: "drop", key: "healPowerPct" }, { op: "set", key: "maxHpPct" }] },
    [[12, 14], [15, 17], [18, 19], [20, 24]],
    "비상식량이 회복량을 올리지 않고 최대 체력 증가가 n%가 됩니다."),
  kind("bichuk", "v2c_camper_ration", "비축", "boost",
    { frame: "conditional", modifiers: [{ channel: "damageTakenReductionPct", when: { kind: "selfHp", op: "lte", pct: 30 } }] },
    [[6, 9], [11, 14], [16, 19], [21, 25]],
    "비상식량을 장착하면 체력이 30% 이하일 때 받는 피해가 n% 줄어듭니다."),
  // 생존 지식
  kind("saengji", "v2c_survivor_knowledge", "생지", "convert",
    { frame: "trade", passive: [{ op: "drop", key: "maxHpPct" }, { op: "add", key: "statusDamageReductionPct" }] },
    [[15, 18], [21, 23], [26, 29], [30, 36]],
    "생존 지식이 최대 체력을 올리지 않고 받는 상태 피해가 n% 줄어듭니다."),
  kind("noryeon", "v2c_survivor_knowledge", "노련", "boost",
    { frame: "flow", modifiers: [{ channel: "damageTakenReductionPct", scale: { by: "actionsElapsed", full: 10 } }] },
    [[4, 5], [6, 8], [9, 10], [12, 14]],
    "생존 지식을 장착하면 전투가 길어질수록 받는 피해가 줄어, 10행동 뒤에는 n% 줄어듭니다."),
  // 응급 처치
  kind("jihyeol", "v2c_survivor_firstaid", "지혈", "convert",
    {
      frame: "split",
      effects: [
        { op: "scale", kind: "heal", field: "pctLostHp", pct: 50 },
        { op: "add", effect: { kind: "shield", pctMaxHp: 0, turns: 3 }, field: "pctMaxHp" },
      ],
    },
    [[9, 11], [13, 15], [17, 19], [20, 24]],
    "응급 처치의 회복이 절반이 되고 최대 체력 n%의 보호막을 3행동 동안 줍니다."),
  kind("bonghap", "v2c_survivor_firstaid", "봉합", "boost",
    { frame: "next", modifiers: [{ channel: "damageTakenReductionPct", when: { kind: "since", mark: "heal", within: 3 } }] },
    [[6, 9], [11, 14], [16, 19], [21, 25]],
    "응급 처치를 장착하면 회복 스킬을 쓴 뒤 3행동 동안 받는 피해가 n% 줄어듭니다."),
  // 현장 처치
  kind("wanchi", "v2c_fieldmedic_treatment", "완치", "convert",
    {
      frame: "split",
      effects: [
        { op: "scale", kind: "heal", field: "pctLostHp", pct: 50 },
        { op: "add", effect: { kind: "selfBuffPct", target: "damageReduction", pct: 0, turns: 3 }, field: "pct" },
      ],
    },
    [[11, 13], [16, 18], [21, 22], [23, 29]],
    "현장 처치의 회복이 절반이 되고 3행동 동안 받는 피해가 n% 줄어듭니다."),
  kind("myeongui", "v2c_fieldmedic_treatment", "명의", "boost", { frame: "shield" },
    [[22, 30], [38, 47], [58, 64], [69, 85]],
    "현장 처치가 회복한 체력의 n%만큼 보호막을 얻습니다."),
] as const;
