"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { V2EquipSlot } from "@/adventure/data/v2/v2Equipment";
import {
  SEEN_EQUIPMENT_SLOTS,
  newEquipmentIids,
  readSeenEquipmentMarkers,
  seenMarkerFor,
  withMissingSeenMarkers,
  writeSeenEquipmentMarkers,
  type SeenEquipmentMarkers,
} from "./newEquipment";

type HasIid = { iid: string };

/**
 * 분류마다 "마지막으로 본 뒤에 얻은 장비"를 돌려준다.
 * - 보유 장비를 처음 불러온 순간, 기준이 없는 분류는 지금 목록을 본 것으로 적어 둔다.
 * - 보고 있던 분류를 떠나면(다른 탭으로 가거나 인벤토리를 나가면) 그 분류를 본 것으로 적는다.
 *   머무는 동안에는 표시를 그대로 둔다. 걸러 보며 정리하는 도중에 목록이 비지 않게 하기 위해서다.
 * - 장착 중인 장비는 새 장비로 치지 않는다.
 * 기준은 이 기기의 브라우저에만 저장한다.
 */
export function useNewEquipment(
  ownedBySlot: Record<V2EquipSlot, readonly HasIid[]>,
  equipped: Partial<Record<V2EquipSlot, string>>,
  activeSlot: V2EquipSlot | null,
  loaded: boolean,
): Record<V2EquipSlot, ReadonlySet<string>> {
  const [markers, setMarkers] = useState<SeenEquipmentMarkers | null>(null);
  const latest = useRef({ ownedBySlot, loaded });
  useEffect(() => {
    latest.current = { ownedBySlot, loaded };
  });

  useEffect(() => {
    if (!loaded || markers !== null) return;
    const stored = readSeenEquipmentMarkers();
    const filled = withMissingSeenMarkers(stored, ownedBySlot);
    if (filled !== stored) writeSeenEquipmentMarkers(filled);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 브라우저 저장값은 불러온 뒤에만 읽을 수 있다
    setMarkers(filled);
  }, [loaded, markers, ownedBySlot]);

  // 개발 모드는 화면을 띄울 때 효과를 한 번 껐다 켠다. 떠난 것으로 잘못 적지 않도록
  // 실제 기록은 한 박자 미루고, 같은 분류로 바로 돌아오면 취소한다.
  const pending = useRef<{ slot: V2EquipSlot; timer: number } | null>(null);
  useEffect(() => {
    if (!activeSlot) return;
    const slot = activeSlot;
    if (pending.current?.slot === slot) {
      window.clearTimeout(pending.current.timer);
      pending.current = null;
    }
    const markSeen = () => {
      if (!latest.current.loaded) return;
      const marker = seenMarkerFor(latest.current.ownedBySlot[slot]);
      writeSeenEquipmentMarkers({ ...readSeenEquipmentMarkers(), [slot]: marker });
      setMarkers((current) => (current ? { ...current, [slot]: marker } : current));
    };
    window.addEventListener("pagehide", markSeen);
    return () => {
      window.removeEventListener("pagehide", markSeen);
      const timer = window.setTimeout(() => {
        if (pending.current?.timer === timer) pending.current = null;
        markSeen();
      }, 0);
      pending.current = { slot, timer };
    };
  }, [activeSlot]);

  return useMemo(() => {
    const out = {} as Record<V2EquipSlot, ReadonlySet<string>>;
    for (const slot of SEEN_EQUIPMENT_SLOTS) {
      const fresh = markers
        ? newEquipmentIids(ownedBySlot[slot], markers[slot])
        : new Set<string>();
      const equippedIid = equipped[slot];
      if (equippedIid) fresh.delete(equippedIid);
      out[slot] = fresh;
    }
    return out;
  }, [markers, ownedBySlot, equipped]);
}
