import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import {
  isFirstBattlePending,
  claimAllRewardText,
  GrowthLeapMissionPanel,
  GuideEmptyState,
  MonsterHuntCodexCard,
  QuestTabContent,
  QuestTopTabs,
  QuestRow,
} from "./V2QuestView";
import type { GrowthLeapMissionView } from "@/adventure/data/v2/growthLeap";

const activeGrowthLeap: GrowthLeapMissionView = {
  status: "active",
  purchasedAt: 1_000,
  progressUntil: 10_000,
  claimUntil: 20_000,
  staminaSpent: 12_345,
  maxStamina: 50_000,
  milestones: [
    {
      id: "growth_1",
      name: "첫걸음",
      stamina: 3_000,
      masteryCertificates: 300,
      staminaPotions: 5,
      cosmeticExtensions: 0,
      claimed: false,
      claimable: true,
    },
    {
      id: "growth_2",
      name: "성장 가속",
      stamina: 10_000,
      masteryCertificates: 1_000,
      staminaPotions: 0,
      cosmeticExtensions: 0,
      claimed: true,
      claimable: false,
    },
    {
      id: "growth_5",
      name: "도약 완료",
      stamina: 50_000,
      masteryCertificates: 1_700,
      staminaPotions: 0,
      cosmeticExtensions: 1,
      claimed: false,
      claimable: false,
    },
  ],
};

describe("성장 도약 의뢰", () => {
  it("상점을 쓸 수 없는 계정에는 패키지 구매 안내를 보여 주지 않는다", () => {
    const hidden = renderToStaticMarkup(
      <GrowthLeapMissionPanel
        mission={{ status: "not_purchased" }}
        now={5_000}
        busyId={null}
        onClaim={vi.fn()}
        coinShopAccessible={false}
      />,
    );
    expect(hidden).toBe("");

    const allowed = renderToStaticMarkup(
      <GrowthLeapMissionPanel
        mission={{ status: "not_purchased" }}
        now={5_000}
        busyId={null}
        onClaim={vi.fn()}
        coinShopAccessible
      />,
    );
    expect(allowed).toContain("무슨 코인 상점에서 확인");
    expect(allowed).toContain('href="/settings/coin-shop"');
  });

  it("진행 중 누적 사용량과 정확한 단계 보상·수령 버튼을 보여준다", () => {
    const html = renderToStaticMarkup(
      <GrowthLeapMissionPanel
        mission={activeGrowthLeap}
        now={5_000}
        busyId={null}
        onClaim={vi.fn()}
      />,
    );

    expect(html).toContain("성장 도약 의뢰");
    expect(html).toContain("12,345/50,000");
    expect(html).toContain("숙련 증서 300개 · 귀속 회복약 5개");
    expect(html).toContain("숙련 증서 1,700개 · 꾸미기 30일 연장권 1개");
    expect(html).toContain(">받기</");
    expect(html).toContain("수령 완료");
  });

  it("30일 종료 뒤에는 수령 전용 상태를, 유예 종료 뒤에는 만료를 표시한다", () => {
    const claimOnly = renderToStaticMarkup(
      <GrowthLeapMissionPanel
        mission={{ ...activeGrowthLeap, status: "claim_only" }}
        now={15_000}
        busyId={null}
        onClaim={vi.fn()}
      />,
    );
    expect(claimOnly).toContain("진행 종료 · 보상 수령만 가능");

    const expired = renderToStaticMarkup(
      <GrowthLeapMissionPanel
        mission={{ ...activeGrowthLeap, status: "expired" }}
        now={25_000}
        busyId={null}
        onClaim={vi.fn()}
      />,
    );
    expect(expired).toContain("수령 기간 만료");
    expect(expired).not.toContain(">받기</");
  });

  it("다섯 단계를 모두 받은 의뢰는 남은 기간이나 만료 대신 완료로 표시한다", () => {
    const allClaimed = activeGrowthLeap.milestones.map((milestone) => ({
      ...milestone,
      claimed: true,
      claimable: false,
    }));
    for (const [status, now] of [
      ["active", 5_000],
      ["claim_only", 15_000],
      ["expired", 25_000],
    ] as const) {
      const html = renderToStaticMarkup(
        <GrowthLeapMissionPanel
          mission={{
            ...activeGrowthLeap,
            status,
            staminaSpent: 50_000,
            milestones: allClaimed,
          }}
          now={now}
          busyId={null}
          onClaim={vi.fn()}
        />,
      );
      expect(html).toContain("완료 · 보상을 모두 받았습니다");
      expect(html).not.toContain("진행 중");
      expect(html).not.toContain("진행 종료");
      expect(html).not.toContain("수령 기간 만료");
      expect(html).not.toContain("남음");
    }
  });
});

