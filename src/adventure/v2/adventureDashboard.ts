export const DEFAULT_ADVENTURE_HOME_WIDGET_ORDER = [
  "character_summary",
  "stamina",
  // 튜토리얼 카드가 첫 화면 안에 보이도록 오늘의 모험 체크보다 앞에 둔다.
  "quest_rewards",
  // 퀘스트로 단계를 올리는 것이라 퀘스트 카드 바로 아래에 둔다.
  "season_pass",
  "activity_checklist",
  // 생활 명성으로 편의가 열린 계정에만 나타난다.
  "life_collect",
  "hot_time",
  "announcements",
  "bulletin_preview",
  "ranking_preview",
] as const;

export type AdventureHomeWidgetId =
  (typeof DEFAULT_ADVENTURE_HOME_WIDGET_ORDER)[number];

export const DEFAULT_ADVENTURE_HOME_HIDDEN_WIDGET_IDS = [
  "stamina",
] as const satisfies readonly AdventureHomeWidgetId[];

export type AdventureHomePreferences = {
  version: 1;
  widgetOrder: AdventureHomeWidgetId[];
  hiddenWidgetIds: AdventureHomeWidgetId[];
  characterExpanded: boolean;
  activityNotificationsEnabled: boolean;
  activityEnabled: Record<string, boolean>;
  seenUnlockedActivityIds: string[];
};

export const DEFAULT_ADVENTURE_HOME_PREFERENCES: AdventureHomePreferences = {
  version: 1,
  widgetOrder: [...DEFAULT_ADVENTURE_HOME_WIDGET_ORDER],
  hiddenWidgetIds: [...DEFAULT_ADVENTURE_HOME_HIDDEN_WIDGET_IDS],
  characterExpanded: false,
  activityNotificationsEnabled: true,
  activityEnabled: {},
  seenUnlockedActivityIds: [],
};

export type AdventureActivityGroup = "daily" | "weekly" | "ready";
export type AdventureActivityState =
  | "completed"
  | "actionable"
  | "in_progress"
  | "unavailable";
export type AdventureActivityTab =
  | "battle"
  | "town"
  | "life"
  | "character"
  | "guild";

export type AdventureActivityView = {
  id: string;
  group: AdventureActivityGroup;
  tab: AdventureActivityTab | null;
  title: string;
  detail: string;
  href: string;
  state: AdventureActivityState;
  current?: number;
  target?: number;
  resetAt?: number;
  readyAt?: number;
  countsTowardCompletion?: boolean;
  enabled: boolean;
  defaultEnabled: boolean;
};

export type AdventureDashboardSummary = {
  completed: number;
  total: number;
  actionableCount: number;
};

export type AdventureDashboardSnapshot = {
  serverNow: number;
  preferences: AdventureHomePreferences;
  activities: AdventureActivityView[];
  summary: AdventureDashboardSummary;
  notifications: ReturnType<typeof activityTabDots>;
  /** 생활 명성. 홈의 "생활 한 번에 정산" 편의가 열렸는지 판단한다. */
  lifeRenown?: number;
  /** 100레벨 미만이어도 미개척지 탐사망·프리셋을 바꿀 수 있는가. 캐릭터 메뉴의 잠금 표시에 쓴다. */
  unexploredEditable?: boolean;
};

const WIDGET_IDS = new Set<string>(DEFAULT_ADVENTURE_HOME_WIDGET_ORDER);

function uniqueKnownStrings(
  value: unknown,
  known: ReadonlySet<string>,
): string[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter((item): item is string =>
    typeof item === "string" && known.has(item),
  ))];
}

/**
 * 저장한 순서에 없는 위젯(저장한 뒤에 생긴 위젯)을 채운다. 기본 순서에서 바로 앞에 있던 위젯
 * 뒤에 넣어, 새 위젯이 맨 아래로 밀리지 않게 한다. 앞선 위젯이 하나도 없으면 맨 뒤에 붙인다.
 */
function withMissingWidgets(
  savedOrder: readonly AdventureHomeWidgetId[],
): AdventureHomeWidgetId[] {
  const order = [...savedOrder];
  DEFAULT_ADVENTURE_HOME_WIDGET_ORDER.forEach((id, defaultIndex) => {
    if (order.includes(id)) return;
    const before = DEFAULT_ADVENTURE_HOME_WIDGET_ORDER.slice(0, defaultIndex)
      .reverse()
      .find((candidate) => order.includes(candidate));
    if (before) order.splice(order.indexOf(before) + 1, 0, id);
    else order.push(id);
  });
  return order;
}

