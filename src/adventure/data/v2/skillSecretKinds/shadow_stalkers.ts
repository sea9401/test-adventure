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
    [[15, 21], [29, 37], [45, 57], [69, 85]],
    "그림자 도약이 공격을 회피하지 않고, 다음 직접 피해 스킬이 반드시 치명타가 되며 치명타 피해가 n% 늘어납니다."),
  // 흑월지배
  kind("sagwol", "v2c_blackmoon_dominion", "삭월", "convert",
    { frame: "trade", passive: [{ op: "drop", key: "evasionPct" }, { op: "set", key: "critDmgPct" }] },
    [[30, 34], [38, 44], [50, 58], [66, 78]],
    "흑월지배가 회피를 올리지 않고 기본 공격 치명타 피해 증가가 n%가 됩니다."),
  // 은신 계열
  kind("amseup", "v2c_phantom_stealth", "암습", "convert",
    { frame: "split", passive: [{ op: "scale", key: "evasionPct", pct: 50 }, { op: "add", key: "critPct" }] },
    [[2, 2], [4, 6], [8, 10], [14, 16]],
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
    [[0.2, 0.6], [1.4, 2], [3, 3.6], [5.6, 6.6]],
    "급소 노출을 장착하면 치명타인 물리 스킬의 피해가 n% 늘어납니다.",
    { step: 0.1 }),
  // 필살 계열
  kind("sarui", "v2c_shadow_lethality3", "살의", "convert",
    { frame: "trade", passive: [{ op: "drop", key: "critDmgPct" }, { op: "set", key: "skillCritDmgPct" }] },
    [[2, 2], [4, 4], [6, 8], [12, 14]],
    "필살이 기본 공격 치명타 피해를 올리지 않고 스킬 치명타 피해 증가가 n%가 됩니다."),
  kind("gyeolchak", "v2c_shadow_lethality3", "결착", "boost",
    {
      frame: "conditional",
      modifiers: [{ channel: "critDmgPct", attack: "skill", when: { kind: "enemyHp", op: "lte", pct: 50 } }],
    },
    [[2, 4], [8, 12], [20, 24], [36, 42]],
    "필살을 장착하면 체력이 절반 이하인 적에게 스킬 치명타 피해가 n% 늘어납니다."),
  // 행운
  kind("girun", "v2c_assassin_fortune", "길운", "convert",
    { frame: "trade", passive: [{ op: "drop", key: "critPct" }, { op: "set", key: "statPct.luk" }] },
    [[10.1, 10.5], [11.1, 11.7], [12.7, 13.3], [15.1, 15.9]],
    "행운이 치명타 확률을 올리지 않고 행운 증가가 n%가 됩니다.",
    { step: 0.1 }),
  kind("cheonun", "v2c_assassin_fortune", "천운", "boost",
    { frame: "next", modifiers: [{ channel: "critPct", attack: "skill", when: { kind: "flag", flag: "afterDodge" } }] },
    [[5, 7], [11, 15], [19, 25], [31, 39]],
    "행운을 장착하면 회피할 때마다 다음 공격 스킬의 치명타 확률이 n%p 오릅니다. 치명타 확률 상한 75%는 그대로입니다."),
  // 검의 균형
  kind("pyeongeom", "v2c_duelist_balance", "편검", "convert",
    { frame: "split", passive: [{ op: "focusStat", mode: "only" }] },
    [[10, 11], [11.8, 12.8], [14.2, 15], [17.8, 19.2]],
    "검의 균형의 힘·행운·민첩 증가가 힘과 행운 가운데 더 많이 기른 쪽에만 걸리고 n%가 됩니다.",
    { step: 0.1 }),
  kind("samjae", "v2c_duelist_balance", "삼재", "boost", { frame: "conditional" },
    [[3, 5], [7, 9], [13, 15], [21, 25]],
    "검의 균형을 장착하면 힘·행운·민첩의 차이가 작을수록 스킬 치명타 피해가 최대 n% 늘어납니다."),
  // 검은 축복
  kind("heugyak", "v2c_darkpriest_blessing", "흑약", "convert",
    { frame: "trade", modifiers: [{ channel: "damagePct", when: { kind: "pain" } }] },
    [[4, 6], [8, 12], [16, 20], [26, 32]],
    "검은 축복의 유예 비율이 절반이 되고, 고통이 쌓여 있는 동안 직접 피해가 n% 늘어납니다."),
  kind("gamnae", "v2c_darkpriest_blessing", "감내", "boost", { frame: "widen" },
    [[23, 25], [27, 31], [35, 41], [47, 57]],
    "검은 축복의 고통 저장 상한이 최대 체력의 n%가 됩니다."),
] as const;