describe("퀘스트 탭 전환 경계", () => {
  it("진행 항목을 모두 마치면 자체 축하 아이콘을 표시한다", () => {
    const html = renderToStaticMarkup(
      <GuideEmptyState tab="active" groupLabel="업적" />,
    );

    expect(html).toContain('data-plump-icon="celebration"');
    expect(html).toContain("진행 중인 업적 항목이 없어요.");
    expect(html).not.toContain("🎉");
  });

  it("선택 탭을 독립 DOM 경계와 위치 이동 없는 전환으로 감싼다", () => {
    const html = renderToStaticMarkup(
      <QuestTabContent tab="weekly">
        <p>주간 내용</p>
      </QuestTabContent>,
    );

    expect(html).toContain('data-quest-tab-content="weekly"');
    expect(html).toContain("ui-tab-content-reveal");
    expect(html).toContain("주간 내용");
  });
});

describe("일일·주간 퀘스트 보상 탭 알림", () => {
  it("업적 탭을 보고 있어도 받을 수 있는 일일·주간 보상을 표시한다", () => {
    const html = renderToStaticMarkup(
      <QuestTopTabs
        active="achievement"
        dailyRewardReady
        weeklyRewardReady
        onChange={vi.fn()}
      />,
    );

    expect(html).toContain('aria-label="일일 보상 수령 가능"');
    expect(html).toContain('aria-label="주간 보상 수령 가능"');
    expect(html.match(/>받기<\/span>/g)).toHaveLength(2);
  });

  it("받을 반복 보상이 없으면 일일·주간 탭 배지를 숨긴다", () => {
    const html = renderToStaticMarkup(
      <QuestTopTabs
        active="daily"
        dailyRewardReady={false}
        weeklyRewardReady={false}
        onChange={vi.fn()}
      />,
    );

    expect(html).not.toContain("보상 수령 가능");
    expect(html).not.toContain(">받기</span>");
  });
});

describe("업적 메인 추적", () => {
  const quest = {
    id: "gold_100k",
    line: "collection" as const,
    title: "두둑한 지갑",
    desc: "총 보유 골드 100,000 G를 달성하세요.",
    href: null,
    reward: {},
    status: "active" as const,
    points: 20,
    progress: 42_000,
    goal: 100_000,
    detailKind: null,
  };

  it("진행 중 업적에 메인 표시 버튼과 추적 상태를 보여준다", () => {
    const available = renderToStaticMarkup(
      <QuestRow
        quest={quest}
        busy={false}
        onClaim={vi.fn()}
        onToggleTracking={vi.fn()}
      />,
    );
    expect(available).toContain("메인 표시");

    const tracked = renderToStaticMarkup(
      <QuestRow
        quest={quest}
        busy={false}
        onClaim={vi.fn()}
        tracked
        onToggleTracking={vi.fn()}
      />,
    );
    expect(tracked).toContain("메인 추적 중");
    expect(tracked).toContain("추적 해제");
  });

  it("보상 처리 중에도 원래 버튼 라벨 폭과 로딩 접근성 상태를 유지한다", () => {
    const html = renderToStaticMarkup(
      <QuestRow
        quest={{
          ...quest,
          status: "claimable",
          reward: { gold: 1000 },
        }}
        busy
        onClaim={vi.fn()}
      />,
    );

    expect(html).toContain('aria-busy="true"');
    expect(html).toContain('aria-label="두둑한 지갑 보상 수령 중"');
    expect(html).toContain('data-button-spinner="true"');
    expect(html).toContain(">받기</span>");
    expect(html).not.toContain("처리 중…");
  });
});