export function normalizeAdventureHomePreferences(
  value: unknown,
  knownActivityIds: readonly string[],
): AdventureHomePreferences {
  if (value == null || typeof value !== "object") {
    return {
      ...DEFAULT_ADVENTURE_HOME_PREFERENCES,
      widgetOrder: [...DEFAULT_ADVENTURE_HOME_WIDGET_ORDER],
      hiddenWidgetIds: [...DEFAULT_ADVENTURE_HOME_HIDDEN_WIDGET_IDS],
      activityNotificationsEnabled: true,
      activityEnabled: {},
      seenUnlockedActivityIds: [],
    };
  }

  const raw = value as Record<string, unknown>;
  const savedOrder = uniqueKnownStrings(raw.widgetOrder, WIDGET_IDS) as AdventureHomeWidgetId[];
  const savedSet = new Set(savedOrder);
  const widgetOrder = withMissingWidgets(savedOrder);
  const hiddenWidgetIds = uniqueKnownStrings(
    raw.hiddenWidgetIds,
    WIDGET_IDS,
  ) as AdventureHomeWidgetId[];
  for (const id of DEFAULT_ADVENTURE_HOME_HIDDEN_WIDGET_IDS) {
    if (!savedSet.has(id) && !hiddenWidgetIds.includes(id)) {
      hiddenWidgetIds.push(id);
    }
  }
  const knownActivities = new Set(knownActivityIds);
  const rawEnabled = raw.activityEnabled;
  const activityEnabled: Record<string, boolean> = {};
  if (rawEnabled != null && typeof rawEnabled === "object") {
    for (const [id, enabled] of Object.entries(rawEnabled)) {
      if (knownActivities.has(id) && typeof enabled === "boolean") {
        activityEnabled[id] = enabled;
      }
    }
  }

  return {
    version: 1,
    widgetOrder,
    hiddenWidgetIds,
    characterExpanded: raw.characterExpanded === true,
    activityNotificationsEnabled: raw.activityNotificationsEnabled !== false,
    activityEnabled,
    seenUnlockedActivityIds: uniqueKnownStrings(
      raw.seenUnlockedActivityIds,
      knownActivities,
    ),
  };
}

export function activitySummary(
  activities: readonly AdventureActivityView[],
): AdventureDashboardSummary {
  const enabledAvailable = activities.filter(
    (item) => item.enabled && item.state !== "unavailable",
  );
  const cyclical = enabledAvailable.filter((item) => item.group !== "ready");
  const tracked = cyclical.filter(
    (item) => item.countsTowardCompletion !== false,
  );
  return {
    completed: tracked.filter((item) => item.state === "completed").length,
    total: tracked.length,
    actionableCount: enabledAvailable.filter(
      (item) => item.state === "actionable",
    ).length,
  };
}

const ACTIVITY_STATE_PRIORITY: Record<AdventureActivityState, number> = {
  actionable: 0,
  in_progress: 1,
  completed: 2,
  unavailable: 3,
};

export function sortAdventureActivities(
  activities: readonly AdventureActivityView[],
): AdventureActivityView[] {
  return activities
    .map((item, index) => ({ item, index }))
    .sort(
      (a, b) =>
        ACTIVITY_STATE_PRIORITY[a.item.state] -
          ACTIVITY_STATE_PRIORITY[b.item.state] || a.index - b.index,
    )
    .map(({ item }) => item);
}

export function activityTabDots(
  activities: readonly AdventureActivityView[],
  enabled = true,
) {
  const tabs: Partial<Record<AdventureActivityTab, true>> = {};
  const paths: Record<string, true> = {};
  if (!enabled) return { tabs, paths };
  for (const activity of activities) {
    if (!activity.enabled || activity.state !== "actionable") continue;
    if (activity.tab != null) tabs[activity.tab] = true;
    paths[activity.href] = true;
  }
  return { tabs, paths };
}

export function applyActivityPreferences(
  activities: readonly Omit<AdventureActivityView, "enabled">[],
  preferences: AdventureHomePreferences,
): AdventureActivityView[] {
  return activities.map((activity) => ({
    ...activity,
    enabled:
      preferences.activityEnabled[activity.id] ?? activity.defaultEnabled,
  }));
}
