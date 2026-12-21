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
    [[1.5, 2.1], [2.7, 3.3], [3.9, 4.5], [5.2, 6]],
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
    [[18, 20], [22, 24], [26, 27], [28, 32]],
    "갑주 간파가 기본 공격에는 걸리지 않고, 물리 스킬에는 적 방어를 n% 무시합니다."),
  // 방벽 계열
  kind("pyeonsu", "v2c_shieldman_vitality", "편수", "convert",
    {
      frame: "trade",
      passive: [{ op: "move", key: "defPct", to: "physicalDefPct" }, { op: "add", key: "physicalDefPct" }],
    },
    [[5, 7], [9, 11], [13, 15], [16, 20]],
    "방벽이 마법 방어력을 올리지 않고 물리 방어력이 n% 더 늘어납니다."),
  kind("gyeonsu", "v2c_shieldman_vitality", "견수", "boost",
    { frame: "conditional", modifiers: [{ channel: "damageTakenReductionPct", when: HP_HALF_UP }] },
    [[2.6, 3.6], [4.7, 5.7], [6.8, 7.8], [9, 10.4]],
    "방벽을 장착하면 체력이 절반 이상일 때 받는 피해가 n% 줄어듭니다.",
    { step: 0.1 }),
  // 충격 방벽
  kind("wanchung", "v2c_warden_thorns", "완충", "convert",
    { frame: "shield", passive: [{ op: "drop", key: "fortressImpactDamagePctPerStack" }] },
    [[1.2, 1.7], [2.2, 2.6], [3.1, 3.6], [4, 4.8]],
    "충격 방벽의 충격이 공격을 강화하지 않고, 충격 방벽이 충격을 쌓을 때마다 최대 체력 n%의 보호막을 얻습니다.",
    { step: 0.1 }),
  kind("chukgyeok", "v2c_warden_thorns", "축격", "boost", { frame: "extra" },
    [[15, 18], [23, 28], [33, 38], [40, 50]],
    "충격 방벽이 공격을 받을 때 n% 확률로 충격을 하나 더 얻습니다."),
  // 기사도
  kind("pyeonmu", "v2c_paladin_might3", "편무", "convert",
    { frame: "trade", passive: [{ op: "drop", key: "defPct" }, { op: "set", key: "statPct.str" }] },
    [[10.2, 10.6], [11, 11.4], [11.8, 12.2], [12.5, 13.1]],
    "기사도가 방어력을 올리지 않고 힘 증가가 n%가 됩니다.",
    { step: 0.1 }),
  kind("howi", "v2c_paladin_might3", "호위", "boost",
    { frame: "conditional", modifiers: [{ channel: "damageTakenReductionPct", when: { kind: "selfShield" } }] },
    [[4, 5], [6, 8], [9, 10], [12, 14]],
    "기사도를 장착하면 보호막이 있는 동안 받는 피해가 n% 줄어듭니다."),
  // 근력 계열
  kind("swaeryeok", "v2c_warrior_might", "쇄력", "convert",
    {
      frame: "split",
      passive: [{ op: "scale", key: "statPct.str", pct: 50 }, { op: "add", key: "physicalSkillDamagePct" }],
    },
    [[5, 5.6], [5.8, 6.4], [7.8, 8.4], [9.2, 10.2]],
    "근력의 힘 증가가 절반이 되고 물리 스킬 피해가 n% 늘어납니다.",
    { step: 0.1 }),
  kind("bungi", "v2c_warrior_might", "분기", "boost",
    { frame: "conditional", modifiers: [{ channel: "damagePct", attack: "physical", when: HP_HALF_UP }] },
    [[1.5, 2.1], [2.7, 3.3], [3.9, 4.5], [5, 6]],
    "근력을 장착하면 체력이 절반 이상일 때 물리 직접 피해가 n% 늘어납니다.",
    { step: 0.1 }),
  // 패황의 지배
  kind("paedo", "v2c_hegemon_dominion", "패도", "convert",
    {
      frame: "custom",
      modifiers: [{ channel: "damagePct", attack: "skill", when: { kind: "deathDefy", state: "ready" } }],
    },
    [[26, 31], [36, 40], [45, 48], [49, 61]],
    "패황의 지배가 사망 극복 뒤 체력을 지켜 주지 않고, 사망 극복 뒤 다음 공격 스킬의 피해가 n% 늘어납니다."),
  kind("paegi", "v2c_hegemon_dominion", "패기", "boost",
    { frame: "flow", modifiers: [{ channel: "damagePct", when: { kind: "deathDefy", state: "unused" } }] },
    [[1.5, 2.1], [2.7, 3.3], [3.9, 4.5], [5, 6]],
    "패황의 지배를 장착하면 사망 극복이 일어나기 전까지 직접 피해가 n% 늘어납니다.",
    { step: 0.1 }),
  // 단련된 몸
  kind("cheolpi", "v2c_ironman_body", "철피", "convert",
    { frame: "split", passive: [{ op: "scale", key: "maxHpPct", pct: 50 }, { op: "add", key: "defPct" }] },
    [[10, 12], [14, 16], [18, 19], [20, 24]],
    "단련된 몸의 최대 체력 증가가 절반이 되고 방어력이 n% 늘어납니다."),
  kind("cheolgol", "v2c_ironman_body", "철골", "boost",
    { frame: "conditional", modifiers: [{ channel: "damageTakenReductionPct", when: HP_HALF_DOWN }] },
    [[4, 5], [6, 8], [9, 10], [12, 14]],
    "단련된 몸을 장착하면 체력이 절반 이하일 때 받는 피해가 n% 줄어듭니다."),
  // 피의 서약
  kind("hyeolmaeng", "v2c_crimsontemplar_oath", "혈맹", "convert",
    { frame: "trade", passive: [{ op: "drop", key: "defPct" }, { op: "set", key: "damageTakenReductionPct" }] },
    [[9, 10], [11, 11], [12, 12], [13, 15]],
    "피의 서약이 방어력을 올리지 않고 받는 피해 감소가 n%가 됩니다."),
  kind("hyeolbyeok", "v2c_crimsontemplar_oath", "혈벽", "boost", { frame: "extra" },
    [[5, 5], [6, 10], [21, 24], [28, 32]],
    "피의 서약을 장착하면 직접 공격을 받을 때 n% 확률로 최대 체력 2%의 보호막을 얻습니다."),
  // 순교의 맹세
  kind("sunhyeol", "v2c_bloodtemplar_martyr", "순혈", "convert",
    { frame: "trade", passive: [{ op: "drop", key: "maxHpPct" }, { op: "set", key: "damageTakenReductionPct" }] },
    [[6, 7], [8, 8], [9, 9], [10, 12]],
    "순교의 맹세가 최대 체력을 올리지 않고 받는 피해 감소가 n%가 됩니다."),
  kind("heonsin", "v2c_bloodtemplar_martyr", "헌신", "boost",
    { frame: "conditional", modifiers: [{ channel: "damageTakenReductionPct", when: HP_HALF_DOWN }] },
    [[4, 5], [6, 8], [9, 10], [12, 14]],
    "순교의 맹세를 장착하면 체력이 절반 이하일 때 받는 피해가 n% 더 줄어듭니다."),
  // 불멸의 심장
  kind("bakdong", "v2c_immortal_heart", "박동", "convert",
    { frame: "trade", passive: [{ op: "drop", key: "damageTakenReductionPct" }, { op: "set", key: "maxHpPct" }] },
    [[40, 42], [45, 47], [50, 51], [52, 58]],
    "불멸의 심장이 받는 피해를 줄이지 않고 최대 체력 증가가 n%가 됩니다."),
  kind("hangsim", "v2c_immortal_heart", "항심", "boost",
    {
      frame: "flow",
      modifiers: [{ channel: "damageTakenReductionPct", when: { kind: "actions", op: "lte", count: 5 } }],
    },
    [[4, 5], [6, 8], [9, 10], [12, 14]],
    "불멸의 심장을 장착하면 전투 시작 뒤 5행동 동안 받는 피해가 n% 더 줄어듭니다."),
] as const;
