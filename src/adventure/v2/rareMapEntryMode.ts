import { useEffect, useState } from "react";

/**
 * 사냥 화면의 희귀 탐사 단추를 눌렀을 때의 동작.
 * direct = 가장 먼저 끝나는 지도로 바로 입장, list = 지도 목록을 펼쳐 고른다.
 */
export type RareMapEntryMode = "direct" | "list";

// 사냥 횟수와 같은 방식으로 이 기기에만 저장한다(전투 설정의 화면 동작 선택).
export const RARE_MAP_ENTRY_MODE_STORAGE_KEY = "v2-rare-map-entry-mode.v1";

export function normalizeRareMapEntryMode(value: unknown): RareMapEntryMode {
  return value === "list" ? "list" : "direct";
}

export function loadRareMapEntryMode(): RareMapEntryMode {
  if (typeof window === "undefined") return "direct";
  try {
    return normalizeRareMapEntryMode(
      localStorage.getItem(RARE_MAP_ENTRY_MODE_STORAGE_KEY),
    );
  } catch {
    return "direct";
  }
}

export function saveRareMapEntryMode(mode: RareMapEntryMode): void {
  try {
    localStorage.setItem(RARE_MAP_ENTRY_MODE_STORAGE_KEY, mode);
  } catch {}
}

/** 저장된 단추 동작과, 고르는 즉시 저장하는 변경 함수. */
export function useRareMapEntryMode(): [
  RareMapEntryMode,
  (mode: RareMapEntryMode) => void,
] {
  const [mode, setMode] = useState<RareMapEntryMode>("direct");
  // 서버 렌더와 어긋나지 않게 기본값으로 그린 뒤 저장값을 적용한다(사냥 횟수와 같은 방식).
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMode(loadRareMapEntryMode());
  }, []);
  return [
    mode,
    (next) => {
      setMode(next);
      saveRareMapEntryMode(next);
    },
  ];
}
