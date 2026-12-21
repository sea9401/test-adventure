// 피에 물든 망자 · 야수·혈마. 설계 6절 표의 순서대로 적는다.
//   범위는 측정 전 임시값이다. 출혈 사냥 효과를 바꾸는 종류와 부품이 없는 종류는
//   combat/skillSecretCustom/bloodstained_dead.ts가 처리한다.
import { kind } from "../skillSecretFrames";

const bleeding = (min: number) => ({ kind: "enemyStatus", tag: "bleed", min }) as const;
const FULL_HP = { kind: "selfHp", op: "gte", pct: 100 } as const;

export const BLOODSTAINED_DEAD_SKILL_SECRET_KINDS = [
  // 상처 덧내기
  kind("pasang", "v2c_beastwarrior_reopen", "파상", "convert",
    { frame: "trade", modifiers: [{ channel: "damagePct", ownSkillOnly: true, when: bleeding(1) }] },
    [[10, 14], [18, 24], [30, 38], [46, 58]],
    "상처 덧내기가 출혈을 덧내지 않고, 출혈 중인 적에게 주는 피해가 n% 늘어납니다."),
  // 원시 포식
  kind("poman", "v2c_primalpredator_primalfeast", "포만", "boost", { frame: "shield" },
    [[15, 21], [29, 37], [45, 57], [69, 85]],
    "원시 포식의 넘친 회복량의 n%만큼 보호막을 얻습니다."),
  // 피 냄새
  kind("hyeolchwi", "v2c_beastkin_bloodscent", "혈취", "convert",
    { frame: "stacks", passive: [{ op: "set", key: "bleedPhysicalSkillDamagePctPerStack" }] },
    [[3.9, 4.1], [4.3, 4.3], [4.5, 4.7], [5.1, 5.3]],
    "피 냄새가 출혈을 5중첩까지만 세고 중첩당 피해 증가가 n%가 됩니다.",
    { step: 0.1 }),
  // 연속 할퀴기
  kind("yeoljo", "v2c_beastkin_clawflurry", "열조", "convert", { frame: "stacks" },
    [[2, 6], [10, 16], [22, 28], [42, 50]],
    "연속 할퀴기가 두 번만 할퀴고 n% 확률로 출혈을 1중첩 더 겁니다."),
  kind("nanjo", "v2c_beastkin_clawflurry", "난조", "boost", { frame: "extra" },
    [[2, 2], [4, 6], [8, 10], [14, 16]],
    "연속 할퀴기가 맞으면 n% 확률로 네 번째 할퀴기를 합니다."),
  // 혈흔 감식
  kind("hyeolgam", "v2c_bloodtracker_reading", "혈감", "convert",
    { frame: "trade", passive: [{ op: "drop", key: "statPct.str" }] },
    [[10.4, 10.8], [11, 11.4], [11.8, 12.2], [13.2, 13.6]],
    "혈흔 감식이 힘을 올리지 않고, 출혈 10중첩인 적에게 방어 관통이 n%가 됩니다.",
    { step: 0.1 }),
  kind("chuhyeol", "v2c_bloodtracker_reading", "추혈", "boost", { frame: "widen" },
    [[8.2, 8.4], [8.8, 9], [9.4, 9.8], [10.6, 11]],
    "혈흔 감식이 출혈 8중첩부터 걸리고 방어 관통이 n%가 됩니다.",
    { step: 0.1 }),
  // 예민한 후각
  kind("yehu", "v2c_beastwarrior_keenscent", "예후", "convert",
    { frame: "trade", modifiers: [{ channel: "critPct", attack: "physicalSkill", when: bleeding(5) }] },
    [[2, 4], [6, 8], [10, 12], [16, 20]],
    "예민한 후각이 적중도를 올리지 않고, 출혈 5중첩 이상인 적에게 물리 스킬 치명타 확률이 n%p 오릅니다. 치명타 확률 상한 75%는 그대로입니다."),
  kind("tamji", "v2c_beastwarrior_keenscent", "탐지", "boost",
    { frame: "widen", modifiers: [{ channel: "accuracyPct" }] },
    [[5, 5], [7, 9], [11, 13], [15, 19]],
    "예민한 후각을 장착하면 출혈과 상관없이 적중도가 n% 늘어납니다."),
  // 거수의 혈육
  kind("georyeok", "v2c_behemoth_flesh", "거력", "convert",
    { frame: "trade", passive: [{ op: "drop", key: "statPct.dex" }, { op: "set", key: "physicalSkillDamagePct" }] },
    [[19, 19.6], [20.4, 21], [22, 22.8], [24.8, 25.8]],
    "거수의 혈육이 민첩을 올리지 않고 물리 스킬 피해 증가가 n%가 됩니다.",
    { step: 0.1 }),
  kind("geohyeol", "v2c_behemoth_flesh", "거혈", "boost", { frame: "widen" },
    [[8, 8.8], [9.4, 10.2], [11.2, 12], [14.2, 15.2]],
    "거수의 혈육의 출혈 10중첩 피해 증가가 n%가 됩니다.",
    { step: 0.1 }),
  // 야수의 정점
  kind("maengsu", "v2c_primalpredator_apex", "맹수", "convert", { frame: "trade" },
    [[12.5, 13.9], [15.3, 16.7], [18.7, 20.1], [24.3, 26.3]],
    "야수의 정점이 출혈 지속 시간을 늘리지 않고 출혈 10중첩 피해 증가가 n%가 됩니다.",
    { step: 0.1 }),
  kind("janghyeol", "v2c_primalpredator_apex", "장혈", "boost", { frame: "widen" },
    [[31, 31], [33, 37], [39, 41], [49, 51]],
    "야수의 정점이 출혈 지속 시간을 늘릴 확률이 n%가 됩니다."),
  // 피의 양식
  kind("hyeolmak", "v2c_predator_bloodnourishment", "혈막", "convert",
    { frame: "trade", modifiers: [{ channel: "damageTakenReductionPct", when: bleeding(10) }] },
    [[3, 5], [7, 9], [11, 13], [17, 21]],
    "피의 양식이 체력을 회복하지 않고, 적이 출혈 10중첩인 동안 받는 피해가 n% 줄어듭니다."),
  kind("hyeolsik", "v2c_predator_bloodnourishment", "혈식", "boost",
    { frame: "conditional", modifiers: [{ channel: "damagePct", attack: "physicalSkill", when: FULL_HP }] },
    [[0.2, 0.6], [1.2, 1.8], [2.8, 3.2], [5, 6]],
    "피의 양식을 장착하면 체력이 가득일 때 물리 스킬 피해가 n% 늘어납니다.",
    { step: 0.1 }),
  // 불사의 순교
  kind("galhyeol", "v2c_bloodlord_martyrdom", "갈혈", "convert",
    { frame: "trade", passive: [{ op: "drop", key: "lifestealPct" }, { op: "set", key: "damageTakenReductionPct" }] },
    [[10, 10], [12, 14], [16, 18], [22, 26]],
    "불사의 순교가 흡혈을 주지 않고 받는 피해 감소가 n%가 됩니다."),
  kind("daesok", "v2c_bloodlord_martyrdom", "대속", "boost",
    { frame: "conditional", modifiers: [{ channel: "damageTakenReductionPct", when: { kind: "selfHp", op: "lte", pct: 50 } }] },
    [[2, 2], [4, 6], [10, 12], [20, 22]],
    "불사의 순교를 장착하면 체력이 절반 이하일 때 받는 피해가 n% 더 줄어듭니다."),
  // 불사마혈
  kind("tamhyeol", "v2c_blooddemon_immortalblood", "탐혈", "convert",
    { frame: "trade", passive: [{ op: "drop", key: "lifestealPct" }], modifiers: [{ channel: "damagePct" }] },
    [[0.2, 0.6], [1.2, 1.8], [2.8, 3.4], [5.2, 6]],
    "불사마혈이 흡혈을 주지 않고 직접 피해가 n% 늘어납니다.",
    { step: 0.1 }),
  kind("eunghyeol", "v2c_blooddemon_immortalblood", "응혈", "boost",
    { frame: "conditional", modifiers: [{ channel: "damageTakenReductionPct", when: FULL_HP }] },
    [[3, 5], [7, 9], [11, 13], [17, 21]],
    "불사마혈을 장착하면 체력이 가득일 때 받는 피해가 n% 줄어듭니다."),
  // 천마불사
  kind("mawi", "v2c_bloodheaven_immortal", "마위", "convert",
    { frame: "trade", passive: [{ op: "drop", key: "statPct.vit" }, { op: "set", key: "statPct.str" }] },
    [[25.3, 26.7], [28.3, 29.7], [32.1, 33.7], [38.3, 40.5]],
    "천마불사가 활력을 올리지 않고 힘 증가가 n%가 됩니다.",
    { step: 0.1 }),
  kind("masin", "v2c_bloodheaven_immortal", "마신", "boost",
    { frame: "conditional", modifiers: [{ channel: "damagePct", when: FULL_HP }] },
    [[0.2, 0.6], [1.2, 1.8], [2.8, 3.2], [5, 6]],
    "천마불사를 장착하면 체력이 가득일 때 직접 피해가 n% 늘어납니다.",
    { step: 0.1 }),
] as const;
