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
    [[15, 18], [22, 26], [30, 36], [42, 50]],
    "그림자 도약이 공격을 회피하지 않고, 다음 직접 피해 스킬이 반드시 치명타가 되며 치명타 피해가 n% 늘어납니다."),
  // 흑월지배
  kind("sagwol", "v2c_blackmoon_dominion", "삭월", "convert",
    { frame: "trade", passive: [{ op: "drop", key: "evasionPct" }, { op: "set", key: "critDmgPct" }] },
    [[30, 32], [34, 37], [40, 44], [48, 54]],
    "흑월지배가 회피를 올리지 않고 기본 공격 치명타 피해 증가가 n%가 됩니다."),
  // 은신 계열
  kind("amseup", "v2c_phantom_stealth", "암습", "convert",
    { frame: "split", passive: [{ op: "scale", key: "evasionPct", pct: 50 }, { op: "add", key: "critPct" }] },
    [[2, 2], [3, 4], [5, 6], [8, 9]],
    "은신의 회피 증가가 절반이 되고 치명타 확률이 n%p 오릅니다."),
  // 급소 노출 계열
  kind("jeomhyeol", "v2c_phantom_weakpoint", "점혈", "convert",
    {
      frame: "trade",
      passive: [{ op: "drop", key: "enemyPhysicalDefReductionPct" }, { op: "add", key: "skillCritDmgPct" }],
    },
    [[8, 8], [10, 11], [12, 14], [17, 18]],
    "급소 노출이 적 방어를 낮추지 않고 스킬 치명타 피해를 n% 올립니다."),
  kind("pahyeol", "v2c_phantom_weakpoint", "파혈", "boost",
    { frame: "conditional", modifiers: [{ channel: "damagePct", attack: "physicalSkill", when: { kind: "crit" } }] },
    [[0.1, 0.3], [0.7, 1], [1.5, 1.8], [2.8, 3.3]],
    "급소 노출을 장착하면 치명타인 물리 스킬의 피해가 n% 늘어납니다.",
    { step: 0.1 }),
  // 필살 계열
  kind("sarui", "v2c_shadow_lethality3", "살의", "convert",
    { frame: "trade", passive: [{ op: "drop", key: "critDmgPct" }, { op: "set", key: "skillCritDmgPct" }] },
    [[1, 1], [2, 2], [3, 4], [6, 7]],
    "필살이 기본 공격 대신 스킬의 치명타 피해를 n% 올립니다."),
  kind("gyeolchak", "v2c_shadow_lethality3", "결착", "boost",
    {
      frame: "conditional",
      modifiers: [{ channel: "critDmgPct", attack: "skill", when: { kind: "enemyHp", op: "lte", pct: 50 } }],
    },
    [[1, 2], [4, 6], [10, 12], [18, 21]],
    "필살을 장착하면 체력이 절반 이하인 적에게 스킬 치명타 피해가 n% 늘어납니다."),
  // 행운
  kind("girun", "v2c_assassin_fortune", "길운", "convert",
    { frame: "trade", passive: [{ op: "drop", key: "critPct" }, { op: "set", key: "statPct.luk" }] },
    [[10.1, 10.3], [10.6, 10.9], [11.4, 11.7], [12.6, 13]],
    "행운이 치명타 확률을 올리지 않고 행운 증가가 n%가 됩니다.",
    { step: 0.1 }),
  kind("cheonun", "v2c_assassin_fortune", "천운", "boost",
    { frame: "next", modifiers: [{ channel: "critPct", attack: "skill", when: { kind: "flag", flag: "afterDodge" } }] },
    [[5, 6], [8, 10], [12, 15], [18, 22]],
    "행운을 장착하면 회피할 때마다 다음 공격 스킬의 치명타 확률이 n%p 오릅니다."),
  // 검의 균형
  kind("pyeongeom", "v2c_duelist_balance", "편검", "convert",
    { frame: "split", passive: [{ op: "focusStat", mode: "only" }] },
    [[10, 10.5], [10.9, 11.4], [12.1, 12.5], [13.9, 14.6]],
    "검의 균형이 힘과 행운 가운데 더 많이 기른 쪽만 n% 올립니다.",
    { step: 0.1 }),
  kind("samjae", "v2c_duelist_balance", "삼재", "boost", { frame: "conditional" },
    [[3, 4], [5, 6], [8, 9], [12, 14]],
    "검의 균형을 장착하면 힘·행운·민첩의 차이가 작을수록 스킬 치명타 피해가 최대 n% 늘어납니다."),
  // 검은 축복
  kind("heugyak", "v2c_darkpriest_blessing", "흑약", "convert",
    { frame: "trade", modifiers: [{ channel: "damagePct", when: { kind: "pain" } }] },
    [[4, 5], [6, 8], [10, 12], [15, 18]],
    "검은 축복의 유예 비율이 절반이 되고, 고통이 쌓여 있는 동안 직접 피해가 n% 늘어납니다."),
  kind("gamnae", "v2c_darkpriest_blessing", "감내", "boost", { frame: "widen" },
    [[23, 24], [25, 27], [29, 32], [35, 40]],
    "검은 축복의 고통 저장 상한이 최대 체력의 n%가 됩니다."),
] as const;
