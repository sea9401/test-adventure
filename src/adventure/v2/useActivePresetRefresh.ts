"use client";

import { useCallback, useEffect, useRef } from "react";
import type { ActivePresetStatus } from "@/adventure/data/v2/activePreset";

export const ACTIVE_PRESET_URL = "/api/v2/me/active-preset";
/** 스킬·패턴·장비·프리셋을 바꾼 화면이 보내는 신호. 상단 바의 프리셋 이름을 다시 맞춘다. */
export const LOADOUT_CHANGED_EVENT = "v2:loadout-changed";

/** 세팅이나 프리셋을 바꾸는 요청이 끝난 뒤 부른다. 전체 게임 상태를 다시 불러오는 곳에서는 부르지 않아도 된다. */
export function notifyLoadoutChanged(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(LOADOUT_CHANGED_EVENT));
}

export function isActivePresetStatus(value: unknown): value is ActivePresetStatus {
  if (!value || typeof value !== "object") return false;
  const status = value as Partial<ActivePresetStatus>;
  return (
    (status.name === null || typeof status.name === "string") &&
    typeof status.hasPresets === "boolean"
  );
}

/**
 * 지금 세팅과 맞는 프리셋을 가볍게 다시 묻는다. 처음 열 때와 화면을 옮길 때, 세팅을 바꿨다는
 * 신호를 받을 때(몰려 오면 한 번) 묻고, 성공한 답만 onStatus로 넘긴다.
 * 신호를 보내지 않는 경로(전직·스킬 학습 등)로 세팅이 바뀌어도 다음 화면 이동에서 맞춰진다.
 */
export function useActivePresetRefresh(
  pathname: string,
  onStatus: (status: ActivePresetStatus) => void,
  debounceMs = 300,
): void {
  const onStatusRef = useRef(onStatus);
  useEffect(() => {
    onStatusRef.current = onStatus;
  }, [onStatus]);
  // 마지막에 보낸 조회만 반영한다. 먼저 보낸 조회가 늦게 오면 예전 세팅일 수 있다.
  const requestSeq = useRef(0);

  const load = useCallback(async () => {
    const seq = ++requestSeq.current;
    try {
      const response = await fetch(ACTIVE_PRESET_URL, { cache: "no-store" });
      const json = (await response.json().catch(() => null)) as
        | { ok?: unknown; activePreset?: unknown }
        | null;
      if (seq !== requestSeq.current || !response.ok || json?.ok !== true) return;
      if (isActivePresetStatus(json.activePreset)) onStatusRef.current(json.activePreset);
    } catch {
      // 다음 화면 이동이나 신호 때 다시 묻는다.
    }
  }, []);

  useEffect(() => {
    void load();
  }, [pathname, load]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onChanged = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => void load(), debounceMs);
    };
    window.addEventListener(LOADOUT_CHANGED_EVENT, onChanged);
    return () => {
      window.removeEventListener(LOADOUT_CHANGED_EVENT, onChanged);
      if (timer) clearTimeout(timer);
    };
  }, [load, debounceMs]);
}
