import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import {
  DailyRequestFilters,
  LIFE_REQUEST_BOARD_TABS,
  LifeRequestBoardMenu,
  LifeRequestCard,
  sortDailyRequestsForBoard,
  WeeklyChainSection,
  WeeklyRequestChoiceSection,
  groupChainBundles,
  groupWeeklyRequestChoices,
  type LifeRequestView,
} from "./LifeRequestBoard";
import { lifeRequestsForPeriod } from "./lifeRequests";

const REQUEST: LifeRequestView = {
  id: "daily_willow",
  scope: "daily",
  grade: "normal",
  requesterId: "carpenter",
  lane: "woodcutting",
  activity: "woodcutting",
  title: "유연한 버드나무 주문",
  description: "바구니와 손잡이를 만들 버드나무 원목이 필요합니다.",
  itemName: "버드나무 원목",
  quantity: 10,
  balance: 7,
  shortage: 3,
  rewardGold: 1_600,
  rewardXp: 26,
  completed: false,
  unlocked: true,
  requesterUnlocked: true,
  chainClosed: false,
  chainLocked: false,
  trustGain: 1,
  source: { label: "벌목터에서 획득", workshopTab: "process" },
};

describe("오늘의 의뢰 정렬", () => {
  const withId = (id: string, patch: Partial<LifeRequestView>): LifeRequestView => ({
    ...REQUEST,
    id,
    ...patch,
  });

  it("납품 가능 → 진행 중 → 잠김 → 완료 순으로, 같은 무리 안에서는 원래 순서를 지킨다", () => {
    const sorted = sortDailyRequestsForBoard(
      [
        withId("done", { completed: true, shortage: 0, balance: 10 }),
        withId("short-a", {}),
        withId("locked", { unlocked: false, shortage: 0 }),
        withId("ready-a", { shortage: 0, balance: 10 }),
        withId("short-b", {}),
        withId("ready-b", { shortage: 0, balance: 12 }),
        withId("chain", { chainLocked: true, shortage: 0 }),
      ],
      false,
    );

    expect(sorted.map((request) => request.id)).toEqual([
      "ready-a",
      "ready-b",
      "short-a",
      "short-b",
      "locked",
      "chain",
      "done",
    ]);
  });

  it("오늘 납품 횟수를 다 쓰면 재료가 충분해도 앞으로 끌어오지 않는다", () => {
    const sorted = sortDailyRequestsForBoard(
      [withId("short", {}), withId("ready", { shortage: 0, balance: 10 })],
      true,
    );

    expect(sorted.map((request) => request.id)).toEqual(["short", "ready"]);
  });
});

describe("생활 의뢰 게시판 메뉴와 필터", () => {
  it("게시판 메뉴는 화면 안 선택 묶음이다", () => {
    const html = renderToStaticMarkup(<LifeRequestBoardMenu value="weekly" onChange={vi.fn()} />);

    expect(html).toContain('role="group" aria-label="생활 의뢰 메뉴"');
    expect(html).toMatch(/aria-pressed="true"[^>]*>[\s\S]*?주간/);
  });

  it("등급은 선택 상자 하나, 납품 가능만은 체크 상자로 거른다", () => {
    const html = renderToStaticMarkup(
      <DailyRequestFilters
        grade="normal"
        onGradeChange={vi.fn()}
        availableOnly
        onAvailableOnlyChange={vi.fn()}
      />,
    );

    expect(html).toMatch(/<select[^>]*aria-label="의뢰 등급"/);
    expect(html).toContain(">전체 등급</option>");
    expect(html).toMatch(/<input[^>]*type="checkbox"[^>]*checked=""/);
    expect(html).toContain("납품 가능만");
  });
});

