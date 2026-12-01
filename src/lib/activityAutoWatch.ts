// 자동 집중 확인 규칙 — 어떤 운영 기록이 기간 안에 몇 번 쌓이면 사람 확인 집중 적용을
// 걸지 정한다. 기준은 코드가 아니라 운영 설정에서 읽고, 설정이 없으면 아무 계정에도 걸지 않는다.

export type ActivityAutoWatchSignal = { action: string; reason: string };

export type ActivityAutoWatchRules = {
  /** 세는 운영 기록(이상 행동 기록의 종류와 사유). 여러 개면 합쳐서 센다. */
  signals: ActivityAutoWatchSignal[];
  /** 기간 안에 이만큼 쌓이면 건다. */
  minEvents: number;
  /** 기록을 세는 기간(일). */
  withinDays: number;
  /** 집중 확인을 거는 기간(일). */
  watchDays: number;
};

const MAX_SIGNALS = 16;
const MAX_DAYS = 30;

function positiveInt(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  const n = Math.floor(value);
  return n >= 1 ? n : null;
}

function signalFrom(raw: unknown): ActivityAutoWatchSignal | null {
  if (!raw || typeof raw !== "object") return null;
  const { action, reason } = raw as Record<string, unknown>;
  if (typeof action !== "string" || typeof reason !== "string") return null;
  const cleanAction = action.trim().slice(0, 160);
  const cleanReason = reason.trim().slice(0, 120);
  return cleanAction && cleanReason
    ? { action: cleanAction, reason: cleanReason }
    : null;
}

export function parseActivityAutoWatchRules(
  raw: unknown,
): ActivityAutoWatchRules | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const signals = Array.isArray(r.signals)
    ? r.signals
        .map(signalFrom)
        .filter((signal): signal is ActivityAutoWatchSignal => signal !== null)
        .slice(0, MAX_SIGNALS)
    : [];
  const minEvents = positiveInt(r.minEvents);
  const withinDays = positiveInt(r.withinDays);
  const watchDays = positiveInt(r.watchDays);
  if (
    signals.length === 0 ||
    minEvents === null ||
    withinDays === null ||
    watchDays === null
  ) {
    return null;
  }
  return {
    signals,
    minEvents,
    withinDays: Math.min(MAX_DAYS, withinDays),
    watchDays: Math.min(MAX_DAYS, watchDays),
  };
}

export function matchesAutoWatchSignal(
  rules: ActivityAutoWatchRules | null,
  action: string,
  reason: string,
): rules is ActivityAutoWatchRules {
  return (
    rules !== null &&
    rules.signals.some(
      (signal) => signal.action === action && signal.reason === reason,
    )
  );
}
