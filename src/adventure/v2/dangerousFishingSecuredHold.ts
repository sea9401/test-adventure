import {
  DANGEROUS_REALTIME_SECURED_CATCH_BALANCE_REVISION,
  dangerousRealtimeView,
  type DangerousRealtimeBalanceRevision,
  type DangerousRealtimeConfig,
  type DangerousRealtimeMode,
  type DangerousRealtimeState,
} from "./dangerousFishingRealtime";

/**
 * 포획 확보(어체력·거리 0) 뒤 최소 연출 시간을 기다리는 동안 화면이 대신 잡아 줄
 * 조작. 판정 규칙은 그대로라 이 구간에도 장력이 오르내리는데, 화면은 조작을 잠그므로
 * 누가 잡아 주지 않으면 손을 떼면 바늘이 빠지고 누르고 있으면 줄이 끊어진다.
 *
 * 확보 구간이 아니면 null. 안전 구간의 가운데 이상이면 풀고, 아래 1/4 이하이면 감고,
 * 그 사이에서는 하던 조작을 유지해 조작 기록이 틱마다 뒤집히지 않게 한다.
 */
export function dangerousRealtimeSecuredHoldMode(
  state: DangerousRealtimeState,
  config: DangerousRealtimeConfig,
  balanceRevision: DangerousRealtimeBalanceRevision,
): DangerousRealtimeMode | null {
  if (
    balanceRevision < DANGEROUS_REALTIME_SECURED_CATCH_BALANCE_REVISION ||
    state.status !== "active" ||
    state.stamina !== 0 ||
    state.distance !== 0
  ) {
    return null;
  }
  const { safeTensionMin, safeTensionMax } = dangerousRealtimeView(state, config);
  const width = safeTensionMax - safeTensionMin;
  if (state.tension >= safeTensionMin + Math.floor(width / 2)) return "release";
  if (state.tension <= safeTensionMin + Math.floor(width / 4)) return "reel";
  return state.mode;
}
