"use client";

import { useEffect, useRef, useState } from "react";
import {
  Backpack,
  Bank,
  Binoculars,
  BookOpen,
  Buildings,
  BoxingGlove,
  BowlFood,
  CaretDown,
  CastleTurret,
  CloudLightning,
  Coins,
  Compass,
  CookingPot,
  Crown,
  FirstAid,
  Fish,
  FlagBanner,
  Hammer,
  House,
  Lightning,
  Package,
  PottedPlant,
  ShieldStar,
  SlidersHorizontal,
  Skull,
  Scroll,
  Sparkle,
  Storefront,
  Sword,
  Tent,
  Target,
  TestTube,
  Toolbox,
  Trophy,
  UserCircle,
  Warehouse,
  type Icon,
} from "@phosphor-icons/react";
import { SURFACE_CARD } from "@/components/ui/surfaces";
import { useEscapeKey } from "@/lib/useEscapeKey";
import type { SettlementBuildingId } from "@/adventure/data/v2/settlement";
import { V2_UNEXPLORED } from "@/adventure/data/v2/coreLoopConfig";
import {
  GUILD_FACILITY_ICON_COLORS,
  GUILD_FACILITY_LABELS,
  availableGuildFacilityIds,
  type GuildFacilityId,
} from "./guild/guildFacilities";
import { useAdventureDashboard } from "./AdventureDashboardProvider";
import type {
  AdventureActivityView,
  AdventureDashboardSnapshot,
} from "./adventureDashboard";

// 메인 내비 — 가로 6탭(모험/전투/마을/생활/캐릭터/길드). 하위 메뉴가 있는 탭은 누르면
// 드롭다운으로 내려온다. 휴대폰 폭에서는 같은 탭을 화면 아래 고정 바(placement="bottom")로
// 보여 주고, 하위 메뉴는 바 위로 펼친다. 길드는 기존 길드 화면 + 준비된 기본 시설을 동적으로 노출한다.
// 색·활성 표기는 기존 탭바(highlight)와 동일한 인디고 언어. 드롭다운 항목은 각 탭 홈 카드와
// 같은 아이콘·색을 재사용해 일관·깔끔하게 보이도록 한다.

type SubItem = {
  label: string;
  href: string;
  activityHrefs?: readonly string[];
  Icon: Icon;
  color: string;
};
type TabDef = {
  key: string;
  label: string;
  href: string;
  /** 하단 메뉴 바에서 이름 위에 놓는 아이콘. */
  Icon: Icon;
  sub?: SubItem[];
};

// 하단 메뉴 바에만 나오는 홈 탭. PC에서는 상단바의 홈 아이콘이 같은 역할을 한다.
const HOME_TAB: TabDef = { key: "adventure", label: "홈", href: "/", Icon: House };

const GUILD_ROOT_ITEM: SubItem = {
  label: "길드",
  href: "/guild",
  Icon: ShieldStar,
  color: "text-indigo-600 dark:text-indigo-400",
};

const GUILD_RAID_ITEM: SubItem = {
  label: "토벌전",
  href: "/guild?tab=raid",
  Icon: Crown,
  color: "text-rose-600 dark:text-rose-400",
};

// 길드 메뉴 전용 아이콘·색. 다른 메인 드롭다운 항목과 아이콘을 공유하지 않으며,
// 시설끼리도 색이 겹치지 않아 작은 화면에서도 형태와 색으로 함께 구분된다.
const GUILD_FACILITY_VISUALS: Record<
  GuildFacilityId,
  Pick<SubItem, "Icon">
> = {
  guild_smithy: {
    Icon: Toolbox,
  },
  training_ground: {
    Icon: Target,
  },
  exploration_hq: {
    Icon: Binoculars,
  },
  alchemy_workshop: {
    Icon: TestTube,
  },
  dining_hall: {
    Icon: BowlFood,
  },
  trade_post: {
    Icon: Storefront,
  },
  guild_warehouse: {
    Icon: Warehouse,
  },
};

function guildFacilityMenuItem(id: GuildFacilityId): SubItem {
  return {
    label: GUILD_FACILITY_LABELS[id],
    href: `/guild?tab=facilities&facility=${id}`,
    color: GUILD_FACILITY_ICON_COLORS[id],
    ...GUILD_FACILITY_VISUALS[id],
  };
}

export function guildMenuItemsForViewer(
  viewerGuildId: number | null,
  facilityIds: readonly GuildFacilityId[] = [],
): SubItem[] {
  if (viewerGuildId == null) return [GUILD_ROOT_ITEM];
  return [
    GUILD_ROOT_ITEM,
    GUILD_RAID_ITEM,
    ...facilityIds.map(guildFacilityMenuItem),
  ];
}

