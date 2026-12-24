const SKIP_INSPECTION_STORAGE_KEY = "guild-workshop.skip-inspection.v1";

/** 명장 제작에서 최종 검수를 건너뛸지. 이 기기의 모든 명장 제작에 적용한다. */
export function loadSkipInspection(): boolean {
  try {
    return window.localStorage.getItem(SKIP_INSPECTION_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

export function storeSkipInspection(skip: boolean): void {
  try {
    if (skip) window.localStorage.setItem(SKIP_INSPECTION_STORAGE_KEY, "1");
    else window.localStorage.removeItem(SKIP_INSPECTION_STORAGE_KEY);
  } catch {
    // 저장소를 쓸 수 없으면 검수를 받는 기본값으로 남는다.
  }
}
