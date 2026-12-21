"use client";

import { useEffect, useState } from "react";
import { santaRaidPhase, type SantaRaidState } from "@/adventure/data/v2/santaRaid";
import { kstDayKey } from "@/lib/kst";

const MAX_AGE_MS = 5 * 60 * 1000;
const CHECK_INTERVAL_MS = 60 * 1000;
let cachedState: SantaRaidState | null = null;
let lastFetchedAt = 0;
let revision = 0;
let pendingRequest: Promise<void> | null = null;
const listeners = new Set<(pending: boolean) => void>();

function isPending(): boolean {
  return (
    cachedState !== null &&
    santaRaidPhase(Date.now()) === "active" &&
    // 날짜가 바뀌면 다시 받아 올 때까지는 남은 횟수를 믿지 않는다.
    kstDayKey(new Date(lastFetchedAt)) === kstDayKey() &&
    cachedState.raid.attacksRemaining > 0
  );
}

function notify() {
  const pending = isPending();
  listeners.forEach((listener) => listener(pending));
}

export function setSantaRaidReminder(state: SantaRaidState) {
  cachedState = state;
  lastFetchedAt = Date.now();
  revision += 1;
  notify();
}

async function refresh(): Promise<void> {
  // 종료 시각의 요청이 실패해도 표시는 화면에서 먼저 끈다.
  notify();
  if (santaRaidPhase(Date.now()) !== "active") return;
  if (
    cachedState &&
    Date.now() - lastFetchedAt < MAX_AGE_MS &&
    kstDayKey(new Date(lastFetchedAt)) === kstDayKey()
  ) {
    return;
  }
  if (pendingRequest) return pendingRequest;
  const requestedRevision = revision;
  pendingRequest = (async () => {
    try {
      const response = await fetch("/api/v2/events/santa-raid", { cache: "no-store" });
      const state = (await response.json()) as SantaRaidState;
      if (response.ok && state?.ok && state.raid && requestedRevision === revision) {
        setSantaRaidReminder(state);
      }
    } catch {
      // 마지막으로 받은 상태를 두고, 화면이 보이는 동안 다시 시도한다.
    } finally {
      pendingRequest = null;
    }
  })();
  return pendingRequest;
}

/** 오늘 가짜 산타를 공격할 기회가 남았는지 메뉴와 이벤트 탭이 같이 쓴다. */
export function useSantaRaidReminder(): boolean {
  const [pending, setPending] = useState(isPending);
  useEffect(() => {
    listeners.add(setPending);
    const check = () => {
      if (document.visibilityState !== "hidden") void refresh();
    };
    check();
    const interval = window.setInterval(check, CHECK_INTERVAL_MS);
    document.addEventListener("visibilitychange", check);
    window.addEventListener("focus", check);
    return () => {
      listeners.delete(setPending);
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("focus", check);
    };
  }, []);
  return pending;
}
