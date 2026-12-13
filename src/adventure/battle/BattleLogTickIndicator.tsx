"use client";

import { useEffect, useState, type RefObject } from "react";
import { SURFACE_CARD } from "@/components/ui/surfaces";

export type BattleLogTickGroupPosition = {
  tick: number;
  top: number;
  bottom: number;
};

function topVisibleGroup<T extends BattleLogTickGroupPosition>(
  groups: T[],
  viewportTop: number,
  viewportBottom: number,
): T | null {
  if (groups.length === 0) return null;
  const visible = groups.find(
    (group) => group.bottom > viewportTop && group.top < viewportBottom,
  );
  return (
    visible ??
    (groups[0].top >= viewportBottom ? groups[0] : groups[groups.length - 1])
  );
}

function clampTick(tick: number, maxTick: number): number {
  return Math.min(maxTick, Math.max(0, Math.round(tick)));
}

export function currentBattleLogTickForViewport(
  groups: BattleLogTickGroupPosition[],
  viewportTop: number,
  viewportBottom: number,
  maxTick: number,
): number | null {
  const selected = topVisibleGroup(groups, viewportTop, viewportBottom);
  return selected ? clampTick(selected.tick, maxTick) : null;
}

/**
 * 한 묶음(400틱 구간) 안에서 화면 상단에 걸친 줄의 틱.
 * 묶음의 첫 틱만 쓰면 긴 묶음을 읽는 동안 표시가 멈춰 보인다.
 */
export function battleLogTickWithinGroup(
  rows: BattleLogTickGroupPosition[],
  viewportTop: number,
  groupTick: number,
): number {
  if (rows.length === 0) return groupTick;
  const topRow = rows.find((row) => row.bottom > viewportTop);
  return (topRow ?? rows[rows.length - 1]).tick;
}

type TickElementPosition = BattleLogTickGroupPosition & {
  element: HTMLElement;
};

function tickElementPositions(
  root: HTMLElement,
  selector: string,
  readTick: (element: HTMLElement) => string | undefined,
): TickElementPosition[] {
  return Array.from(root.querySelectorAll<HTMLElement>(selector)).flatMap(
    (element) => {
      const tick = Number(readTick(element));
      if (!Number.isFinite(tick)) return [];
      const rect = element.getBoundingClientRect();
      return [{ element, tick, top: rect.top, bottom: rect.bottom }];
    },
  );
}

function currentTickInViewport(
  viewport: HTMLElement,
  viewportTop: number,
  viewportBottom: number,
): number | null {
  const group = topVisibleGroup(
    tickElementPositions(
      viewport,
      "[data-battle-log-group-tick]",
      (element) => element.dataset.battleLogGroupTick,
    ),
    viewportTop,
    viewportBottom,
  );
  if (!group) return null;
  // 줄 위치는 화면에 걸친 묶음 하나에서만 읽는다(로그 전체를 매번 재지 않는다).
  const rows = tickElementPositions(
    group.element,
    "[data-battle-log-item-tick]",
    (element) => element.dataset.battleLogItemTick,
  );
  return clampTick(
    battleLogTickWithinGroup(rows, viewportTop, group.tick),
    Number.POSITIVE_INFINITY,
  );
}

function overlayScrollContainer(viewport: HTMLElement): HTMLElement | null {
  return viewport.closest<HTMLElement>(
    '[data-battle-log-scroll-container="true"]',
  );
}

function viewportBounds(overlay: HTMLElement | null): {
  top: number;
  bottom: number;
} {
  if (overlay) {
    const rect = overlay.getBoundingClientRect();
    return { top: rect.top, bottom: rect.bottom };
  }
  return { top: 0, bottom: window.innerHeight };
}

export function useBattleLogCurrentTick(
  viewportRef: RefObject<HTMLDivElement | null>,
  initialTick: number | null,
  enabled: boolean,
  updateKey: unknown,
): number | null {
  const [currentTick, setCurrentTick] = useState(initialTick);

  useEffect(() => {
    if (!enabled) return;
    const viewport = viewportRef.current;
    if (!viewport) return;
    const nodes = Array.from(
      viewport.querySelectorAll<HTMLElement>("[data-battle-log-group-tick]"),
    );
    if (nodes.length === 0) return;

    const overlay = overlayScrollContainer(viewport);
    let animationFrame: number | null = null;

    const update = () => {
      animationFrame = null;
      const bounds = viewportBounds(overlay);
      const nextTick = currentTickInViewport(
        viewport,
        bounds.top,
        bounds.bottom,
      );
      if (nextTick != null) {
        setCurrentTick((previous) =>
          previous === nextTick ? previous : nextTick,
        );
      }
    };
    const scheduleUpdate = () => {
      if (animationFrame == null) {
        animationFrame = window.requestAnimationFrame(update);
      }
    };

    update();
    // 관찰 API는 묶음이 화면 경계를 넘을 때만 알려 준다. 묶음 하나가 화면보다 길면
    // 그 안에서는 값이 멈추므로, 스크롤 자체도 항상 듣는다.
    let observer: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== "undefined") {
      observer = new IntersectionObserver(scheduleUpdate, {
        root: overlay,
      });
      for (const node of nodes) observer.observe(node);
    }
    // 캡처 단계로 들어 창 스크롤과 안쪽 스크롤 영역(전체 화면 로그) 모두 받는다.
    window.addEventListener("scroll", scheduleUpdate, {
      passive: true,
      capture: true,
    });
    window.addEventListener("resize", scheduleUpdate);

    return () => {
      observer?.disconnect();
      window.removeEventListener("scroll", scheduleUpdate, { capture: true });
      window.removeEventListener("resize", scheduleUpdate);
      if (animationFrame != null) window.cancelAnimationFrame(animationFrame);
    };
  }, [enabled, updateKey, viewportRef]);

  return enabled ? currentTick : null;
}

export function BattleLogTickIndicator({
  currentTick,
  maxTick,
  compact = false,
}: {
  currentTick: number;
  maxTick: number;
  compact?: boolean;
}) {
  const clampedCurrentTick = Math.min(
    maxTick,
    Math.max(0, Math.round(currentTick)),
  );
  const value = `${clampedCurrentTick.toLocaleString("ko-KR")} / ${maxTick.toLocaleString("ko-KR")}틱`;
  if (compact) {
    return (
      <div
        data-battle-log-tick-indicator="compact"
        aria-live="polite"
        className={`${SURFACE_CARD} inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs text-zinc-600 dark:text-zinc-300`}
      >
        <span className="font-medium">현재 시간대</span>
        <strong className="tabular-nums text-zinc-900 dark:text-zinc-100">
          {value}
        </strong>
      </div>
    );
  }

  return (
    <div
      data-battle-log-tick-indicator="full"
      aria-live="polite"
      className={`${SURFACE_CARD} px-3 py-2.5`}
    >
      <div className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
        현재 시간대
      </div>
      <div className="mt-0.5 whitespace-nowrap text-sm font-semibold tabular-nums text-zinc-900 dark:text-zinc-100">
        {value}
      </div>
    </div>
  );
}
