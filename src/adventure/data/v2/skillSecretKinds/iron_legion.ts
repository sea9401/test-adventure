// 철갑 군단 · 방패·기사·검. 설계 6절 표의 순서대로 적는다.
//   범위는 측정 전 임시값이다(docs/superpowers/plans/2026-12-12-skill-secrets-complete.md Task 25).
import { kind } from "../skillSecretFrames";

export const IRON_LEGION_SKILL_SECRET_KINDS = [
  kind("gyeonsu", "v2c_shieldman_vitality", "견수", "boost",
    {
      frame: "conditional",
      modifiers: [{ channel: "damageTakenReductionPct", when: { kind: "selfHp", op: "gte", pct: 50 } }],
    },
    [[1, 1], [2, 2], [3, 4], [6, 7]],
    "방벽을 장착하면 체력이 절반 이상일 때 받는 피해가 n% 줄어듭니다."),
  kind("bungi", "v2c_warrior_might", "분기", "boost",
    {
      frame: "conditional",
      modifiers: [{ channel: "damagePct", attack: "physical", when: { kind: "selfHp", op: "gte", pct: 50 } }],
    },
    [[1, 2], [3, 4], [5, 6], [8, 10]],
    "근력을 장착하면 체력이 절반 이상일 때 물리 직접 피해가 n% 늘어납니다."),
] as const;
