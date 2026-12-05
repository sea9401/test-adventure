// 낚시 입력 모양 관찰 — 기록 전용.
//
// 여기서 나온 신호는 운영 기록에만 남고 판정·보상·대기 시간에는 쓰이지 않는다.
// 어떤 신호를 볼지와 기준값은 코드가 아니라 운영 설정에서 읽는다. 설정이 없으면
// 아무 신호도 내지 않는다.

import type { FishingAntiMacroSample } from "./fishingAntiMacro";
import {
  FISHING_POINTER_KINDS,
  isFishingPointerKind,
  type FishingPointerKind,
} from "./fishingPressSample";

export type FishingInputProfileRules = {
  /** 요청에 있으면 기록할 머리말 이름(소문자). */
  requestMarkers: string[];
  /** 반응 시간이 구간 안에 고르게 퍼진 모양. */
  flatReaction: { minSamples: number; maxKurtosis: number } | null;
  /** 한 번 끝나고 다시 던지기까지 쉬는 시간이 늘 같은 모양. */
  steadyRest: { minSamples: number; maxStddevMs: number } | null;
  /** 누르고 있던 시간이 늘 같은 모양. */
  steadyHold: { minSamples: number; maxStddevMs: number } | null;
  /** 정한 종류의 눌림이 늘 같은 자리에 찍히는 모양. */
  fixedPoint: {
    minSamples: number;
    maxSpreadPx: number;
    kinds: FishingPointerKind[];
  } | null;
  /** 손으로 낸 챔질인데 눌림 기록이 계속 없는 모양. */
  missingPress: { minSamples: number } | null;
};

export type FishingInputProfileSignal = {
  signal:
    | "request_marker"
    | "flat_reaction"
    | "steady_rest"
    | "steady_hold"
    | "fixed_point"
    | "missing_press";
  detail: Record<string, unknown>;
};

export const EMPTY_FISHING_INPUT_PROFILE_RULES: FishingInputProfileRules = {
  requestMarkers: [],
  flatReaction: null,
  steadyRest: null,
  steadyHold: null,
  fixedPoint: null,
  missingPress: null,
};

const MIN_RULE_SAMPLES = 12;
// fishing-anti-macro.v1 이 보관하는 표본 수와 같다.
const MAX_RULE_SAMPLES = 40;
const MAX_REQUEST_MARKERS = 8;

function finiteNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function ruleSamples(value: unknown): number | null {
  const n = finiteNumber(value);
  if (n === null) return null;
  return Math.min(MAX_RULE_SAMPLES, Math.max(MIN_RULE_SAMPLES, Math.floor(n)));
}

function ruleObject(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object"
    ? (value as Record<string, unknown>)
    : null;
}

function steadyHoldRule(raw: unknown): FishingInputProfileRules["steadyHold"] {
  const r = ruleObject(raw);
  const minSamples = r ? ruleSamples(r.minSamples) : null;
  const maxStddevMs = r ? finiteNumber(r.maxStddevMs) : null;
  return minSamples !== null && maxStddevMs !== null && maxStddevMs > 0
    ? { minSamples, maxStddevMs }
    : null;
}

function fixedPointRule(raw: unknown): FishingInputProfileRules["fixedPoint"] {
  const r = ruleObject(raw);
  const minSamples = r ? ruleSamples(r.minSamples) : null;
  const maxSpreadPx = r ? finiteNumber(r.maxSpreadPx) : null;
  if (minSamples === null || maxSpreadPx === null || maxSpreadPx < 0) return null;
  const listed = Array.isArray(r?.kinds)
    ? FISHING_POINTER_KINDS.filter((kind) => (r.kinds as unknown[]).includes(kind))
    : [];
  return {
    minSamples,
    maxSpreadPx,
    kinds: listed.length > 0 ? listed : [...FISHING_POINTER_KINDS],
  };
}

function missingPressRule(raw: unknown): FishingInputProfileRules["missingPress"] {
  const r = ruleObject(raw);
  const minSamples = r ? ruleSamples(r.minSamples) : null;
  return minSamples !== null ? { minSamples } : null;
}

export function parseFishingInputProfileRules(
  raw: unknown,
): FishingInputProfileRules {
  if (!raw || typeof raw !== "object") return EMPTY_FISHING_INPUT_PROFILE_RULES;
  const r = raw as Record<string, unknown>;
  const requestMarkers = Array.isArray(r.requestMarkers)
    ? r.requestMarkers
        .filter((name): name is string => typeof name === "string")
        .map((name) => name.trim().toLowerCase())
        .filter((name) => /^[a-z0-9-]{1,64}$/.test(name))
        .slice(0, MAX_REQUEST_MARKERS)
    : [];

  const flatRaw = (r.flatReaction ?? null) as Record<string, unknown> | null;
  const flatSamples =
    flatRaw && typeof flatRaw === "object" ? ruleSamples(flatRaw.minSamples) : null;
  const flatKurtosis =
    flatRaw && typeof flatRaw === "object"
      ? finiteNumber(flatRaw.maxKurtosis)
      : null;

  const restRaw = (r.steadyRest ?? null) as Record<string, unknown> | null;
  const restSamples =
    restRaw && typeof restRaw === "object" ? ruleSamples(restRaw.minSamples) : null;
  const restStddev =
    restRaw && typeof restRaw === "object"
      ? finiteNumber(restRaw.maxStddevMs)
      : null;

  return {
    requestMarkers,
    flatReaction:
      flatSamples !== null && flatKurtosis !== null && flatKurtosis > 0
        ? { minSamples: flatSamples, maxKurtosis: flatKurtosis }
        : null,
    steadyRest:
      restSamples !== null && restStddev !== null && restStddev > 0
        ? { minSamples: restSamples, maxStddevMs: restStddev }
        : null,
    steadyHold: steadyHoldRule(r.steadyHold),
    fixedPoint: fixedPointRule(r.fixedPoint),
    missingPress: missingPressRule(r.missingPress),
  };
}