describe("생활 의뢰 정보 구조", () => {
  it("오늘·주간·의뢰인·기록을 각각 분리한다", () => {
    expect(LIFE_REQUEST_BOARD_TABS.map(({ id, label }) => ({ id, label }))).toEqual([
      { id: "daily", label: "오늘" },
      { id: "weekly", label: "주간" },
      { id: "requesters", label: "의뢰인" },
      { id: "records", label: "기록" },
    ]);
  });

  it("의뢰 카드에서 품목과 준비 진행도를 한 묶음으로 보여준다", () => {
    const html = renderToStaticMarkup(
      <LifeRequestCard
        request={REQUEST}
        periodLimitReached={false}
        busy={false}
        onDeliver={vi.fn()}
      />,
    );

    expect(html).toContain("납품 품목");
    expect(html).toContain("버드나무 원목 × 10");
    expect(html).toContain('role="progressbar"');
    expect(html).toContain('aria-valuemax="10"');
    expect(html).toContain('aria-valuenow="7"');
    expect(html).toContain("3개 더 필요");
    expect(html).toContain("life-workshop-touch-stack");
    expect(html).toMatch(/<p class="[^"]*truncate[^"]*">바구니와 손잡이를/);
    expect(html).not.toContain(">보유<");
  });

  it("완료된 의뢰는 차감된 재료 현황 대신 완료 상태를 보여준다", () => {
    const html = renderToStaticMarkup(
      <LifeRequestCard
        request={{
          ...REQUEST,
          balance: 0,
          shortage: 10,
          completed: true,
        }}
        periodLimitReached={false}
        busy={false}
        onDeliver={vi.fn()}
      />,
    );

    expect(html).toContain('role="status"');
    expect(html).toContain("납품과 보상 수령을 완료했습니다.");
    expect(html).not.toContain("현재 보유");
    expect(html).not.toContain("10개 더 필요");
    expect(html).not.toContain('role="progressbar"');
    expect(html).not.toContain("벌목터에서 획득");
  });

  it("다른 주간 의뢰를 선택해 마감된 카드에 선택한 의뢰명을 보여준다", () => {
    const html = renderToStaticMarkup(
      <LifeRequestCard
        request={{ ...REQUEST, scope: "weekly" }}
        periodLimitReached
        closedByWeeklyRequestTitle="마을 행사 조리 지원"
        categoryLabel="전용 · 지미"
        busy={false}
        onDeliver={vi.fn()}
      />,
    );

    expect(html).toContain("전용 · 지미");
    expect(html).toContain("마을 행사 조리 지원");
    expect(html).toContain("다른 주간 의뢰 선택으로 마감");
    expect(html).not.toContain("납품 완료");
  });

  it("일반 의뢰와 해금된 전용 의뢰를 한 선택지로 묶고 잠긴 전용 의뢰는 분리한다", () => {
    const normal = { ...REQUEST, id: "weekly_normal", scope: "weekly" as const, title: "일반 대량 의뢰" };
    const unlockedSpecial = {
      ...REQUEST,
      id: "weekly_special_unlocked",
      scope: "weekly" as const,
      title: "해금된 전용 의뢰",
      requesterUnlocked: true,
    };
    const lockedSpecial = {
      ...REQUEST,
      id: "weekly_special_locked",
      scope: "weekly" as const,
      title: "잠긴 전용 의뢰",
      requesterUnlocked: false,
    };

    const grouped = groupWeeklyRequestChoices(
      [normal],
      [unlockedSpecial, lockedSpecial],
      [unlockedSpecial.id],
    );

    expect(grouped.available.map((request) => request.id)).toEqual([
      "weekly_normal",
      "weekly_special_unlocked",
    ]);
    expect(grouped.locked.map((request) => request.id)).toEqual([
      "weekly_special_locked",
    ]);
    expect(grouped.selected?.title).toBe("해금된 전용 의뢰");
  });

  it("주간 선택 영역에서 선택 결과와 잠긴 전용 의뢰를 함께 설명한다", () => {
    const normal = {
      ...REQUEST,
      id: "weekly_normal",
      scope: "weekly" as const,
      title: "마을 행사 조리 지원",
      completed: true,
    };
    const unlockedSpecial = {
      ...REQUEST,
      id: "weekly_special_unlocked",
      scope: "weekly" as const,
      title: "지미의 특별 주문",
      requesterUnlocked: true,
    };
    const lockedSpecial = {
      ...REQUEST,
      id: "weekly_special_locked",
      scope: "weekly" as const,
      title: "볼드의 특별 주문",
      requesterId: "blacksmith" as const,
      requesterUnlocked: false,
      requiredRequesterTrust: 15,
    };
    const html = renderToStaticMarkup(
      <WeeklyRequestChoiceSection
        normal={[normal]}
        special={[unlockedSpecial, lockedSpecial]}
        completedIds={[normal.id]}
        nextResetAt={1_800_000_000_000}
        busy={null}
        onDeliver={vi.fn()}
      />,
    );

    expect(html).toContain("이번 주 의뢰 선택");
    expect(html).toContain("마을 행사 조리 지원");
    expect(html).toContain("선택 완료");
    expect(html).toContain("일반 대량");
    expect(html).toContain("전용 · 나무꾼 지미");
    expect(html).toContain("다른 주간 의뢰 선택으로 마감");
    expect(html).toContain("잠긴 전용 의뢰 1개");
    expect(html).toContain("전용 · 대장장이 볼드");
  });
});