export const TOWN_MENU_ITEMS = [
  { label: "모험가 협회", href: "/town/association", Icon: Buildings, color: "text-indigo-600" },
  { label: "치료소", href: "/town/healing", Icon: FirstAid, color: "text-rose-500" },
  { label: "은행", href: "/town/bank", Icon: Bank, color: "text-yellow-600" },
  { label: "통합 교환소", href: "/town/exchange", Icon: Storefront, color: "text-orange-600" },
  { label: "주화 상점", href: "/town/coin-shop", Icon: Coins, color: "text-amber-600" },
  { label: "대장간", href: "/town/smithy", Icon: Hammer, color: "text-amber-600" },
] satisfies SubItem[];

export const LIFE_MENU_ITEMS = [
  {
    label: "생활 지도",
    href: "/map",
    activityHrefs: ["/town/logging", "/town/mining"],
    Icon: Compass,
    color: "text-sky-600",
  },
  { label: "생활 의뢰·조합 작업장", href: "/town/life-workshop", Icon: Toolbox, color: "text-amber-600" },
  { label: "모험가 농장", href: "/town/farm", Icon: PottedPlant, color: "text-emerald-500" },
  { label: "낚시", href: "/town/fishing", Icon: Fish, color: "text-sky-500" },
  { label: "주방", href: "/town/kitchen", Icon: CookingPot, color: "text-amber-600" },
  { label: "생활 축제", href: "/town/festival", Icon: Tent, color: "text-rose-500" },
  { label: "행상", href: "/town/peddler", Icon: Package, color: "text-amber-600" },
] satisfies SubItem[];

function activityMenuText(
  activity: AdventureActivityView,
  menuLabel: string,
): string {
  return menuLabel.length === 0 || activity.title === menuLabel
    ? activity.detail
    : `${activity.title} · ${activity.detail}`;
}

export function menuActivityStateForHref(
  activities: readonly AdventureActivityView[],
  href: string,
  menuLabel: string,
  activityHrefs: readonly string[] = [],
): { text: string; actionable: boolean } | null {
  const matchingHrefs = new Set([href, ...activityHrefs]);
  const candidates = activities.filter(
    (activity) => activity.enabled && matchingHrefs.has(activity.href),
  );
  if (candidates.length === 0) return null;
  const actionable = candidates.filter(
    (activity) => activity.state === "actionable",
  );
  if (actionable.length > 0) {
    return {
      text: actionable
        .map((activity) => activityMenuText(activity, menuLabel))
        .join(" / "),
      actionable: true,
    };
  }
  const ranked = candidates
    .map((activity, index) => ({
      activity,
      index,
      priority:
        activity.state === "actionable"
          ? 0
          : activity.current != null && activity.target != null && activity.state !== "completed"
            ? 1
            : activity.readyAt != null && activity.state === "in_progress"
              ? 2
              : 3,
    }))
    .sort((a, b) => a.priority - b.priority || a.index - b.index);
  const activity = ranked[0]?.activity;
  return activity
    ? {
        text: activityMenuText(activity, menuLabel),
        actionable: false,
      }
    : null;
}

/** 메뉴 한 칸의 상태 글과 할 일 표시. 하단 메뉴 펼침과 메뉴 화면 타일이 같은 규칙을 쓴다. */
export function menuItemStatusForHref(
  snapshot:
    | Pick<AdventureDashboardSnapshot, "activities" | "notifications">
    | null
    | undefined,
  href: string,
  label: string,
  activityHrefs: readonly string[] = knownActivityHrefs(href),
): { text: string; actionable: boolean } | null {
  const state = menuActivityStateForHref(
    snapshot?.activities ?? [],
    href,
    label,
    activityHrefs,
  );
  if (!state) return null;
  return {
    text: state.text,
    actionable:
      state.actionable &&
      [href, ...activityHrefs].some(
        (path) => snapshot?.notifications.paths[path] === true,
      ),
  };
}

export function lifeMenuStateForHref(
  activities: readonly AdventureActivityView[],
  href: string,
): { text: string; actionable: boolean } | null {
  return menuActivityStateForHref(activities, href, "");
}

export function townMenuItemsForViewer(
  viewerGuildId: number | null,
  gameStateLoaded = true,
): SubItem[] {
  return gameStateLoaded && viewerGuildId == null
    ? TOWN_MENU_ITEMS
    : TOWN_MENU_ITEMS.filter((item) => item.href !== "/town/association");
}

