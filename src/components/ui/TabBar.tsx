"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";

type TabSize = "sm" | "md" | "lg";
type TabBadgeVariant = "solid" | "subtle" | "alert";
// underline: 기존 밑줄 탭(v1 전반). highlight: nav 바 레일은 유지하고 호버/선택 시 글자 색만 인디고로(v2 게임 탭).
type TabVariant = "underline" | "highlight";

const SIZE: Record<TabSize, string> = {
  sm: "min-h-10 sm:min-h-0 px-3 py-2 text-sm font-medium",
  md: "min-h-10 sm:min-h-0 px-4 py-2 text-base font-semibold",
  lg: "min-h-10 sm:min-h-0 px-5 py-2.5 text-lg font-semibold",
};

const CONTAINER: Record<TabVariant, string> = {
  underline: "flex gap-1 border-b border-zinc-200 dark:border-zinc-800",
  highlight: "flex gap-1 border-b border-zinc-200 dark:border-zinc-800",
};

const TAB_BASE: Record<TabVariant, string> = {
  underline: "-mb-px border-b-2",
  highlight: "-mb-px border-b-2",
};

const TAB_STATE: Record<TabVariant, { active: string; inactive: string }> = {
  underline: {
    active: "border-selected-line text-selected",
    inactive:
      "border-transparent text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100",
  },
  // 박스(테두리·배경) 없이 글자 색만 — 선택·호버는 화면 스타일의 선택 색(--ui-selected*), 기본은 중립 회색.
  highlight: {
    active: "border-selected-line text-selected",
    inactive:
      "border-transparent text-zinc-600 hover:text-selected-hover dark:text-zinc-400",
  },
};

const BADGE_VARIANT: Record<TabBadgeVariant, string> = {
  solid: "bg-amber-500 text-white shadow-sm",
  subtle:
    "border border-zinc-300 bg-zinc-100 text-zinc-700 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-100",
  alert: "bg-rose-500 text-white shadow-sm",
};

export type TabBarProps<K extends string> = {
  tabs: ReadonlyArray<{
    key: K;
    label: string;
    icon?: ReactNode;
    badge?: string | number;
    badgeLabel?: string;
    /** 숫자 없이 "새 것이 있음"만 알리는 작은 점. 탭이 많아 배지를 넣을 자리가 없을 때 쓴다. */
    dot?: boolean;
    dotLabel?: string;
  }>;
  active: K;
  onChange: (next: K) => void;
  ariaLabel: string;
  size?: TabSize;
  variant?: TabVariant;
  badgeVariant?: TabBadgeVariant;
  className?: string;
  // 탭이 많아 화면을 넘칠 때 줄바꿈 대신 가로 스크롤. 모바일에서 7+ 탭이 세로로 깨지는 걸 방지.
  scrollable?: boolean;
  // 탭을 화면 폭에 나눠 놓아 한 줄에 다 보이게 한다(옆 여백을 줄인다). 그래도 넘치면 scrollable 이 받는다.
  fit?: boolean;
  // PC(1024px 이상) 좁은 칸(TwoPane 왼쪽 등)에서는 가로로 넘기는 대신 이 열 수의 격자로 놓는다.
  desktopColumns?: 2 | 3 | 4;
};

const DESKTOP_COLUMNS: Record<2 | 3 | 4, string> = {
  2: "lg:grid lg:grid-cols-2 lg:overflow-visible",
  3: "lg:grid lg:grid-cols-3 lg:overflow-visible",
  4: "lg:grid lg:grid-cols-4 lg:overflow-visible",
};

export function TabBar<K extends string>({
  tabs,
  active,
  onChange,
  ariaLabel,
  size = "sm",
  variant = "underline",
  badgeVariant = "solid",
  className,
  scrollable = false,
  fit = false,
  desktopColumns,
}: TabBarProps<K>) {
  const navRef = useRef<HTMLElement>(null);
  // 가로 스크롤 시 좌/우 끝 도달 여부 — 안 닿은(=넘치는) 쪽 가장자리를 페이드해 "더 있음"을 알린다.
  // scrollbar 를 숨겨(no-scrollbar) 잘린 탭이 마지막처럼 보이던 문제(예: 6번째 "광장")를 해소.
  const [edges, setEdges] = useState({ left: false, right: false });

  const updateEdges = useCallback(() => {
    const el = navRef.current;
    if (!el) return;
    const maxScroll = el.scrollWidth - el.clientWidth;
    const left = el.scrollLeft > 1;
    const right = el.scrollLeft < maxScroll - 1;
    setEdges((prev) =>
      prev.left === left && prev.right === right ? prev : { left, right },
    );
  }, []);

  useEffect(() => {
    if (!scrollable) return;
    const el = navRef.current;
    if (!el) return;
    updateEdges();
    el.addEventListener("scroll", updateEdges, { passive: true });
    window.addEventListener("resize", updateEdges);
    return () => {
      el.removeEventListener("scroll", updateEdges);
      window.removeEventListener("resize", updateEdges);
    };
  }, [scrollable, updateEdges, tabs.length]);

  const cls = [
    fit ? CONTAINER[variant].replace("gap-1", "gap-0") : CONTAINER[variant],
    scrollable
      ? "no-scrollbar w-full min-w-0 max-w-full flex-nowrap overflow-x-auto"
      : "",
    desktopColumns ? DESKTOP_COLUMNS[desktopColumns] : "",
    className,
  ]
    .filter(Boolean)
    .join(" ");

  // 가장자리 페이드 마스크 — 넘치는 쪽만 흐린다. 둘 다 끝이면(안 넘침) 마스크 없음(데스크톱 등).
  const fadeStyle: CSSProperties = {};
  if (scrollable && (edges.left || edges.right)) {
    const leftStops = edges.left ? "transparent 0, black 24px" : "black 0, black 24px";
    const rightStops = edges.right
      ? "black calc(100% - 24px), transparent 100%"
      : "black calc(100% - 24px), black 100%";
    const mask = `linear-gradient(to right, ${leftStops}, ${rightStops})`;
    fadeStyle.maskImage = mask;
    fadeStyle.WebkitMaskImage = mask;
  }

  return (
    <nav
      ref={navRef}
      role="tablist"
      aria-label={ariaLabel}
      className={cls}
      style={fadeStyle}
    >
      {tabs.map((t) => {
        const selected = active === t.key;
        const state = TAB_STATE[variant];
        return (
          <button
            key={t.key}
            role="tab"
            aria-selected={selected}
            type="button"
            onClick={() => onChange(t.key)}
            className={`shrink-0 whitespace-nowrap ${fit ? "flex-1 !px-1 min-w-8 text-center" : ""} ${desktopColumns ? "lg:text-center" : ""} ${TAB_BASE[variant]} ${SIZE[size]} transition-colors ${
              selected ? state.active : state.inactive
            }`}
          >
            <span className="inline-flex items-center gap-1.5">
              {t.icon && (
                <span aria-hidden className="inline-flex shrink-0">
                  {t.icon}
                </span>
              )}
              <span className={t.dot ? "relative" : undefined}>
                {t.label}
                {t.dot && (
                  <span
                    role="img"
                    aria-label={t.dotLabel ?? "새 항목 있음"}
                    className="absolute -right-1.5 -top-0.5 size-1.5 rounded-full bg-rose-500"
                  />
                )}
              </span>
              {t.badge != null && (
                <span
                  aria-label={t.badgeLabel}
                  className={`inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[10px] font-bold leading-none ${BADGE_VARIANT[badgeVariant]}`}
                >
                  {t.badge}
                </span>
              )}
            </span>
          </button>
        );
      })}
    </nav>
  );
}