describe("성장 패스 단계 줄", () => {
  const step = {
    id: "gp_tier4",
    line: "growth_pass_3" as const,
    title: "4차 전직",
    desc: "캐릭터 > 성장의 신전에서 4차 직업으로 전직하세요.",
    href: "/character/shrine",
    reward: { boundStaminaPotions: 5, masteryCertificates: 1_000 },
    status: "claimable" as const,
    points: 0,
    progress: null,
    goal: null,
    detailKind: null,
  };

  it("신규 모험가에게는 추가 보상을 따로 적는다", () => {
    const html = renderToStaticMarkup(
      <QuestRow
        quest={{ ...step, newcomerBonus: { boundStaminaPotions: 5 } }}
        busy={false}
        onClaim={vi.fn()}
      />,
    );
    expect(html).toContain("보상 귀속 스태미나 회복약 5개 · 숙련 증서 1,000개");
    expect(html).toContain("신규 모험가 추가 보상 귀속 스태미나 회복약 5개");
  });

  it("잠긴 단계에는 추가 보상 줄을 되풀이하지 않는다", () => {
    const html = renderToStaticMarkup(
      <QuestRow
        quest={{ ...step, status: "locked", newcomerBonus: { boundStaminaPotions: 5 } }}
        busy={false}
        onClaim={vi.fn()}
      />,
    );
    expect(html).not.toContain("신규 모험가");
  });

  it("해당하지 않는 계정에는 추가 보상 줄이 없다", () => {
    const html = renderToStaticMarkup(
      <QuestRow quest={{ ...step, newcomerBonus: null }} busy={false} onClaim={vi.fn()} />,
    );
    expect(html).not.toContain("신규 모험가");
  });
});

describe("업적 일괄 수령 보상 안내", () => {
  it("귀속 회복약과 숙련 증서를 함께 적는다", () => {
    expect(
      claimAllRewardText({
        gold: 0,
        equipment: [],
        staminaPotions: 0,
        boundStaminaPotions: 35,
        masteryCertificates: 3_000,
        titleIds: [],
      }),
    ).toBe("귀속 스태미나 회복약 35개 · 숙련 증서 3,000개");
  });

  it("여러 장비와 칭호를 개수로 뭉개지 않고 실제 이름과 수량으로 보여준다", () => {
    expect(
      claimAllRewardText({
        gold: 1_200,
        equipment: ["v2_chain_mail", "v2_chain_mail"],
        staminaPotions: 3,
        titleIds: ["ach_full_gear", "first_blood"],
      }),
    ).toBe(
      "1,200 골드(은행 입금) · 장비: 쇠사슬 갑옷 ×2 · 스태미나 회복약 3개 · 칭호: 준비된 모험가, 초보 사냥꾼",
    );
  });
});

describe("몬스터 처치 현황 카드", () => {
  it("기본 필터에서 미처치 몬스터와 과거 기록 안내를 보여준다", () => {
    const html = renderToStaticMarkup(
      <MonsterHuntCodexCard
        codex={{
          huntableSpecies: 2,
          currentKilled: 1,
          recordedSpecies: 3,
          legacyKilled: 2,
          entries: [
            {
              name: "들개",
              areas: ["들판"],
              firstDepth: 1,
              defeated: true,
              kills: 2,
            },
            {
              name: "모래도마뱀",
              areas: ["마른 협곡"],
              firstDepth: 7,
              defeated: false,
              kills: 0,
            },
          ],
        }}
        onClose={vi.fn()}
      />,
    );

    expect(html).toContain("몬스터 처치 현황");
    expect(html).toContain("과거 처치 기록 2종");
    expect(html).toContain("미처치 1종");
    expect(html).toContain("모래도마뱀");
    expect(html).not.toContain(">들개<");
  });
});

describe("첫 전투 전 판정", () => {
  const quest = (status: "active" | "claimable" | "claimed") => ({
    id: "g_first_battle",
    line: "growth",
    title: "첫 발걸음",
    desc: "",
    href: "/battle/dungeon/2",
    reward: {},
    status,
    points: 0,
    progress: null,
    goal: null,
    detailKind: null,
  });

  it("첫 전투 목표가 진행 중일 때만 첫 전투 전으로 본다", () => {
    expect(isFirstBattlePending([quest("active")])).toBe(true);
    expect(isFirstBattlePending([quest("claimable")])).toBe(false);
    expect(isFirstBattlePending([quest("claimed")])).toBe(false);
    expect(isFirstBattlePending([])).toBe(false);
  });
});
