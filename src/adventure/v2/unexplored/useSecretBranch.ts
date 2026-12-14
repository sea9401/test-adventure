"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { UnexploredPoolId } from "@/adventure/data/v2/unexploredMonsterPools";
import type { UnexploredPresetIndex } from "@/adventure/data/v2/unexploredState";
import { SKILL_SECRET_ERRORS, type SkillSecretsView } from "../skillSecrets/skillSecretViewModel";

export type SecretBranchNotice = { text: string; alert?: boolean };

export type SecretBranchController = {
  /** 룬 저장과 탐색 포인트. 아직 못 읽었으면 null이다. */
  view: SkillSecretsView | null;
  /** 가지를 보이고 찍는 탐사망 프리셋. 가지는 프리셋마다 따로다. */
  presetIndex: UnexploredPresetIndex;
  loadError: string;
  reload: () => void;
  busy: boolean;
  notice: SecretBranchNotice | null;
  allocate: (nodeId: string) => Promise<void>;
  refund: (nodeId: string) => Promise<void>;
  setTarget: (poolId: UnexploredPoolId, targetId: string | null) => Promise<void>;
};

const API = "/api/v2/skill-secrets";

/**
 * 탐사망 화면이 쓰는 룬 가지 상태. 가지는 룬 저장에 있어 탐사망 스냅샷과 따로 읽는다.
 * 저장에는 프리셋마다의 가지가 다 있어서, 프리셋을 바꿔도 다시 읽지 않고 presetIndex로 고른다.
 * initial을 주면(미리 읽은 화면·시험) 처음에 서버를 부르지 않는다.
 */
export function useSecretBranch({
  initial = null,
  fetchOnMount,
  presetIndex,
}: {
  initial?: SkillSecretsView | null;
  fetchOnMount: boolean;
  presetIndex: UnexploredPresetIndex;
}): SecretBranchController {
  const [view, setView] = useState<SkillSecretsView | null>(initial);
  const [loadError, setLoadError] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<SecretBranchNotice | null>(null);
  const inFlight = useRef(false);

  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      const response = await fetch(API, { signal, cache: "no-store" });
      const data = await response.json();
      if (!response.ok || !data.ok) throw new Error(SKILL_SECRET_ERRORS[data.error] ?? "룬 가지를 불러오지 못했습니다.");
      if (!signal?.aborted) { setView(data as SkillSecretsView); setLoadError(""); }
    } catch (err) {
      if (!signal?.aborted) setLoadError(err instanceof Error ? err.message : "룬 가지를 불러오지 못했습니다.");
    }
  }, []);
  useEffect(() => {
    if (!fetchOnMount) return;
    const controller = new AbortController();
    queueMicrotask(() => {
      if (!controller.signal.aborted) void load(controller.signal);
    });
    return () => controller.abort();
  }, [fetchOnMount, load]);

  const post = useCallback(async (body: Record<string, unknown>, done: string) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true); setNotice(null);
    try {
      const response = await fetch(API, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const data = await response.json();
      if (!response.ok || !data.ok) throw new Error(SKILL_SECRET_ERRORS[data.error] ?? "처리하지 못했습니다. 잠시 뒤 다시 시도해 주세요.");
      setView(data as SkillSecretsView);
      setNotice({ text: done });
    } catch (err) {
      setNotice({ alert: true, text: err instanceof Error ? err.message : "요청을 처리하지 못했습니다." });
    } finally {
      inFlight.current = false; setBusy(false);
    }
  }, []);

  return {
    view,
    presetIndex,
    loadError,
    reload: () => void load(),
    busy,
    notice,
    allocate: (nodeId) => post({ action: "branch_allocate", nodeId, presetIndex }, "찍었습니다."),
    refund: (nodeId) => post({ action: "branch_refund", nodeId, presetIndex }, "되돌렸습니다. 탐색 포인트 1을 돌려받았습니다."),
    setTarget: (poolId, targetId) =>
      post({ action: "set_target", poolId, targetId, presetIndex }, targetId ? "표적을 정했습니다." : "표적을 비웠습니다."),
  };
}
