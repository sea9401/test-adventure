"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  BINGO_COIN_NAME,
  type BingoBoardId,
  type ChristmasBingoView,
} from "@/adventure/data/v2/christmasBingo";
import { useRefreshGameState } from "./GameStateRefreshContext";
import { setChristmasBingoReminder } from "./useChristmasBingoReminder";

const API = "/api/v2/events/christmas-bingo";

const ERRORS: Record<string, string> = {
  unauthorized: "로그인이 필요합니다.",
  no_character: "캐릭터를 만든 뒤 참여할 수 있습니다.",
  event_ended: "크리스마스 빙고가 끝났습니다.",
  nothing_to_claim: "받을 줄 보상이 없습니다.",
  board_incomplete: "아직 판을 다 채우지 못했습니다.",
  milestone_locked: "아직 빙고 줄 수가 모자랍니다.",
  already_claimed: "이미 받은 보상입니다.",
  not_enough_coins: `${BINGO_COIN_NAME}이 모자랍니다.`,
  limit_reached: "남은 교환 한도를 넘습니다.",
};

export type ChristmasBingoBusy =
  | `lines:${BingoBoardId}`
  | `board:${BingoBoardId}`
  | `claim:${number}`
  | `buy:${string}`
  | null;

type Notice = { tone: "error" | "success"; text: string };

export function useChristmasBingo() {
  const refreshGameState = useRefreshGameState();
  const [view, setView] = useState<ChristmasBingoView | null>(null);
  const [busy, setBusy] = useState<ChristmasBingoBusy>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const inFlight = useRef(false);

  const apply = useCallback((next: ChristmasBingoView) => {
    setView(next);
    setChristmasBingoReminder(next.pending);
  }, []);

  const load = useCallback(async () => {
    try {
      const response = await fetch(API, { cache: "no-store" });
      const body = await response.json();
      if (!response.ok || !body?.ok) throw new Error(body?.error ?? "load_failed");
      apply(body as ChristmasBingoView);
    } catch (caught) {
      const error = caught instanceof Error ? caught.message : "load_failed";
      setNotice({
        tone: "error",
        text: ERRORS[error] ?? "이벤트 정보를 불러오지 못했습니다. 다시 시도해 주세요.",
      });
    }
  }, [apply]);

  useEffect(() => {
    // 비동기 응답 뒤 상태를 갱신하므로 동기 effect setState가 아니다.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const perform = useCallback(
    async (
      key: Exclude<ChristmasBingoBusy, null>,
      payload: Record<string, unknown>,
      onSuccess: (body: Record<string, unknown>) => Notice,
    ) => {
      if (inFlight.current) return;
      inFlight.current = true;
      setBusy(key);
      setNotice(null);
      try {
        // 받기와 교환은 서버가 한 번만 반영한다(이미 받았으면 거절). 응답을 못 받았으면 다시 불러 확인한다.
        const response = await fetch(API, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const body = await response.json();
        if (!response.ok || !body?.ok) throw new Error(body?.error ?? "action_failed");
        apply(body as ChristmasBingoView);
        setNotice(onSuccess(body as Record<string, unknown>));
        // 회복약·칭호 표시 갱신이 실패해도 이미 반영된 보상을 실패로 바꾸지 않는다.
        await refreshGameState().catch(() => {});
      } catch (caught) {
        const error = caught instanceof Error ? caught.message : "action_failed";
        setNotice({
          tone: "error",
          text: ERRORS[error] ?? "요청 결과를 확인하지 못했습니다. 화면을 다시 불러왔으니 확인해 주세요.",
        });
        await load();
      } finally {
        inFlight.current = false;
        setBusy(null);
      }
    },
    [apply, load, refreshGameState],
  );

  const claimLines = useCallback(
    (board: BingoBoardId) =>
      perform(`lines:${board}`, { action: "claim_lines", board }, (body) => ({
        tone: "success",
        text: `빙고 ${Number(body.lines)}줄 보상으로 ${BINGO_COIN_NAME} ${Number(body.gained).toLocaleString("ko-KR")}개를 받았습니다.`,
      })),
    [perform],
  );

  const claimBoard = useCallback(
    (board: BingoBoardId) =>
      perform(`board:${board}`, { action: "claim_board", board }, (body) => ({
        tone: "success",
        text: `판 완성 보상으로 ${BINGO_COIN_NAME} ${Number(body.gained).toLocaleString("ko-KR")}개와 문장 상자를 받았습니다.`,
      })),
    [perform],
  );

  const claimMilestone = useCallback(
    (lines: number) =>
      perform(`claim:${lines}`, { action: "claim_milestone", lines }, () => ({
        tone: "success",
        text: `빙고 ${lines}줄 보상을 받았습니다.`,
      })),
    [perform],
  );

  const buy = useCallback(
    (itemId: string, quantity: number) =>
      perform(`buy:${itemId}`, { action: "buy", itemId, quantity }, (body) => {
        const { name } = body.item as { name: string };
        const times = Number(body.quantity);
        return {
          tone: "success",
          text: times > 1 ? `${name}, ${times}회 교환을 마쳤습니다.` : `${name} 교환을 마쳤습니다.`,
        };
      }),
    [perform],
  );

  return { view, busy, notice, load, claimLines, claimBoard, claimMilestone, buy };
}
