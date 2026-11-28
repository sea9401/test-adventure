import { describe, expect, it } from "vitest";
import type { FishingAntiMacroSample } from "./fishingAntiMacro";
import {
  EMPTY_FISHING_INPUT_PROFILE_RULES,
  fishingInputProfileSignals,
  parseFishingInputProfileRules,
  requestMarkersIn,
} from "./fishingInputProfile";

function sample(
  index: number,
  clientReactionMs: number,
  restMs?: number,
  caught = true,
): FishingAntiMacroSample {
  return {
    at: 1_000_000 + index * 7_000,
    caught,
    reason: caught ? "ok" : "missed_window",
    clientReactionMs,
    serverReactionMs: clientReactionMs + 80,
    earlyByMs: 0,
    restMs,
  };
}

// 구간 안에 고르게 퍼진 값(균등 분포 모양).
function evenlySpread(count: number, min: number, max: number): number[] {
  return Array.from({ length: count }, (_, i) =>
    Math.round(min + ((max - min) * ((i * 17) % count)) / (count - 1)),
  );
}

// 가운데에 몰리고 가끔 크게 늦는 값(사람 손 모양).
function handLike(count: number): number[] {
  return Array.from({ length: count }, (_, i) =>
    i % 13 === 0 ? 880 : i % 7 === 0 ? 520 : 300 + ((i * 29) % 90),
  );
}

const RULES = parseFishingInputProfileRules({
  requestMarkers: ["X-Sample-Marker"],
  flatReaction: { minSamples: 30, maxKurtosis: 1.95 },
  steadyRest: { minSamples: 20, maxStddevMs: 120 },
});

describe("parseFishingInputProfileRules", () => {
  it("설정이 없거나 깨졌으면 아무 규칙도 켜지 않는다", () => {
    expect(parseFishingInputProfileRules(null)).toEqual(
      EMPTY_FISHING_INPUT_PROFILE_RULES,
    );
    expect(
      parseFishingInputProfileRules({
        requestMarkers: "x",
        flatReaction: { minSamples: "a" },
        steadyRest: 3,
      }),
    ).toEqual(EMPTY_FISHING_INPUT_PROFILE_RULES);
  });

  it("머리말 이름은 소문자로 맞추고 범위를 벗어난 값은 고쳐 쓴다", () => {
    expect(RULES.requestMarkers).toEqual(["x-sample-marker"]);
    expect(
      parseFishingInputProfileRules({
        flatReaction: { minSamples: 3, maxKurtosis: 1.9 },
        steadyRest: { minSamples: 500, maxStddevMs: 80 },
      }),
    ).toMatchObject({
      flatReaction: { minSamples: 12, maxKurtosis: 1.9 },
      steadyRest: { minSamples: 40, maxStddevMs: 80 },
    });
  });
});

describe("requestMarkersIn", () => {
  it("설정에 적힌 머리말이 요청에 있을 때만 돌려준다", () => {
    const headers = new Headers({ "X-Sample-Marker": "1", accept: "*/*" });
    expect(requestMarkersIn(headers, RULES)).toEqual(["x-sample-marker"]);
    expect(requestMarkersIn(new Headers(), RULES)).toEqual([]);
    expect(
      requestMarkersIn(headers, EMPTY_FISHING_INPUT_PROFILE_RULES),
    ).toEqual([]);
  });
});

describe("fishingInputProfileSignals", () => {
  it("규칙이 없으면 어떤 표본에도 신호를 내지 않는다", () => {
    const recent = evenlySpread(40, 300, 699).map((ms, i) =>
      sample(i, ms, 2_050),
    );
    expect(
      fishingInputProfileSignals({
        recent,
        markers: [],
        rules: EMPTY_FISHING_INPUT_PROFILE_RULES,
      }),
    ).toEqual([]);
  });

  it("요청 머리말 표식을 신호로 남긴다", () => {
    expect(
      fishingInputProfileSignals({
        recent: [],
        markers: ["x-sample-marker"],
        rules: RULES,
      }),
    ).toEqual([
      { signal: "request_marker", detail: { markers: ["x-sample-marker"] } },
    ]);
  });

  it("반응 시간이 구간 안에 고르게 퍼져 있으면 신호를 낸다", () => {
    const recent = evenlySpread(40, 300, 699).map((ms, i) => sample(i, ms));
    const signals = fishingInputProfileSignals({
      recent,
      markers: [],
      rules: RULES,
    });
    expect(signals.map((entry) => entry.signal)).toEqual(["flat_reaction"]);
    expect(signals[0].detail).toMatchObject({ samples: 40, minMs: 300, maxMs: 699 });
    expect(Number(signals[0].detail.kurtosis)).toBeLessThan(1.95);
  });

  it("사람 손처럼 몰리고 가끔 늦는 반응에는 신호를 내지 않는다", () => {
    const recent = handLike(40).map((ms, i) => sample(i, ms));
    expect(
      fishingInputProfileSignals({ recent, markers: [], rules: RULES }),
    ).toEqual([]);
  });

  it("표본이 모자라거나 놓친 기록이 섞이면 반응 모양을 판단하지 않는다", () => {
    const few = evenlySpread(20, 300, 699).map((ms, i) => sample(i, ms));
    expect(
      fishingInputProfileSignals({ recent: few, markers: [], rules: RULES }),
    ).toEqual([]);
    const withMiss = evenlySpread(40, 300, 699).map((ms, i) =>
      sample(i, ms, undefined, i !== 5),
    );
    expect(
      fishingInputProfileSignals({ recent: withMiss, markers: [], rules: RULES }),
    ).toEqual([]);
  });

  it("다시 던지기까지 쉬는 시간이 늘 같으면 신호를 낸다", () => {
    const recent = handLike(30).map((ms, i) =>
      sample(i, ms, 2_040 + ((i * 7) % 60)),
    );
    const signals = fishingInputProfileSignals({
      recent,
      markers: [],
      rules: RULES,
    });
    expect(signals.map((entry) => entry.signal)).toEqual(["steady_rest"]);
    expect(signals[0].detail).toMatchObject({ samples: 30 });
    expect(Number(signals[0].detail.stddevMs)).toBeLessThan(120);
  });

  it("쉬는 시간이 들쭉날쭉하면 신호를 내지 않는다", () => {
    const recent = handLike(30).map((ms, i) =>
      sample(i, ms, 900 + ((i * 431) % 2_600)),
    );
    expect(
      fishingInputProfileSignals({ recent, markers: [], rules: RULES }),
    ).toEqual([]);
  });
});
