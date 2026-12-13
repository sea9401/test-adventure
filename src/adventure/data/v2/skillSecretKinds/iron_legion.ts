// 철갑 군단 · 방패·기사·검. 설계 6절 표의 순서대로 적는다.
//   범위는 측정 전 임시값이다(docs/superpowers/plans/2026-12-12-skill-secrets-complete.md Task 25).
//   틀에 부품이 없는 종류는 전투 코드의 전용 함수가 처리한다(combat/skillSecretCustom/iron_legion.ts).
import { CUSTOM, kind } from "../skillSecretFrames";

const HP_HALF_UP = { kind: "selfHp", op: "gte", pct: 50 } as const;
const HP_HALF_DOWN = { kind: "selfHp", op: "lte", pct: 50 } as const;

export const IRON_LEGION_SKILL_SECRET_KINDS = [
  // 극한일격
  kind("manjeon", "v2c_ruinblade_limitstrike", "만전", "convert",
    {
      frame: "custom",
      modifiers: [{ channel: "damagePct", ownSkillOnly: true, scale: { by: "selfHpPct", full: 100 } }],
    },
    [[0.1, 0.3], [0.6, 0.9], [1.4, 1.7], [2.6, 3]],
    "극한일격이 잃은 체력 대신 남은 체력에 비례해 최종 피해가 최대 n% 늘어납니다.",
    { step: 0.1 }),
  // 철벽 태세
  kind("bangeuk", "v2c_ironknight_guard", "반극", "convert", CUSTOM,
    [[230, 240], [250, 260], [270, 285], [300, 330]],
    "철벽 태세가 받는 피해를 줄이지 않고, 되돌려주는 피해가 방어력의 n%가 됩니다."),
  // 갑주 간파 계열
  kind("cheongap", "v2c_veteran_armorinsight", "천갑", "convert",
    {
      frame: "trade",
      passive: [{ op: "drop", key: "enemyPhysicalDefReductionPct" }],
      modifiers: [{ channel: "defIgnorePct", attack: "physicalSkill" }],
    },
    [[14, 15], [16, 17], [18, 19], [21, 23]],
    "갑주 간파가 기본 공격에는 걸리지 않고, 물리 스킬에는 적 방어를 n% 무시합니다."),
  // 방벽 계열
  kind("pyeonsu", "v2c_shieldman_vitality", "편수", "convert",
    {
      frame: "trade",
      passive: [{ op: "move", key: "defPct", to: "physicalDefPct" }, { op: "add", key: "physicalDefPct" }],
    },
    [[2, 3], [4, 5], [6, 7], [9, 11]],
    "방벽이 마법 방어력을 올리지 않고 물리 방어력을 n% 더 올립니다."),
  kind("gyeonsu", "v2c_shieldman_vitality", "견수", "boost",
    { frame: "conditional", modifiers: [{ channel: "damageTakenReductionPct", when: HP_HALF_UP }] },
    [[0.1, 0.5], [1.1, 1.6], [2.4, 2.9], [4.5, 5.2]],
    "방벽을 장착하면 체력이 절반 이상일 때 받는 피해가 n% 줄어듭니다.",
    { step: 0.1 }),
  // 충격 방벽
  kind("wanchung", "v2c_warden_thorns", "완충", "convert",
    { frame: "shield", passive: [{ op: "drop", key: "fortressImpactDamagePctPerStack" }] },
    [[0.1, 0.2], [0.5, 0.7], [1.1, 1.3], [2, 2.4]],
    "충격 방벽의 충격이 공격을 강화하지 않고, 충격 방벽이 충격을 쌓을 때마다 최대 체력 n%의 보호막을 얻습니다.",
    { step: 0.1 }),
  kind("chukgyeok", "v2c_warden_thorns", "축격", "boost", { frame: "extra" },
    [[10, 12], [14, 16], [18, 21], [25, 30]],
    "충격 방벽이 공격을 받을 때 n% 확률로 충격을 하나 더 얻습니다."),
  // 기사도
  kind("pyeonmu", "v2c_paladin_might3", "편무", "convert",
    { frame: "trade", passive: [{ op: "drop", key: "defPct" }, { op: "set", key: "statPct.str" }] },
    [[9.3, 9.5], [9.7, 9.9], [10.2, 10.3], [10.9, 11.2]],
    "기사도가 방어력을 올리지 않고 힘 증가가 n%가 됩니다.",
    { step: 0.1 }),
  kind("howi", "v2c_paladin_might3", "호위", "boost",
    { frame: "conditional", modifiers: [{ channel: "damageTakenReductionPct", when: { kind: "selfShield" } }] },
    [[1, 1], [2, 2], [3, 4], [6, 7]],
    "기사도를 장착하면 보호막이 있는 동안 받는 피해가 n% 줄어듭니다."),
  // 근력 계열
  kind("swaeryeok", "v2c_warrior_might", "쇄력", "convert",
    {
      frame: "split",
      passive: [{ op: "scale", key: "statPct.str", pct: 50 }, { op: "add", key: "physicalSkillDamagePct" }],
    },
    [[3.2, 3.5], [3.8, 4.2], [4.8, 5.1], [6.2, 6.7]],
    "근력의 힘 증가가 절반이 되고 물리 스킬 피해가 n% 늘어납니다.",
    { step: 0.1 }),
  kind("bungi", "v2c_warrior_might", "분기", "boost",
    { frame: "conditional", modifiers: [{ channel: "damagePct", attack: "physical", when: HP_HALF_UP }] },
    [[0.1, 0.3], [0.6, 0.9], [1.4, 1.6], [2.5, 3]],
    "근력을 장착하면 체력이 절반 이상일 때 물리 직접 피해가 n% 늘어납니다.",
    { step: 0.1 }),
  // 패황의 지배
  kind("paedo", "v2c_hegemon_dominion", "패도", "convert",
    {
      frame: "custom",
      modifiers: [{ channel: "damagePct", attack: "skill", when: { kind: "deathDefy", state: "ready" } }],
    },
    [[15, 17], [19, 22], [24, 28], [32, 38]],
    "패황의 지배가 사망 극복 뒤 체력을 지켜 주지 않고, 사망 극복 뒤 다음 공격 스킬의 피해가 n% 늘어납니다."),
  kind("paegi", "v2c_hegemon_dominion", "패기", "boost",
    { frame: "flow", modifiers: [{ channel: "damagePct", when: { kind: "deathDefy", state: "unused" } }] },
    [[0.1, 0.3], [0.6, 0.9], [1.4, 1.6], [2.5, 3]],
    "패황의 지배를 장착하면 사망 극복이 일어나기 전까지 직접 피해가 n% 늘어납니다.",
    { step: 0.1 }),
  // 단련된 몸
  kind("cheolpi", "v2c_ironman_body", "철피", "convert",
    { frame: "split", passive: [{ op: "scale", key: "maxHpPct", pct: 50 }, { op: "add", key: "defPct" }] },
    [[6, 7], [8, 9], [10, 11], [13, 15]],
    "단련된 몸의 최대 체력 증가가 절반이 되고 방어력이 n% 오릅니다."),
  kind("cheolgol", "v2c_ironman_body", "철골", "boost",
    { frame: "conditional", modifiers: [{ channel: "damageTakenReductionPct", when: HP_HALF_DOWN }] },
    [[2, 2], [3, 3], [4, 5], [7, 8]],
    "단련된 몸을 장착하면 체력이 절반 이하일 때 받는 피해가 n% 줄어듭니다."),
  // 피의 서약
  kind("hyeolmaeng", "v2c_crimsontemplar_oath", "혈맹", "convert",
    { frame: "trade", passive: [{ op: "drop", key: "defPct" }, { op: "set", key: "damageTakenReductionPct" }] },
    [[7, 7], [8, 8], [9, 9], [10, 11]],
    "피의 서약이 방어력을 올리지 않고 받는 피해 감소가 n%가 됩니다."),
  kind("hyeolbyeok", "v2c_crimsontemplar_oath", "혈벽", "boost", { frame: "extra" },
    [[1, 2], [3, 5], [7, 9], [14, 16]],
    "피의 서약을 장착하면 직접 공격을 받을 때 n% 확률로 최대 체력 2%의 보호막을 얻습니다."),
  // 순교의 맹세
  kind("sunhyeol", "v2c_bloodtemplar_martyr", "순혈", "convert",
    { frame: "trade", passive: [{ op: "drop", key: "maxHpPct" }, { op: "set", key: "damageTakenReductionPct" }] },
    [[4, 4], [5, 5], [6, 6], [7, 8]],
    "순교의 맹세가 최대 체력을 올리지 않고 받는 피해 감소가 n%가 됩니다."),
  kind("heonsin", "v2c_bloodtemplar_martyr", "헌신", "boost",
    { frame: "conditional", modifiers: [{ channel: "damageTakenReductionPct", when: HP_HALF_DOWN }] },
    [[1, 1], [2, 2], [3, 4], [6, 7]],
    "순교의 맹세를 장착하면 체력이 절반 이하일 때 받는 피해가 n% 더 줄어듭니다."),
  // 불멸의 심장
  kind("bakdong", "v2c_immortal_heart", "박동", "convert",
    { frame: "trade", passive: [{ op: "drop", key: "damageTakenReductionPct" }, { op: "set", key: "maxHpPct" }] },
    [[34, 35], [36, 37], [38, 40], [43, 46]],
    "불멸의 심장이 받는 피해를 줄이지 않고 최대 체력 증가가 n%가 됩니다."),
  kind("hangsim", "v2c_immortal_heart", "항심", "boost",
    {
      frame: "flow",
      modifiers: [{ channel: "damageTakenReductionPct", when: { kind: "actions", op: "lte", count: 5 } }],
    },
    [[2, 2], [3, 3], [4, 5], [7, 8]],
    "불멸의 심장을 장착하면 전투 시작 뒤 5행동 동안 받는 피해가 n% 더 줄어듭니다."),
] as const;
