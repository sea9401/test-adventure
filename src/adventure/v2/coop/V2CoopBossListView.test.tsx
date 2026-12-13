import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ sessions: [] as Record<string, unknown>[] }));

vi.mock("@/adventure/v2/coop/useCoopBossState", async (importOriginal) => {
  const actual = await importOriginal<
    typeof import("@/adventure/v2/coop/useCoopBossState")
  >();
  return {
    ...actual,
    useCoopListState: () => ({
      scrolls: 99,
      sessions: state.sessions,
      claimables: [],
      busy: false,
      loaded: true,
      notice: null,
      lastReward: null,
      refresh: vi.fn(async () => undefined),
      summon: vi.fn(async () => null),
      claim: vi.fn(async () => undefined),
    }),
  };
});

import { V2CoopBossListView } from "./V2CoopBossListView";
import { COOP_BOSSES } from "@/adventure/data/v2/coopBosses";
import { UNEXPLORED_BOSSES } from "@/adventure/data/v2/unexploredBosses";

describe("협동 보스 목록 골격", () => {
  beforeEach(() => {
    state.sessions = [];
  });

  it("보스 목록과 소환을 먼저 보여 주고 토벌 설정은 맨 아래 접기에 둔다", () => {
    const html = renderToStaticMarkup(
      <V2CoopBossListView onOpenSession={() => {}} onBack={() => {}} />,
    );

    const sessionsAt = html.indexOf("진행 중인 협동 보스");
    const summonAt = html.indexOf("새 보스 소환");
    const settingsAt = html.indexOf("토벌 설정");
    expect(sessionsAt).toBeGreaterThan(-1);
    expect(summonAt).toBeGreaterThan(sessionsAt);
    expect(settingsAt).toBeGreaterThan(summonAt);
    expect(html).toMatch(/<details[^>]*>\s*<summary[^>]*>[^<]*토벌 설정/);
    expect(html.indexOf("소환 시 자동 무료 지원")).toBeGreaterThan(settingsAt);
  });

  it("소개 문장은 도움말로 옮기고 난이도 선택은 공용 선택 묶음으로 보여 준다", () => {
    const html = renderToStaticMarkup(
      <V2CoopBossListView onOpenSession={() => {}} onBack={() => {}} />,
    );

    expect(html).toContain('aria-label="도움말"');
    expect(html).not.toContain("사냥에서 모은 소환서로 보스를 소환하면");
    expect(html.match(/role="group" aria-label="[^"]+ 난이도"/g)).toHaveLength(3);
    expect(html).not.toMatch(/text-\[1[01]px\]/);
  });
});

describe("협동 보스 소환 난이도 선택", () => {
  beforeEach(() => {
    state.sessions = [];
  });

  it("산군·스콜피온·호수 괴물을 각각 한 카드의 NORMAL/HARD 선택지로 표시한다", () => {
    const html = renderToStaticMarkup(
      <V2CoopBossListView onOpenSession={() => {}} onBack={() => {}} />,
    );

    expect(html.match(/>NORMAL<\/button>/g)).toHaveLength(3);
    expect(html.match(/>HARD<\/button>/g)).toHaveLength(3);
    expect(html).not.toContain("재앙의 스콜피온 킹</span>");
    expect(html).not.toContain("혹한의 호수 괴물</span>");
  });

  it("개인 보스 카드에 나만 전투와 세 독립 드롭 확률을 표시한다", () => {
    state.sessions = [{
      id: "personal-1",
      kind: "tracking_weapon",
      hp: 10_800_000,
      maxHp: 10_800_000,
      bossMp: 0,
      bossMaxMp: 0,
      trackingThreat: 73,
      trackingThreatMax: 100,
      trackingReady: false,
      expiresAt: Date.now() + 60_000,
      summonedByName: "개척자",
      visibility: "summoner_only",
      isOwner: true,
      participantCount: 1,
      myDamage: 0,
      myTier: null,
    }];
    const html = renderToStaticMarkup(
      <V2CoopBossListView onOpenSession={() => {}} onBack={() => {}} />,
    );

    expect(html).toContain("추적 병기");
    expect(html).toContain("나만 전투");
    expect(html).toContain("각각 독립적으로 등장");
    expect(html).toContain("30%");
    expect(html).toContain("10%");
    expect(html).toContain("0.5%");
    expect(html).toContain("추적 위협");
    expect(html).toContain("73 / 100");
    expect(html).toContain("추적 섬멸 임박");
  });

  it("미답의 왕 카드에 나만 전투, 지금 구간, 미답의 왕 그림을 표시한다", () => {
    const maxHp = COOP_BOSSES.unreached_king.sharedMaxHp;
    state.sessions = [{
      id: "king-1",
      kind: "unreached_king",
      hp: Math.round(maxHp * 0.4),
      maxHp,
      bossMp: 0,
      bossMaxMp: 0,
      trackingThreat: 0,
      trackingThreatMax: 0,
      trackingReady: false,
      expiresAt: Date.now() + 60_000,
      summonedByName: "개척자",
      visibility: "summoner_only",
      isOwner: true,
      participantCount: 1,
      myDamage: 0,
      myTier: null,
    }];
    const html = renderToStaticMarkup(
      <V2CoopBossListView onOpenSession={() => {}} onBack={() => {}} />,
    );

    expect(html).toContain("미답의 왕");
    expect(html).toContain("나만 전투");
    expect(html).toContain("구간 4/6 · 불괴의 성채의 모습");
    expect(html).toContain(`src="${COOP_BOSSES.unreached_king.base.image}"`);
    expect(html).not.toContain(`src="${UNEXPLORED_BOSSES.invincible_fortress.monster.image}"`);
    expect(html).not.toContain("각각 독립적으로 등장");
  });

  it("일반 협동 보스 카드에는 추적 위협을 표시하지 않는다", () => {
    state.sessions = [{
      id: "coop-1",
      kind: "mountain_chief",
      hp: 100,
      maxHp: 100,
      bossMp: 0,
      bossMaxMp: 0,
      trackingThreat: 0,
      trackingThreatMax: 0,
      trackingReady: false,
      expiresAt: Date.now() + 60_000,
      summonedByName: "개척자",
      visibility: "public",
      isOwner: true,
      participantCount: 1,
      myDamage: 0,
      myTier: null,
    }];

    const html = renderToStaticMarkup(
      <V2CoopBossListView onOpenSession={() => {}} onBack={() => {}} />,
    );

    expect(html).not.toContain("추적 위협");
  });

  it("불괴의 성채 카드에 방벽 누적 피해와 예상 광폭을 표시한다", () => {
    state.sessions = [{
      id: "fortress-1",
      kind: "invincible_fortress",
      hp: 8_100_000,
      maxHp: 10_800_000,
      bossMp: 0,
      bossMaxMp: 0,
      trackingThreat: 0,
      trackingThreatMax: 0,
      trackingReady: false,
      fortressBarrierActive: true,
      fortressBarrierTicksRemaining: 160,
      fortressBarrierDamage: 18_200,
      fortressBarrierTarget: 1_500_000,
      fortressEnrageTier: 7,
      fortressProjectedEnrageTier: 7,
      fortressCompletedBarrierCount: 1,
      fortressNextBarrierHpFraction: 0.5,
      fortressLastResultTier: 7,
      expiresAt: Date.now() + 60_000,
      summonedByName: "개척자",
      visibility: "summoner_only",
      isOwner: true,
      participantCount: 1,
      myDamage: 0,
      myTier: null,
    }];

    const html = renderToStaticMarkup(
      <V2CoopBossListView onOpenSession={() => {}} onBack={() => {}} />,
    );

    expect(html).toContain("불괴의 성채");
    expect(html).toContain("방벽 시험 240 / 400틱");
    expect(html).toContain("누적 피해 18,200 / 1,500,000");
    expect(html).toContain("예상 광폭: 7단계");
  });

  it("불멸의 광전왕 목록 카드에는 생명과 광폭만 압축 표시한다", () => {
    state.sessions = [{
      id: "immortal-1",
      kind: "immortal_berserker",
      hp: 5_672_000,
      maxHp: 10_800_000,
      bossMp: 0,
      bossMaxMp: 0,
      trackingThreat: 0,
      trackingThreatMax: 0,
      trackingReady: false,
      immortalLifeIndex: 1,
      immortalLifeHp: 2_000_000,
      immortalLifeMaxHp: 3_564_000,
      immortalRegenActionsRemaining: 2,
      immortalRegenUsesRemaining: 1,
      immortalNextRegenAmount: 106_920,
      immortalAtkMult: 1.12,
      immortalSpdMult: 1.06,
      expiresAt: Date.now() + 60_000,
      summonedByName: "개척자",
      visibility: "summoner_only",
      isOwner: true,
      participantCount: 1,
      myDamage: 0,
      myTier: null,
    }];

    const html = renderToStaticMarkup(
      <V2CoopBossListView onOpenSession={() => {}} onBack={() => {}} />,
    );

    expect(html).toContain("생명 2 / 3");
    expect(html).toContain("공격력 +12%");
    expect(html).not.toContain("재생까지 2행동");
  });
});
