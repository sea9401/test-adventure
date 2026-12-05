// 브라우저는 사람이 직접 낸 입력에만 isTrusted=true 를 붙인다. 페이지 스크립트가
// dispatchEvent 로 만든 입력은 false 이고, 스크립트가 이 값을 바꿀 수는 없다.
// 손으로 눌러야 하는 조작(누르고 있기·타이밍 입력·수동 작업 시작)에서만 쓴다.

type TrustCarrier = {
  isTrusted?: boolean;
  nativeEvent?: { isTrusted?: boolean } | null;
};

// 테스트 러너(jsdom)의 이벤트는 전부 isTrusted=false 라 테스트에서는 통과시킨다.
// 운영 번들에서는 NODE_ENV 가 빌드 때 "production" 으로 굳어 이 분기가 사라진다.
function trustCheckDisabled(): boolean {
  return process.env.NODE_ENV === "test";
}

export function isScriptedInput(
  event: TrustCarrier | null | undefined,
): boolean {
  if (!event || trustCheckDisabled()) return false;
  // 값이 없는 입력(코드 내부에서 만든 해제 신호 등)은 막지 않는다.
  return event.isTrusted === false || event.nativeEvent?.isTrusted === false;
}

type InputSignalActivity =
  | "fishing"
  | "dangerous_fishing"
  | "mining"
  | "woodcutting";

const reportedActivities = new Set<InputSignalActivity>();

// 막힌 입력을 운영 기록으로만 남긴다. 화면을 다시 불러오기 전까지 활동마다 한 번.
function reportScriptedInput(activity: InputSignalActivity): void {
  if (reportedActivities.has(activity)) return;
  reportedActivities.add(activity);
  if (typeof fetch !== "function") return;
  try {
    void fetch("/api/v2/activity-verification/input-signal", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ activity }),
      keepalive: true,
    }).catch(() => {});
  } catch {
    // 기록 실패는 플레이에 영향을 주지 않는다.
  }
}

// 사람이 낸 입력이면 true. 스크립트 입력이면 기록만 남기고 false.
export function acceptManualInput(
  activity: InputSignalActivity,
  event: TrustCarrier | null | undefined,
): boolean {
  if (!isScriptedInput(event)) return true;
  reportScriptedInput(activity);
  return false;
}

export function resetScriptedInputReportsForTests(): void {
  reportedActivities.clear();
}