export const CHARACTER_MENU_ITEMS = [
  { label: "내 정보", href: "/character/info", Icon: UserCircle, color: "text-amber-500" },
  { label: "인벤토리", href: "/character/inventory", Icon: Backpack, color: "text-emerald-600" },
  { label: "문장", href: "/character/emblems", Icon: Sparkle, color: "text-violet-500" },
  { label: "스킬", href: "/character/skills", Icon: Lightning, color: "text-violet-500" },
  ...(V2_UNEXPLORED
    ? [{ label: "룬", href: "/character/skill-secrets", Icon: Scroll, color: "text-violet-500" }]
    : []),
  {
    label: "전투 프리셋",
    href: "/character/presets",
    Icon: SlidersHorizontal,
    color: "text-emerald-500",
  },
  { label: "퀘스트", href: "/quests", Icon: Compass, color: "text-rose-400" },
  { label: "성장의 신전", href: "/character/shrine", Icon: Sparkle, color: "text-violet-400" },
  { label: "트로피 전시대", href: "/character/trophies", Icon: Trophy, color: "text-amber-600" },
  { label: "모험의 서", href: "/character/codex", Icon: BookOpen, color: "text-sky-500" },
  ...(V2_UNEXPLORED
    ? [{
        label: "개척 노드",
        href: "/character/unexplored",
        Icon: Binoculars,
        color: "text-cyan-600 dark:text-cyan-400",
      }]
    : []),
] satisfies SubItem[];

// 하위 항목·아이콘은 각 탭 홈(card 메뉴)에서 그대로 가져온 라우트/아이콘. 새 하위화면 추가 시 여기 한 줄.
const TABS: TabDef[] = [
  {
    key: "battle",
    Icon: Sword,
    label: "전투",
    href: "/battle",
    sub: [
      { label: "사냥터", href: "/battle/dungeon", Icon: Sword, color: "text-rose-500" },
      { label: "협동 보스", href: "/battle/coop", Icon: Skull, color: "text-rose-500" },
      { label: "아레나", href: "/battle/arena", Icon: Trophy, color: "text-amber-500" },
      { label: "대련장", href: "/battle/sparring", Icon: BoxingGlove, color: "text-sky-500" },
      { label: "숙련의 탑", href: "/battle/mastery-tower", Icon: CastleTurret, color: "text-emerald-500" },
      { label: "던전", href: "/battle/dungeons", activityHrefs: ["/battle/storm-expedition", "/battle/sanctuary", "/battle/deep-shop"], Icon: CloudLightning, color: "text-sky-500" },
    ],
  },
  {
    key: "town",
    Icon: Buildings,
    label: "마을",
    href: "/town",
    sub: TOWN_MENU_ITEMS,
  },
  {
    key: "life",
    Icon: PottedPlant,
    label: "생활",
    href: "/map",
    sub: LIFE_MENU_ITEMS,
  },
  {
    key: "character",
    Icon: UserCircle,
    label: "캐릭터",
    href: "/character",
    sub: CHARACTER_MENU_ITEMS,
  },
  { key: "guild", label: "길드", href: "/guild", Icon: FlagBanner, sub: [GUILD_ROOT_ITEM] },
];

/** 하단 메뉴 항목에 딸린 활동 경로(예: 던전 → 폭풍 원정·성소). 메뉴 화면 타일도 같은 묶음을 쓴다. */
function knownActivityHrefs(href: string): readonly string[] {
  for (const tab of TABS) {
    const item = tab.sub?.find((sub) => sub.href === href);
    if (item) return item.activityHrefs ?? [];
  }
  return [];
}

