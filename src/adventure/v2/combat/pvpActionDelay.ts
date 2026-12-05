// 아레나 ATB — 대기 중인 한 행동이 지연 효과로 밀릴 수 있는 총량의 한도.
//
// 지연 효과는 "대상 행동 간격의 N%"만큼 대상의 다음 행동을 뒤로 민다. 한도가 없으면 빠른 쪽이
// 행동할 때마다 같은 대기 행동이 다시 밀려, 느린 쪽이 전투 내내 한 번도 행동하지 못한다(건의 #905).
// 한 행동이 밀리는 총량을 그 행동 간격만큼으로 묶어, 아무리 묶여도 원래의 절반 빈도로는 행동하게 한다.

export function applyPendingActionDelay(input: {
  /** 지금 대기 중인 행동에 이미 쌓인 지연(틱). 그 행동을 마치면 0으로 돌아간다. */
  accumulated: number;
  /** 이번에 더하려는 지연(틱). */
  requested: number;
  /** 대상의 현재 행동 간격(틱) — 한 행동이 밀릴 수 있는 총량의 한도. */
  interval: number;
}): { applied: number; accumulated: number } {
  const accumulated = Math.max(0, input.accumulated);
  if (!(input.requested > 0)) return { applied: 0, accumulated };
  const room = Math.max(0, input.interval - accumulated);
  const applied = Math.min(input.requested, room);
  return { applied, accumulated: accumulated + applied };
}