export function requestMarkersIn(
  headers: { has(name: string): boolean },
  rules: FishingInputProfileRules,
): string[] {
  return rules.requestMarkers.filter((name) => headers.has(name));
}

function moments(values: number[]) {
  const n = values.length;
  const mean = values.reduce((sum, value) => sum + value, 0) / n;
  const variance =
    values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / n;
  const stddev = Math.sqrt(variance);
  const kurtosis =
    variance > 0
      ? values.reduce((sum, value) => sum + (value - mean) ** 4, 0) /
        n /
        variance ** 2
      : Number.POSITIVE_INFINITY;
  return { mean, stddev, kurtosis };
}

function round(value: number, digits = 0): number {
  const scale = 10 ** digits;
  return Math.round(value * scale) / scale;
}

export function fishingInputProfileSignals(args: {
  recent: FishingAntiMacroSample[];
  markers: string[];
  rules: FishingInputProfileRules;
}): FishingInputProfileSignal[] {
  const { recent, markers, rules } = args;
  const signals: FishingInputProfileSignal[] = [];

  if (markers.length > 0) {
    signals.push({ signal: "request_marker", detail: { markers } });
  }

  if (rules.flatReaction) {
    // 보관된 표본 전체를 본다. 놓친 기록이 섞여 있으면 사람 손으로 본다.
    if (
      recent.length >= rules.flatReaction.minSamples &&
      recent.every((entry) => entry.caught)
    ) {
      const values = recent.map((entry) => entry.clientReactionMs);
      const stats = moments(values);
      if (stats.kurtosis <= rules.flatReaction.maxKurtosis) {
        signals.push({
          signal: "flat_reaction",
          detail: {
            samples: values.length,
            minMs: Math.min(...values),
            maxMs: Math.max(...values),
            meanMs: round(stats.mean),
            stddevMs: round(stats.stddev),
            kurtosis: round(stats.kurtosis, 2),
          },
        });
      }
    }
  }

  if (rules.steadyRest) {
    const rests = recent
      .map((entry) => entry.restMs)
      .filter((value): value is number => typeof value === "number");
    if (rests.length >= rules.steadyRest.minSamples) {
      const stats = moments(rests);
      if (stats.stddev <= rules.steadyRest.maxStddevMs) {
        signals.push({
          signal: "steady_rest",
          detail: {
            samples: rests.length,
            meanMs: round(stats.mean),
            stddevMs: round(stats.stddev),
          },
        });
      }
    }
  }

  if (rules.steadyHold) {
    const holds = recent
      .map((entry) => entry.press?.holdMs)
      .filter((value): value is number => typeof value === "number");
    if (holds.length >= rules.steadyHold.minSamples) {
      const stats = moments(holds);
      if (stats.stddev <= rules.steadyHold.maxStddevMs) {
        signals.push({
          signal: "steady_hold",
          detail: {
            samples: holds.length,
            meanMs: round(stats.mean),
            stddevMs: round(stats.stddev),
          },
        });
      }
    }
  }

  if (rules.fixedPoint) {
    const { kinds, minSamples, maxSpreadPx } = rules.fixedPoint;
    const points = recent.flatMap((entry) => {
      const press = entry.press;
      return press &&
        isFishingPointerKind(press.kind) &&
        kinds.includes(press.kind) &&
        typeof press.x === "number" &&
        typeof press.y === "number"
        ? [{ x: press.x, y: press.y }]
        : [];
    });
    if (points.length >= minSamples) {
      const xs = points.map((point) => point.x);
      const ys = points.map((point) => point.y);
      const spreadPx = Math.max(
        Math.max(...xs) - Math.min(...xs),
        Math.max(...ys) - Math.min(...ys),
      );
      if (spreadPx <= maxSpreadPx) {
        signals.push({
          signal: "fixed_point",
          detail: { samples: points.length, spreadPx, kinds },
        });
      }
    }
  }

  if (rules.missingPress) {
    // 시간이 지나 저절로 끝난 판은 입력이 없으니 빼고, 손으로 낸 챔질만 본다.
    const driven = recent
      .filter((entry) => entry.reason === "ok" || entry.reason === "too_early")
      .slice(-rules.missingPress.minSamples);
    if (
      driven.length >= rules.missingPress.minSamples &&
      driven.every((entry) => !entry.press)
    ) {
      signals.push({ signal: "missing_press", detail: { samples: driven.length } });
    }
  }

  return signals;
}
