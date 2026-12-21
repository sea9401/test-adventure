"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { SantaRaidAttackResult, SantaRaidState } from "@/adventure/data/v2/santaRaid";
import { startAdaptiveVisiblePolling } from "@/lib/adaptiveVisiblePolling";
import { guildRaidPollDelayMs, sharedStateSnapshotKey } from "./sharedStatePolling";
import { useRefreshGameState } from "./GameStateRefreshContext";
import { setSantaRaidReminder } from "./useSantaRaidReminder";

const API = "/api/v2/events/santa-raid";
const ERRORS: Record<string, string> = {
  event_pending: "아직 시작 전입니다.",
  event_ended: "가짜 산타 토벌이 끝났습니다.",
  no_character: "캐릭터를 만든 뒤 참여할 수 있습니다.",
  unauthorized: "로그인이 필요합니다.",
  daily_limit: "오늘 공격을 모두 마쳤습니다. 내일 다시 참여해 주세요.",
  rate_limited: "요청이 많습니다. 잠시 뒤 다시 눌러 주세요.",
};

export type SantaRaidNotice = { tone: "error" | "success"; text: string };

export function useSantaRaid() {
  const refresh = useRefreshGameState();
  const [state, setState] = useState<SantaRaidState | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<SantaRaidNotice | null>(null);
  const [lastAttack, setLastAttack] = useState<SantaRaidAttackResult | null>(null);
  const inFlight = useRef(false);
  const attackId = useRef<string | null>(null);
  const loadSequence = useRef(0);

  const load = useCallback(async () => {
    const sequence = ++loadSequence.current;
    try {
      const response = await fetch(API, { cache: "no-store" });
      const body = await response.json();
      if (!response.ok || !body?.ok) throw new Error("load_failed");
      if (sequence === loadSequence.current) {
        setState(body as SantaRaidState);
        setSantaRaidReminder(body as SantaRaidState);
      }
      return sharedStateSnapshotKey(body);
    } catch {
      if (sequence === loadSequence.current) {
        setNotice({ tone: "error", text: "이벤트 정보를 불러오지 못했습니다. 다시 시도해 주세요." });
      }
    }
  }, []);

  useEffect(() => {
    let previous: string | undefined;
    return startAdaptiveVisiblePolling({
      task: async () => {
        if (inFlight.current) return "unchanged";
        const snapshot = await load();
        if (snapshot === undefined) return "failed";
        const changed = snapshot !== previous;
        previous = snapshot;
        return changed ? "changed" : "unchanged";
      },
      delayMs: guildRaidPollDelayMs,
      runImmediately: true,
      refreshOnFocus: true,
    });
  }, [load]);

  const attack = useCallback(async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    ++loadSequence.current;
    setBusy(true);
    setNotice(null);
    // 응답을 못 받았을 때 같은 번호로 다시 보내면 서버가 같은 결과를 돌려준다.
    attackId.current ??= globalThis.crypto.randomUUID();
    const post = () =>
      fetch(API, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "attack", requestId: attackId.current }),
      });
    try {
      let response: Response;
      try {
        response = await post();
      } catch {
        response = await post();
      }
      const body = await response.json();
      if (!response.ok || !body?.ok) {
        if (response.status < 500) attackId.current = null;
        throw new Error(body?.error ?? "action_failed");
      }
      attackId.current = null;
      const result = body as SantaRaidAttackResult;
      setLastAttack(result);
      // 결과 카드와 단계·체력이 어긋나 보이지 않게, 다시 불러오기 전에 받은 값부터 반영한다.
      setState((current) =>
        current
          ? {
              ...current,
              raid: { ...current.raid, stage: result.stage, hp: result.hp, maxHp: result.maxHp },
            }
          : current,
      );
      // 상단 표시 갱신이 실패해도 이미 반영된 공격을 실패로 보이게 하지 않는다.
      await refresh().catch(() => {});
    } catch (caught) {
      const error = caught instanceof Error ? caught.message : "action_failed";
      setNotice({
        tone: "error",
        text: ERRORS[error] ?? "요청 결과를 확인하지 못했습니다. 다시 눌러 확인해 주세요.",
      });
    } finally {
      await load();
      inFlight.current = false;
      setBusy(false);
    }
  }, [load, refresh]);

  return { state, busy, notice, lastAttack, load, attack };
}
