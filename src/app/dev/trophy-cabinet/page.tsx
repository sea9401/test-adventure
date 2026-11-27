"use client";

import { V2TrophyCabinetView } from "@/adventure/v2/V2TrophyCabinetView";

const TROPHIES = [
  { id: "combat_1", title: "첫 승리", desc: "처음으로 몬스터를 쓰러뜨리세요.", points: 5, badgeTier: "bronze" as const, unlocked: true, symbol: "battles" },
  { id: "combat_100", title: "백전", desc: "누적 전투 100회를 달성하세요.", points: 10, badgeTier: "bronze" as const, unlocked: true, symbol: "battles" },
  { id: "boss_10", title: "거인 사냥꾼", desc: "협동 보스를 10회 처치하세요.", points: 30, badgeTier: "gold" as const, unlocked: true, symbol: "boss" },
  { id: "codex_50", title: "기록 수집가", desc: "모험의 서 항목 50개를 발견하세요.", points: 20, badgeTier: "silver" as const, unlocked: true, symbol: "equipment-codex" },
  { id: "arena_20", title: "투기장의 별", desc: "아레나에서 20승을 달성하세요.", points: 40, badgeTier: "gold" as const, unlocked: false, symbol: "arena" },
  { id: "frontier_100", title: "미지의 개척자", desc: "가장 깊은 사냥터의 끝에 도달하세요.", points: 70, badgeTier: "legendary" as const, unlocked: false, symbol: "frontier" },
  { id: "farm_100", title: "풍년", desc: "농작물을 100회 수확하세요.", points: 15, badgeTier: "silver" as const, unlocked: false, symbol: "harvest" },
  { id: "enhance_15", title: "불꽃의 장인", desc: "장비 강화 +15에 성공하세요.", points: 60, badgeTier: "legendary" as const, unlocked: false, symbol: "enhance" },
  { id: "fish_1000", title: "천 번의 손맛", desc: "물고기 낚기 1,000회를 달성하세요.", points: 40, badgeTier: "gold" as const, unlocked: true, symbol: "fishing" },
  { id: "cook_lv50", title: "전설의 요리사", desc: "요리 레벨 50을 달성하세요.", points: 60, badgeTier: "legendary" as const, unlocked: true, symbol: "cooking-level" },
  { id: "mine_250", title: "광부", desc: "채광 성공 250회를 달성하세요.", points: 20, badgeTier: "silver" as const, unlocked: true, symbol: "mining" },
  { id: "unique_1", title: "첫 유니크", desc: "유니크 장비를 누적 1개 획득하세요.", points: 10, badgeTier: "bronze" as const, unlocked: true, symbol: "unique" },
  { id: "tower_50", title: "숙련의 정점", desc: "숙련의 탑 최고 층 50층을 달성하세요.", points: 80, badgeTier: "legendary" as const, unlocked: false, symbol: "tower" },
  { id: "rejob_10", title: "숙련된 전직자", desc: "전투직 재전직 10회를 달성하세요.", points: 40, badgeTier: "gold" as const, unlocked: false, symbol: "rebirth" },
  {
    id: "mastery:fish",
    kind: "mastery" as const,
    category: "fish" as const,
    title: "만경의 어탁",
    desc: "다음 다이아 승급까지 12 / 17",
    points: 0 as const,
    badgeTier: "platinum" as const,
    unlocked: true,
    currentTier: "platinum" as const,
    nextTier: "diamond" as const,
    progress: { current: 12, required: 17 },
    tierAchievedAt: {
      bronze: "2026-02-01T00:00:00.000Z",
      silver: "2026-03-01T00:00:00.000Z",
      gold: "2026-05-01T00:00:00.000Z",
      platinum: "2026-07-01T00:00:00.000Z",
    },
  },
  {
    id: "mastery:overall",
    kind: "mastery" as const,
    category: "overall" as const,
    title: "모험왕의 대서",
    desc: "다음 다이아 승급까지 4 / 6",
    points: 0 as const,
    badgeTier: "diamond" as const,
    unlocked: false,
    currentTier: null,
    nextTier: "diamond" as const,
    progress: { current: 4, required: 6 },
    tierAchievedAt: {},
  },
];

export default function TrophyCabinetDevPage() {
  return (
    <V2TrophyCabinetView
      previewData={{
        ok: true,
        standOwned: true,
        visible: true,
        slots: [
          { kind: "achievement", achievementId: "combat_100" },
          { kind: "achievement", achievementId: "boss_10" },
          { kind: "masteryTrophy", trophyId: "mastery:fish" },
        ],
        trophyOptions: TROPHIES,
      }}
    />
  );
}