export function MainTabNav({
  activeKey,
  gameStateLoaded,
  onNavigate,
  viewerGuildId,
  placement = "top",
}: {
  /** top: 상단바 안의 PC용 탭. bottom: 휴대폰 폭의 화면 아래 고정 바. */
  placement?: "top" | "bottom";
  // 현재 활성 탭 key(경로 파생). TABS 에 없는 값(예: plaza)이면 아무 탭도 강조 안 함.
  activeKey: string;
  gameStateLoaded: boolean;
  onNavigate: (href: string) => void;
  viewerGuildId: number | null;
}) {
  const { snapshot } = useAdventureDashboard();
  // 열린 드롭다운 탭 key — 한 번에 하나만. null=닫힘.
  const [openKey, setOpenKey] = useState<string | null>(null);
  const activeButtonRef = useRef<HTMLButtonElement>(null);
  const [guildFacilityCache, setGuildFacilityCache] = useState<{
    guildId: number;
    ids: GuildFacilityId[];
  } | null>(null);
  const guildFacilityRequest = useRef<number | null>(null);
  useEscapeKey(() => setOpenKey(null));
  useEffect(() => {
    activeButtonRef.current?.scrollIntoView({
      behavior: "auto",
      block: "nearest",
      inline: "nearest",
    });
  }, [activeKey]);
  const close = () => setOpenKey(null);

  async function refreshGuildFacilities(guildId: number) {
    if (guildFacilityRequest.current === guildId) return;
    guildFacilityRequest.current = guildId;
    try {
      const res = await fetch("/api/v2/me/guild/info");
      if (!res.ok) return;
      const json = (await res.json()) as {
        settlementBuildings?: Partial<Record<SettlementBuildingId, number>>;
      };
      setGuildFacilityCache({
        guildId,
        ids: availableGuildFacilityIds(json.settlementBuildings),
      });
    } catch {
      // 조회 실패 시 기존 캐시(또는 길드 기본 항목)만 유지한다.
    } finally {
      if (guildFacilityRequest.current === guildId) {
        guildFacilityRequest.current = null;
      }
    }
  }

  const openTab = TABS.find((t) => t.key === openKey && t.sub);
  const cachedGuildFacilityIds =
    guildFacilityCache?.guildId === viewerGuildId
      ? guildFacilityCache.ids
      : [];
  const openSubItems =
    openTab?.key === "guild"
      ? guildMenuItemsForViewer(viewerGuildId, cachedGuildFacilityIds)
      : openTab?.key === "town"
        ? townMenuItemsForViewer(viewerGuildId, gameStateLoaded)
      : (openTab?.sub ?? []);

  const onTabPress = (t: TabDef, isOpen: boolean) => {
    if (t.sub) {
      const nextOpen = isOpen ? null : t.key;
      setOpenKey(nextOpen);
      if (nextOpen === "guild" && viewerGuildId != null) {
        void refreshGuildFacilities(viewerGuildId);
      }
    } else {
      close();
      onNavigate(t.href);
    }
  };

  const subItemButtons = openSubItems.map((s) => {
    const activityState = menuItemStatusForHref(
      snapshot,
      s.href,
      s.label,
      s.activityHrefs ?? [],
    );
    const itemHasActionable = activityState?.actionable === true;
    return (
      <button
        key={s.href}
        type="button"
        role="menuitem"
        onClick={() => {
          close();
          onNavigate(s.href);
        }}
        aria-label={`${s.label}${itemHasActionable ? ", 처리 가능한 항목 있음" : ""}`}
        className="relative flex h-14 items-center gap-2.5 rounded-lg bg-zinc-50 px-3 py-2.5 text-left transition-colors hover:bg-zinc-100 active:bg-zinc-200 md:h-auto md:min-h-9 md:gap-2 md:rounded-md md:px-2.5 md:py-1.5 dark:bg-zinc-950 dark:hover:bg-zinc-900 dark:active:bg-zinc-800"
      >
        <s.Icon
          size={20}
          weight="duotone"
          aria-hidden
          className={`shrink-0 ${s.color}`}
        />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium text-zinc-700 dark:text-zinc-200">
            {s.label}
          </span>
          {activityState && (
            <span
              className={`block truncate text-[0.6875rem] ${itemHasActionable ? "font-semibold text-orange-700 dark:text-orange-300" : "text-zinc-500 dark:text-zinc-400"}`}
            >
              {activityState.text}
            </span>
          )}
        </span>
        {itemHasActionable && (
          <span
            aria-hidden
            className="h-2 w-2 shrink-0 rounded-full bg-orange-500"
          />
        )}
      </button>
    );
  });

  if (placement === "bottom") {
    const bottomTabs = [HOME_TAB, ...TABS];
    return (
      <nav
        data-game-bottom-nav
        aria-label="메인 메뉴"
        // 닫혀 있을 때는 아래에서 올라오는 창과 채팅 버튼보다 아래, 펼쳐진 동안에는 그 위에 놓는다.
        className={`fixed inset-x-0 bottom-0 border-t border-zinc-200 bg-white pb-[var(--safe-area-bottom)] md:hidden dark:border-zinc-700 dark:bg-zinc-900 ${
          openTab ? "z-[65]" : "z-30"
        }`}
      >
        {openTab && (
          <div className="fixed inset-0" onClick={close} aria-hidden />
        )}
        {openTab && (
          <div
            key={openTab.key}
            role="menu"
            aria-label={`${openTab.label} 메뉴`}
            className={`${SURFACE_CARD} ui-dropdown-reveal absolute bottom-full left-0 right-0 mx-2 mb-2 grid max-h-[calc(100dvh-10rem)] grid-cols-2 gap-1 overflow-y-auto overscroll-contain p-2 sm:mx-6 sm:grid-cols-3`}
          >
            {subItemButtons}
          </div>
        )}
        <div className="relative grid grid-cols-6 px-1 sm:px-3">
          {bottomTabs.map((t) => {
            const isActive = t.key === activeKey;
            const hasSub = !!t.sub;
            const isOpen = openKey === t.key;
            const hasActionable =
              snapshot?.notifications.tabs[
                t.key as keyof typeof snapshot.notifications.tabs
              ] === true;
            return (
              <button
                key={t.key}
                type="button"
                aria-current={isActive ? "page" : undefined}
                aria-haspopup={hasSub ? "menu" : undefined}
                aria-expanded={hasSub ? isOpen : undefined}
                onClick={() => onTabPress(t, isOpen)}
                aria-label={`${t.label}${hasActionable ? ", 처리 가능한 항목 있음" : ""}`}
                className={`relative -mt-px flex min-h-14 min-w-0 flex-col items-center justify-center gap-0.5 border-t-2 px-0.5 py-1.5 text-xs font-semibold transition-colors ${
                  isActive
                    ? "border-selected-line text-selected"
                    : "border-transparent text-zinc-500 hover:text-selected-hover dark:text-zinc-400"
                } ${isOpen ? "bg-zinc-100 dark:bg-zinc-800" : ""}`}
              >
                <t.Icon
                  size={22}
                  weight={isActive || isOpen ? "fill" : "regular"}
                  aria-hidden
                />
                <span className="max-w-full truncate">{t.label}</span>
                {hasActionable && (
                  <span
                    aria-hidden
                    className="absolute right-[calc(50%-1.1rem)] top-1.5 h-2 w-2 rounded-full bg-orange-500 ring-2 ring-white dark:ring-zinc-900"
                  />
                )}
              </button>
            );
          })}
        </div>
      </nav>
    );
  }

  return (
    <nav
      className="relative hidden w-full md:col-start-2 md:row-start-1 md:block md:w-auto"
      aria-label="메인 메뉴"
    >
      {openTab && (
        <div className="fixed inset-0 z-40" onClick={close} aria-hidden />
      )}
      <div className="grid grid-cols-5 border-b border-zinc-200 px-1 sm:px-3 md:flex md:border-b-0 md:px-0 dark:border-zinc-800">
        {TABS.map((t) => {
          const isActive = t.key === activeKey;
          const hasSub = !!t.sub;
          const isOpen = openKey === t.key;
          const hasActionable = snapshot?.notifications.tabs[
            t.key as keyof typeof snapshot.notifications.tabs
          ] === true;
          return (
            <div key={t.key} className="contents md:relative">
              <button
                ref={isActive ? activeButtonRef : undefined}
                type="button"
                aria-haspopup={hasSub ? "menu" : undefined}
                aria-expanded={hasSub ? isOpen : undefined}
                onClick={() => onTabPress(t, isOpen)}
                aria-label={`${t.label}${hasActionable ? ", 처리 가능한 항목 있음" : ""}`}
                className={`relative -mb-px flex min-h-11 min-w-0 items-center justify-center gap-0.5 whitespace-nowrap border-b-2 px-0.5 py-2 text-sm font-semibold transition-colors sm:gap-1 sm:px-2 md:min-h-16 md:px-3.5 md:text-base md:font-bold ${
                  isActive
                    ? "border-selected-line text-selected"
                    : "border-transparent text-zinc-500 hover:text-selected-hover dark:text-zinc-400"
                }`}
              >
                {t.label}
                {hasActionable && (
                  <span
                    aria-hidden
                    className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-orange-500 ring-2 ring-white md:right-2 md:top-2 dark:ring-zinc-950"
                  />
                )}
                {hasSub && (
                  <CaretDown
                    size={10}
                    weight="bold"
                    className={`transition-transform ${isOpen ? "rotate-180" : ""}`}
                  />
                )}
              </button>

              {isOpen && openTab && (
                <div
                  key={openTab.key}
                  role="menu"
                  aria-label={`${openTab.label} 메뉴`}
                  className={`${SURFACE_CARD} ui-dropdown-reveal absolute left-0 right-0 top-full z-50 mx-2 mt-2 grid max-h-[calc(100dvh-10rem)] grid-cols-2 gap-1 overflow-y-auto overscroll-contain p-2 sm:mx-6 sm:grid-cols-3 md:left-1/2 md:right-auto md:mx-0 md:w-64 md:-translate-x-1/2 md:grid-cols-1 md:gap-0.5 md:p-1.5`}
                >
                  {subItemButtons}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </nav>
  );
}
