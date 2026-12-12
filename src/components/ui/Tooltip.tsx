"use client";

import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";

// 마우스 오버(데스크톱) + 탭(모바일)으로 짧은 설명을 띄우는 경량 툴팁.
// 트리거 자체가 버튼이라 키보드 포커스도 동작. 바깥 포인터다운·Esc 로 닫힘.
// 설명창은 body 바로 아래에 화면 기준(fixed)으로 띄운다. 캐릭터 카드처럼 넘치는 부분을
// 숨기는 상자 안에 있어도 잘리지 않는다(트로피 전시대 설명 잘림). align·placement 는
// 바라는 위치이고, 화면 밖으로 나가면 위아래를 뒤집거나 가로로 안쪽에 밀어 넣는다.

type Align = "start" | "center" | "end";
type Placement = "top" | "bottom";
type TooltipSize = "compact" | "wide";

const TOOLTIP_GAP = 6;
const VIEWPORT_EDGE = 8;

type TooltipPosition = { top: number; left: number; placement: Placement };

function placeTooltip(
  anchor: DOMRect,
  tip: { width: number; height: number },
  align: Align,
  placement: Placement,
): TooltipPosition {
  const viewportWidth = window.innerWidth;
  const viewportHeight = window.innerHeight;
  const preferredLeft =
    align === "start"
      ? anchor.left
      : align === "end"
        ? anchor.right - tip.width
        : anchor.left + anchor.width / 2 - tip.width / 2;
  const left = Math.min(
    Math.max(preferredLeft, VIEWPORT_EDGE),
    Math.max(VIEWPORT_EDGE, viewportWidth - VIEWPORT_EDGE - tip.width),
  );
  const below = anchor.bottom + TOOLTIP_GAP;
  const above = anchor.top - TOOLTIP_GAP - tip.height;
  const fitsBelow = below + tip.height <= viewportHeight - VIEWPORT_EDGE;
  const fitsAbove = above >= VIEWPORT_EDGE;
  const side: Placement =
    placement === "bottom"
      ? !fitsBelow && fitsAbove
        ? "top"
        : "bottom"
      : !fitsAbove && fitsBelow
        ? "bottom"
        : "top";
  return { left, top: side === "bottom" ? below : above, placement: side };
}

export function Tooltip({
  content,
  align = "center",
  placement = "top",
  size = "compact",
  triggerClassName,
  className,
  children,
}: {
  /** 툴팁 본문. */
  content: ReactNode;
  /** 트리거 기준 가로 정렬. 화면 가장자리를 넘으면 안쪽으로 밀어 넣는다. */
  align?: Align;
  /** 트리거 위/아래. 그쪽 화면 공간이 모자라면 반대쪽에 띄운다. */
  placement?: Placement;
  /** 긴 규칙 안내는 wide 로 표시해 세로로 지나치게 길어지지 않게 한다. */
  size?: TooltipSize;
  /** 트리거 버튼 클래스(셀 모양 그대로 넘겨받음). */
  triggerClassName?: string;
  /** 외곽 래퍼 클래스 — 여백(mt 등) 전달용. */
  className?: string;
  /** 트리거 내부(셀 내용). */
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<TooltipPosition | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const id = useId();

  useEffect(() => {
    if (!open) return;
    // 바깥을 탭/클릭하면 닫기 (모바일 탭 토글 후 다른 곳 눌렀을 때).
    const onDocPointer = (e: PointerEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onDocPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDocPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const updatePosition = useCallback(() => {
    const anchor = wrapRef.current;
    const tip = tipRef.current;
    if (!anchor || !tip) return;
    const tipBox = tip.getBoundingClientRect();
    setPosition(
      placeTooltip(
        anchor.getBoundingClientRect(),
        { width: tipBox.width, height: tipBox.height },
        align,
        placement,
      ),
    );
  }, [align, placement]);

  // 그리기 전에 크기를 재서 자리를 잡는다. 열린 동안 스크롤·창 크기 변화를 따라간다.
  // 다시 열 때 남아 있는 옛 자리는 화면에 그려지기 전에 이 측정으로 바뀐다.
  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
    window.addEventListener("scroll", updatePosition, true);
    window.addEventListener("resize", updatePosition);
    return () => {
      window.removeEventListener("scroll", updatePosition, true);
      window.removeEventListener("resize", updatePosition);
    };
  }, [open, updatePosition]);

  const sizeClass =
    size === "wide"
      ? "w-80 max-w-[calc(100vw-2rem)]"
      : "w-44 max-w-[60vw]";

  return (
    <div
      ref={wrapRef}
      data-tooltip-anchor=""
      className={`relative ${className ?? ""}`}
      // 마우스만 올려서 연다. 터치는 누르는 순간 브라우저가 마우스 진입 이벤트를 먼저 흉내 내서,
      // 그것으로 열면 이어지는 클릭 토글이 바로 닫아 버린다(휴대폰에서 첫 탭에 안 열림).
      onPointerEnter={(e) => {
        if (e.pointerType === "mouse") setOpen(true);
      }}
      onPointerLeave={(e) => {
        if (e.pointerType === "mouse") setOpen(false);
      }}
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-describedby={open ? id : undefined}
        className={triggerClassName}
      >
        {children}
      </button>
      {open &&
        createPortal(
          <div
            ref={tipRef}
            id={id}
            role="tooltip"
            data-placement={position?.placement ?? placement}
            style={{
              position: "fixed",
              top: position?.top ?? 0,
              left: position?.left ?? 0,
              visibility: position ? "visible" : "hidden",
            }}
            className={`${position ? "ui-tooltip-reveal" : ""} pointer-events-none z-[150] ${sizeClass} whitespace-normal break-keep rounded-md border border-zinc-200 bg-white px-2.5 py-1.5 text-left text-[11px] font-normal leading-relaxed text-zinc-600 shadow-lg dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300`}
          >
            {content}
          </div>,
          document.body,
        )}
    </div>
  );
}
