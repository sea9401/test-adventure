// 그림자 추적자 · 암살·결투·암흑 사제. 설계 6절 표의 순서대로 적는다.
//   범위는 측정 전 임시값이다. 부품이 없는 종류는 combat/skillSecretCustom/shadow_stalkers.ts가 처리한다.
import { kind } from "../skillSecretFrames";

export const SHADOW_STALKERS_SKILL_SECRET_KINDS = [
  // 그림자 도약
  kind("seubyeong", "v2c_shadow_shadowstep", "습영", "convert",
    {
      frame: "next",
      effects: [{ op: "remove", kind: "guaranteedEvade" }],
      modifiers: [{ channel: "critDmgPct", attack: "skill", when: { kind: "flag", flag: "afterOwnSkill" } }],
    },
    [[32, 40], [46, 54], [60, 68], [69, 85]],
    "그림자 도약이 공격을 회피하지 않고, 다음 직접 피해 스킬이 반드시 치명타가 되며 치명타 피해가 n% 늘어납니다."),
  // 흑월지배
  kind("sagwol", "v2c_blackmoon_dominion", "삭월", "convert",
    { frame: "trade", passive: [{ op: "drop", key: "evasionPct" }, { op: "set", key: "critDmgPct" }] },
    [[42, 47], [52, 56], [61, 65], [66, 78]],
    "흑월지배가 회피를 올리지 않고 기본 공격 치명타 피해 증가가 n%가 됩니다."),
  // 은신 계열
  kind("amseup", "v2c_phantom_stealth", "암습", "convert",
    { frame: "split", passive: [{ op: "scale", key: "evasionPct", pct: 50 }, { op: "add", key: "critPct" }] },
    [[4, 6], [7, 8], [11, 12], [14, 16]],
    "은신의 회피 증가가 절반이 되고 치명타 확률이 n%p 오릅니다."),
  // 급소 노출 계열
  kind("jeomhyeol", "v2c_phantom_weakpoint", "점혈", "convert",
    {
      frame: "trade",
      passive: [{ op: "drop", key: "enemyPhysicalDefReductionPct" }, { op: "add", key: "skillCritDmgPct" }],
    },
    [[8, 8], [12, 14], [16, 20], [26, 28]],
    "급소 노출이 적 방어를 낮추지 않고 스킬 치명타 피해가 n% 늘어납니다."),
  kind("pahyeol", "v2c_phantom_weakpoint", "파혈", "boost",
    { frame: "conditional", modifiers: [{ channel: "damagePct", attack: "physicalSkill", when: { kind: "crit" } }] },
    [[1.6, 2.3], [2.8, 3.4], [4.3, 4.9], [5.6, 6.6]],
    "급소 노출을 장착하면 치명타인 물리 스킬의 피해가 n% 늘어납니다.",
    { step: 0.1 }),
  // 필살 계열
  kind("sarui", "v2c_shadow_lethality3", "살의", "convert",
    { frame: "trade", passive: [{ op: "drop", key: "critDmgPct" }, { op: "set", key: "skillCritDmgPct" }] },
    [[3, 4], [5, 6], [9, 10], [12, 14]],
    "필살이 기본 공격 치명타 피해를 올리지 않고 스킬 치명타 피해 증가가 n%가 됩니다."),
  kind("gyeolchak", "v2c_shadow_lethality3", "결착", "boost",
    {
      frame: "conditional",
      modifiers: [{ channel: "critDmgPct", attack: "skill", when: { kind: "enemyHp", op: "lte", pct: 50 } }],
    },
    [[7, 12], [13, 16], [25, 25], [36, 42]],
    "필살을 장착하면 체력이 절반 이하인 적에게 스킬 치명타 피해가 n% 늘어납니다."),
  // 행운
  kind("girun", "v2c_assassin_fortune", "길운", "convert",
    { frame: "trade", passive: [{ op: "drop", key: "critPct" }, { op: "set", key: "statPct.luk" }] },
    [[11.6, 12], [12.1, 12.7], [13.9, 14.4], [15.1, 15.9]],
    "행운이 치명타 확률을 올리지 않고 행운 증가가 n%가 됩니다.",
    { step: 0.1 }),
  kind("cheonun", "v2c_assassin_fortune", "천운", "boost",
    { frame: "next", modifiers: [{ channel: "critPct", attack: "skill", when: { kind: "flag", flag: "afterDodge" } }] },
    [[10, 14], [18, 21], [26, 29], [31, 39]],
    "행운을 장착하면 회피할 때마다 다음 공격 스킬의 치명타 확률이 n%p 오릅니다. 치명타 확률 상한 75%는 그대로입니다."),
  // 검의 균형
  kind("pyeongeom", "v2c_duelist_balance", "편검", "convert",
    { frame: "split", passive: [{ op: "focusStat", mode: "only" }] },
    [[12.3, 13.2], [14.1, 15.1], [16, 16.9], [17.8, 19.2]],
    "검의 균형의 힘·행운·민첩 증가가 힘과 행운 가운데 더 많이 기른 쪽에만 걸리고 n%가 됩니다.",
    { step: 0.1 }),
  kind("samjae", "v2c_duelist_balance", "삼재", "boost", { frame: "conditional" },
    [[6, 9], [11, 14], [16, 19], [21, 25]],
    "검의 균형을 장착하면 힘·행운·민첩의 차이가 작을수록 스킬 치명타 피해가 최대 n% 늘어납니다."),
  // 검은 축복
  kind("heugyak", "v2c_darkpriest_blessing", "흑약", "convert",
    { frame: "trade", modifiers: [{ channel: "damagePct", when: { kind: "pain" } }] },
    [[8, 11], [14, 18], [21, 24], [26, 32]],
    "검은 축복의 유예 비율이 절반이 되고, 고통이 쌓여 있는 동안 직접 피해가 n% 늘어납니다."),
  kind("gamnae", "v2c_darkpriest_blessing", "감내", "boost", { frame: "widen" },
    [[32, 35], [38, 42], [45, 46], [47, 57]],
    "검은 축복의 고통 저장 상한이 최대 체력의 n%가 됩니다."),
] as const;
