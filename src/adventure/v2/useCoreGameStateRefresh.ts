"use client";

import { useCallback, useEffect, useMemo, type RefObject } from "react";
import { fetchCoreGameState } from "./fetchGameState";
import { createRereadingStateRefreshCoordinator } from "./stateRefreshCoordinator";

/** 읽는 도중 자원이 고쳐져 버린 응답을 대신해 잇달아 다시 읽는 최대 횟수. */
const MAX_SUPERSEDED_REREADS = 2;

export function useCoreGameStateRefresh<T>(
  apply: (snapshot: T) => void,
  resourceRevision: RefObject<number>,
  setLoaded: (loaded: boolean) => void,
) {
  const coordinator = useMemo(() => createRereadingStateRefreshCoordinator(
    async () => {
      const revision = resourceRevision.current;
      const response = await fetchCoreGameState();
      if (!response.ok) throw new Error("Core state refresh failed");
      return { revision, snapshot: await response.json() as T };
    },
    ({ revision, snapshot }) => {
      // A mutation response is newer than a state read started before it.
      // 버린 뒤에는 조정기가 고쳐진 상태를 다시 읽는다(스태미나 회복약 사용 직후의
      // 새로고침이 자동 사냥 결과에 밀려 사라지던 문제).
      if (revision !== resourceRevision.current) return false;
      apply(snapshot);
      return true;
    },
    MAX_SUPERSEDED_REREADS,
  ), [apply, resourceRevision]);

  useEffect(() => () => coordinator.invalidate(), [coordinator]);

  return useCallback(async () => {
    try {
      await coordinator.refresh();
    } catch {
      // Preserve the provider's existing best-effort refresh behavior.
    } finally {
      setLoaded(true);
    }
  }, [coordinator, setLoaded]);
}