describe("주간 연계 의뢰 묶음 선택", () => {
  const TRUST = { carpenter: 476, blacksmith: 655, farm_steward: 128, innkeeper: 99, fishing_master: 102 };
  // 서버가 내려 주는 모양으로 15개 단계를 만든다. startedBundleId 묶음은 completedStages 단계까지 납품한 상태다.
  const chainViews = (startedBundleId: string | null = null, completedStages = 0): LifeRequestView[] =>
    lifeRequestsForPeriod("2026-12-07", "2026-12-07").chain.map((request) => {
      const started = request.chainBundleId === startedBundleId;
      return {
        ...REQUEST,
        ...request,
        itemName: request.itemId,
        balance: 0,
        shortage: request.quantity,
        trustGain: 2,
        completed: started && request.chainStage! <= completedStages,
        chainClosed: startedBundleId !== null && !started,
        chainLocked: request.chainStage! > 1 && !(started && request.chainStage! <= completedStages + 1),
      };
    });

  it("묶음마다 세 단계를 모으고 진행 중인 묶음을 알려 준다", () => {
    const idle = groupChainBundles(chainViews());
    expect(idle.bundles.map((bundle) => bundle.title)).toEqual(["교량 보수", "수로 정비", "공동 밭 정비", "잔치 준비", "출조 준비"]);
    expect(idle.bundles.every((bundle) => bundle.stages.length === 3)).toBe(true);
    expect(idle.inProgress).toBeNull();

    const started = groupChainBundles(chainViews("chain_farm", 1));
    expect(started.inProgress?.id).toBe("chain_farm");
    expect(started.inProgress?.completedStages).toBe(1);
  });

  it("아직 고르지 않았으면 다섯 묶음과 의뢰인별 신뢰를 보여 주고 첫 묶음의 단계만 펼친다", () => {
    const html = renderToStaticMarkup(
      <WeeklyChainSection chain={chainViews()} trust={TRUST} nextResetAt={1_800_000_000_000} busy={null} onDeliver={vi.fn()} />,
    );

    expect(html).toContain("주간 연계 의뢰");
    expect(html).toContain("0/3단계 완료");
    expect(html).toContain('aria-label="진행할 연계 의뢰"');
    for (const label of ["교량 보수", "수로 정비", "공동 밭 정비", "잔치 준비", "출조 준비"]) expect(html).toContain(label);
    // 신뢰 수치는 의뢰인 이름이 길어도 잘리지 않게 이름과 다른 줄에 둔다.
    expect(html).toMatch(/공동 밭 정비<\/span><span[^>]*>신뢰 128<\/span>/);
    expect(html).toMatch(/출조 준비<\/span><span[^>]*>신뢰 102<\/span>/);
    expect(html).toContain(">농장 관리인 밀라</span>");
    expect(html.match(/<article/g)).toHaveLength(3);
    expect(html).toContain("교량 보수 1단계 · 원목 확보");
    expect(html).not.toContain("공동 밭 정비 1단계");
  });

  it("한 묶음을 시작하면 그 묶음만 남기고 나머지는 마감됐다고 알린다", () => {
    const html = renderToStaticMarkup(
      <WeeklyChainSection chain={chainViews("chain_farm", 1)} trust={TRUST} nextResetAt={1_800_000_000_000} busy={null} onDeliver={vi.fn()} />,
    );

    expect(html).toContain("1/3단계 완료");
    expect(html).toContain("‘공동 밭 정비’ 진행 중");
    expect(html).toContain("다른 연계 의뢰는 다음 갱신까지 마감됩니다.");
    expect(html).not.toContain('aria-label="진행할 연계 의뢰"');
    expect(html.match(/<article/g)).toHaveLength(3);
    expect(html).toContain("공동 밭 정비 2단계 · 울타리 목재");
    expect(html).not.toContain("교량 보수 1단계");
  });

  it("마감된 묶음의 단계는 납품할 수 없다", () => {
    const closed = chainViews("chain_farm", 1).find((request) => request.id === "chain_wood_raw")!;
    const html = renderToStaticMarkup(
      <LifeRequestCard request={{ ...closed, balance: closed.quantity, shortage: 0 }} periodLimitReached={false} busy={false} onDeliver={vi.fn()} />,
    );

    expect(html).toContain("다른 연계 의뢰 진행 중");
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*><span[^>]*>다른 연계 의뢰 진행 중/);
  });
});
