import { RARE_MAP_TTL_MS } from "@/adventure/data/v2/rareMaps";

export function correctedRareMapExpiry(
  foundAt: number,
  serverNow: number,
  clientNow: number,
): number {
  const serverExpiresAt = foundAt + RARE_MAP_TTL_MS;
  return clientNow + Math.max(0, serverExpiresAt - serverNow);
}

export function formatRareMapRemaining(ms: number): string {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1_000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

/**
 * 서버 시계와 이 기기 시계의 차이(ms)를 알 때 지도가 만료되기까지 남은 시간.
 * 차이는 서버 응답을 받은 순간에 한 번 재 둔다. 그래야 나중에 얻은 지도도 같은 기준으로 센다.
 */
export function rareMapRemainingMs(
  foundAt: number,
  clockOffsetMs: number,
  clientNow: number,
): number {
  return Math.max(0, foundAt + RARE_MAP_TTL_MS - (clientNow + clockOffsetMs));
}

/** 사냥 버튼 옆 단추에 넣는 짧은 남은 시간. 1분 이상은 분, 그 아래는 초. */
export function formatRareMapRemainingShort(ms: number): string {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1_000));
  return totalSeconds >= 60
    ? `${Math.floor(totalSeconds / 60)}분`
    : `${totalSeconds}초`;
}
