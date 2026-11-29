"use client";

import { useEffect, useState } from "react";
import { bingoPhase } from "@/adventure/data/v2/christmasBingo";

// 상단 메뉴가 항상 떠 있으므로 이 조회가 과제 집계도 겸한다(서버가 조회 때 집계).
const REFRESH_INTERVAL_MS = 5 * 60 * 1000;
const STATUS_MAX_AGE_MS = 60 * 1000;

let cachedPending: number | null = null;
let lastFetchedAt = 0;
let pendingRequest: Promise<void> | null = null;
const listeners = new Set<(pending: number) => void>();

/** 빙고 화면이 받은 최신 상태를 알림에 바로 반영한다. */
export function setChristmasBingoReminder(pending: number) {
  cachedPending = Math.max(0, Math.floor(pending));
  lastFetchedAt = Date.now();
  listeners.forEach((listener) => listener(cachedPending ?? 0));
}

async function refreshChristmasBingoReminder(force = false): Promise<void> {
  if (bingoPhase(Date.now()) === "ended") {
    if (cachedPending !== 0) setChristmasBingoReminder(0);
    return;
  }
  if (
    !force &&
    cachedPending !== null &&
    Date.now() - lastFetchedAt < STATUS_MAX_AGE_MS
  ) {
    return;
  }
  if (pendingRequest) return pendingRequest;

  pendingRequest = (async () => {
    try {
      const response = await fetch("/api/v2/events/christmas-bingo", {
        cache: "no-store",
      });
      const data = (await response.json().catch(() => null)) as {
        ok?: boolean;
        pending?: number;
      } | null;
      if (response.ok && data?.ok && typeof data.pending === "number") {
        setChristmasBingoReminder(data.pending);
      }
    } catch {
      // 일시적인 네트워크 오류는 다음 주기나 화면 복귀 때 다시 확인한다.
    } finally {
      pendingRequest = null;
    }
  })();

  return pendingRequest;
}

/** 받을 보상이 있는 버튼의 수. 이벤트가 끝나면 0이고 조회하지 않는다. */
export function useChristmasBingoReminder(): number {
  const [pending, setPending] = useState(cachedPending ?? 0);

  useEffect(() => {
    if (bingoPhase(Date.now()) === "ended") return;
    listeners.add(setPending);
    void refreshChristmasBingoReminder();

    const refreshIfVisible = () => {
      if (document.visibilityState !== "visible") return;
      void refreshChristmasBingoReminder();
    };
    const intervalId = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void refreshChristmasBingoReminder(true);
      }
    }, REFRESH_INTERVAL_MS);
    document.addEventListener("visibilitychange", refreshIfVisible);
    return () => {
      listeners.delete(setPending);
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", refreshIfVisible);
    };
  }, []);

  return pending;
}
