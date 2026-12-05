"use client";

import { useEffect } from "react";
import {
  isFishingPointerKind,
  parseFishingPressSample,
  type FishingPointerKind,
  type FishingPressSample,
} from "./fishingPressSample";

type PressEventLike = {
  type?: string;
  timeStamp?: number;
  pointerType?: string;
  clientX?: number;
  clientY?: number;
  detail?: number;
};

type PressEventCarrier = PressEventLike & {
  nativeEvent?: PressEventLike | null;
};

let lastPointerDown: { at: number; kind: FishingPointerKind | null } | null = null;

export function notePointerDown(event: PressEventLike): void {
  if (typeof event.timeStamp !== "number") return;
  lastPointerDown = {
    at: event.timeStamp,
    kind: isFishingPointerKind(event.pointerType) ? event.pointerType : null,
  };
}

export function resetPressTrackingForTests(): void {
  lastPointerDown = null;
}

// 화면 어디서든 누름이 시작된 시각을 적어 둔다. 눌림이 끝난 입력(click)과 짝지어
// 누르고 있던 시간을 잰다.
export function usePressTracking(): void {
  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => notePointerDown(event);
    window.addEventListener("pointerdown", onPointerDown, true);
    return () => window.removeEventListener("pointerdown", onPointerDown, true);
  }, []);
}

export function pressSampleOf(
  event: PressEventCarrier | null | undefined,
): FishingPressSample | undefined {
  if (!event) return undefined;
  const native = event.nativeEvent ?? event;
  if (typeof native.type === "string" && native.type.startsWith("key")) {
    return { kind: "key" };
  }
  // 누름 시각은 바로 이어진 입력 하나에만 쓴다.
  const down = lastPointerDown;
  lastPointerDown = null;
  const kind = isFishingPointerKind(native.pointerType)
    ? native.pointerType
    : (down?.kind ?? (native.detail === 0 ? "key" : "mouse"));
  return parseFishingPressSample({
    kind,
    x: native.clientX,
    y: native.clientY,
    holdMs:
      down && typeof native.timeStamp === "number"
        ? native.timeStamp - down.at
        : undefined,
  });
}
