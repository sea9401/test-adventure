import { describe, expect, it } from "vitest";
import {
  DEFAULT_ADVENTURE_HOME_PREFERENCES,
  DEFAULT_ADVENTURE_HOME_WIDGET_ORDER,
  activitySummary,
  activityTabDots,
  normalizeAdventureHomePreferences,
  sortAdventureActivities,
  type AdventureActivityView,
} from "./adventureDashboard";

const activity = (
  overrides: Partial<AdventureActivityView> & Pick<AdventureActivityView, "id">,
): AdventureActivityView => ({
  group: "daily",
  tab: "life",
  title: overrides.id,
  detail: "진행 상태",
  href: "/town/farm",
  state: "in_progress",
  enabled: true,
  defaultEnabled: true,
  ...overrides,
});

describe("모험 홈 기본 배치", () => {
  it("튜토리얼·퀘스트 카드를 오늘의 모험 체크보다 먼저 둔다", () => {
    const order: readonly string[] = DEFAULT_ADVENTURE_HOME_WIDGET_ORDER;
    expect(order.indexOf("quest_rewards")).toBeLessThan(
      order.indexOf("activity_checklist"),
    );
  });
});

describe("모험 홈 시즌 패스 위젯", () => {
  it("기본 배치에서 퀘스트 카드 바로 다음, 오늘의 모험 체크보다 앞에 둔다", () => {
    const order: readonly string[] = DEFAULT_ADVENTURE_HOME_WIDGET_ORDER;
    expect(order.indexOf("season_pass")).toBe(order.indexOf("quest_rewards") + 1);
    expect(order.indexOf("season_pass")).toBeLessThan(order.indexOf("activity_checklist"));
    expect(DEFAULT_ADVENTURE_HOME_PREFERENCES.hiddenWidgetIds).not.toContain("season_pass");
  });

  it("시즌 패스가 없던 때 저장한 순서에는 퀘스트 카드 바로 뒤에 넣는다", () => {
    // 위젯을 추가하기 전에 저장된 순서. 퀘스트 카드를 공지 아래로 내려 둔 계정이다.
    const saved = [
      "character_summary",
      "stamina",
      "activity_checklist",
      "life_collect",
      "hot_time",
      "announcements",
      "quest_rewards",
      "bulletin_preview",
      "ranking_preview",
    ];
    const parsed = normalizeAdventureHomePreferences(
      { version: 1, widgetOrder: saved, hiddenWidgetIds: ["stamina"] },
      [],
    );
    expect(parsed.widgetOrder).toEqual([
      "character_summary",
      "stamina",
      "activity_checklist",
      "life_collect",
      "hot_time",
      "announcements",
      "quest_rewards",
      "season_pass",
      "bulletin_preview",
      "ranking_preview",
    ]);
    expect(parsed.hiddenWidgetIds).toEqual(["stamina"]);
  });

  it("이미 순서에 있는 시즌 패스는 옮기지 않는다", () => {
    const saved = ["season_pass", ...DEFAULT_ADVENTURE_HOME_WIDGET_ORDER.filter((id) => id !== "season_pass")];
    const parsed = normalizeAdventureHomePreferences(
      { version: 1, widgetOrder: saved, hiddenWidgetIds: ["season_pass"] },
      [],
    );
    expect(parsed.widgetOrder).toEqual(saved);
    expect(parsed.hiddenWidgetIds).toContain("season_pass");
  });
});

