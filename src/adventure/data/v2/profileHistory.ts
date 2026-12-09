// 프로필 "모험 이력" — 기존 기록에서 모으는 이력과, 따로 적는 사건 종류.
// 설계: docs/superpowers/specs/2026-12-10-profile-adventure-history-design.md

/** character_milestones.kind — 다른 기록 어디에도 시각이 남지 않아 그 순간 적는 사건. */
export type CharacterMilestoneKind =
  | "character_created"
  | "tier7_job"
  | "mastery_tower_100";