describe("모험 홈 환경설정 정규화", () => {
  it("알 수 없는 값과 중복을 버리고 새 기본 위젯을 뒤에 보충한다", () => {
    const parsed = normalizeAdventureHomePreferences(
      {
        version: 1,
        widgetOrder: ["ranking_preview", "ranking_preview", "unknown"],
        hiddenWidgetIds: ["ranking_preview", "unknown"],
        characterExpanded: true,
        activityEnabled: { farm_ready: false, unknown: true },
        seenUnlockedActivityIds: ["farm_ready", "farm_ready", "unknown"],
      },
      ["farm_ready", "fishing_daily"],
    );

    expect(parsed.widgetOrder).toEqual([
      "ranking_preview",
      ...DEFAULT_ADVENTURE_HOME_WIDGET_ORDER.filter(
        (id) => id !== "ranking_preview",
      ),
    ]);
    expect(parsed.hiddenWidgetIds).toEqual(["ranking_preview", "stamina"]);
    expect(parsed.characterExpanded).toBe(true);
    expect(parsed.activityEnabled).toEqual({ farm_ready: false });
    expect(parsed.seenUnlockedActivityIds).toEqual(["farm_ready"]);
  });

  it("저장값이 없으면 안전한 기본 설정을 반환한다", () => {
    expect(normalizeAdventureHomePreferences(null, [])).toEqual(
      DEFAULT_ADVENTURE_HOME_PREFERENCES,
    );
    expect(DEFAULT_ADVENTURE_HOME_PREFERENCES.hiddenWidgetIds).toEqual([
      "stamina",
    ]);
  });

  it("사용자가 스태미나 위젯을 추가한 저장값은 표시 상태를 유지한다", () => {
    const parsed = normalizeAdventureHomePreferences(
      {
        version: 1,
        widgetOrder: ["stamina", "character_summary"],
        hiddenWidgetIds: [],
      },
      [],
    );

    expect(parsed.widgetOrder[0]).toBe("stamina");
    expect(parsed.hiddenWidgetIds).not.toContain("stamina");
  });

  it("기존 저장값은 콘텐츠 알림을 켜고 명시적으로 끈 설정은 유지한다", () => {
    expect(
      normalizeAdventureHomePreferences({ version: 1 }, [])
        .activityNotificationsEnabled,
    ).toBe(true);
    expect(
      normalizeAdventureHomePreferences(
        { version: 1, activityNotificationsEnabled: false },
        [],
      ).activityNotificationsEnabled,
    ).toBe(false);
  });
});

describe("모험 활동 집계", () => {
  it("활성화된 일일·주간만 완료율에 넣고 ready는 행동 수에만 넣는다", () => {
    const summary = activitySummary([
      activity({ id: "daily_done", state: "completed" }),
      activity({ id: "weekly_ready", group: "weekly", state: "actionable" }),
      activity({ id: "farm_ready", group: "ready", state: "actionable" }),
      activity({ id: "disabled", state: "actionable", enabled: false }),
      activity({ id: "unavailable", state: "unavailable" }),
    ]);

    expect(summary).toEqual({
      completed: 1,
      total: 2,
      actionableCount: 2,
    });
  });

  it("반복 콘텐츠는 목록에 남아도 완료율에서는 제외한다", () => {
    const summary = activitySummary([
      activity({ id: "daily_done", state: "completed" }),
      activity({
        id: "arena_daily",
        state: "in_progress",
        countsTowardCompletion: false,
      }),
    ]);

    expect(summary).toEqual({
      completed: 1,
      total: 1,
      actionableCount: 0,
    });
  });

  it("행동 가능, 진행 중, 완료, 확인 불가 순으로 정렬한다", () => {
    const sorted = sortAdventureActivities([
      activity({ id: "done", state: "completed" }),
      activity({ id: "unknown", state: "unavailable" }),
      activity({ id: "working", state: "in_progress" }),
      activity({ id: "claim", state: "actionable" }),
    ]);

    expect(sorted.map(({ id }) => id)).toEqual([
      "claim",
      "working",
      "done",
      "unknown",
    ]);
  });

  it("활성 상태이며 지금 행동 가능한 활동만 탭과 경로 점을 만든다", () => {
    const dots = activityTabDots([
      activity({ id: "farm", state: "actionable", href: "/town/farm" }),
      activity({ id: "timer", state: "in_progress", href: "/town/logging" }),
      activity({
        id: "disabled",
        state: "actionable",
        tab: "battle",
        href: "/battle/arena",
        enabled: false,
      }),
      activity({
        id: "guild",
        state: "actionable",
        tab: "guild",
        href: "/guild?tab=raid",
      }),
    ]);

    expect(dots.tabs).toEqual({ life: true, guild: true });
    expect(dots.paths).toEqual({
      "/town/farm": true,
      "/guild?tab=raid": true,
    });
  });

  it("콘텐츠 알림 표시를 끄면 활동 상태와 관계없이 점을 만들지 않는다", () => {
    expect(
      activityTabDots(
        [activity({ id: "farm", state: "actionable", href: "/town/farm" })],
        false,
      ),
    ).toEqual({ tabs: {}, paths: {} });
  });
});
