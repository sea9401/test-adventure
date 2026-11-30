import { describe, expect, it } from "vitest";
import {
  createShapeCounter,
  EMPTY_REQUEST_SHAPE_RULES,
  observeHeaderRule,
  parseRequestShapeRules,
  type RequestShapeHeaderRule,
} from "./requestShapeProfile";

const DAY_MS = 24 * 60 * 60_000;

function headers(values: Record<string, string>) {
  return new Headers(values);
}

const rule: RequestShapeHeaderRule = {
  route: "sample-route",
  header: "x-sample",
  allowPathPrefixes: ["/play/field", "/play/log"],
  countMissing: false,
  minPerDay: 3,
};

describe("parseRequestShapeRules", () => {
  it("설정이 없으면 아무 규칙도 켜지 않는다", () => {
    expect(parseRequestShapeRules(null)).toEqual(EMPTY_REQUEST_SHAPE_RULES);
    expect(parseRequestShapeRules("nope")).toEqual(EMPTY_REQUEST_SHAPE_RULES);
    expect(EMPTY_REQUEST_SHAPE_RULES).toEqual({
      headerRules: [],
      rejectedClaims: null,
    });
  });

  it("머리말 규칙과 거절 반복 기준을 읽는다", () => {
    expect(
      parseRequestShapeRules({
        headerRules: [
          {
            route: "sample-route",
            header: "X-Sample",
            allowPathPrefixes: ["/play/field", " /play/log "],
            minPerDay: 20,
          },
        ],
        rejectedClaims: { minPerDay: 30 },
      }),
    ).toEqual({
      headerRules: [
        {
          route: "sample-route",
          header: "x-sample",
          allowPathPrefixes: ["/play/field", "/play/log"],
          countMissing: false,
          minPerDay: 20,
        },
      ],
      rejectedClaims: { minPerDay: 30 },
    });
  });

  it("모양이 맞지 않는 규칙은 버린다", () => {
    const parsed = parseRequestShapeRules({
      headerRules: [
        { route: "sample-route", header: "x-sample", allowPathPrefixes: [], minPerDay: 5 },
        { route: "bad route!", header: "x-sample", allowPathPrefixes: ["/a"], minPerDay: 5 },
        { route: "sample-route", header: "x-sample", allowPathPrefixes: ["no-slash"], minPerDay: 5 },
        { route: "sample-route", header: "x-sample", allowPathPrefixes: ["/a"], minPerDay: 0 },
        { route: "sample-route", header: "x-sample", allowPathPrefixes: ["/a"] },
      ],
      rejectedClaims: { minPerDay: -1 },
    });
    expect(parsed).toEqual(EMPTY_REQUEST_SHAPE_RULES);
  });
});

describe("observeHeaderRule", () => {
  it("허용한 경로에서 온 요청은 세지 않는다", () => {
    expect(
      observeHeaderRule(rule, headers({ "x-sample": "https://game.test/play/field/12?x=1" })),
    ).toEqual({ mismatch: false, sample: "/play/field" });
  });

  it("허용하지 않은 경로는 앞 두 마디만 표본으로 남기고 센다", () => {
    expect(
      observeHeaderRule(
        rule,
        headers({ "x-sample": "https://game.test/profile/info/abc-123" }),
      ),
    ).toEqual({ mismatch: true, sample: "/profile/info" });
  });

  it("주소 모양이 아닌 값은 그대로 비교한다", () => {
    expect(observeHeaderRule(rule, headers({ "x-sample": "/play/log/7" }))).toEqual({
      mismatch: false,
      sample: "/play/log",
    });
  });

  it("머리말이 없으면 기본으로는 세지 않는다", () => {
    expect(observeHeaderRule(rule, headers({}))).toEqual({
      mismatch: false,
      sample: "",
    });
  });

  it("없는 머리말도 세도록 켠 규칙이면 센다", () => {
    expect(
      observeHeaderRule({ ...rule, countMissing: true }, headers({})),
    ).toEqual({ mismatch: true, sample: "" });
  });
});

describe("createShapeCounter", () => {
  it("기준 횟수에 닿는 순간 한 번만 알려 준다", () => {
    const counter = createShapeCounter();
    expect(counter.hit("k", 3, 1_000, "/a")).toBeNull();
    expect(counter.hit("k", 3, 2_000, "/b")).toBeNull();
    expect(counter.hit("k", 3, 3_000, "/a")).toEqual({
      count: 3,
      samples: ["/a", "/b"],
    });
    expect(counter.hit("k", 3, 4_000, "/a")).toBeNull();
    expect(counter.hit("k", 3, 5_000, "/a")).toBeNull();
  });

  it("하루가 지나면 다시 센다", () => {
    const counter = createShapeCounter();
    expect(counter.hit("k", 2, 0)).toBeNull();
    expect(counter.hit("k", 2, 1)).toEqual({ count: 2, samples: [] });
    expect(counter.hit("k", 2, DAY_MS - 1)).toBeNull();
    expect(counter.hit("k", 2, DAY_MS)).toBeNull();
    expect(counter.hit("k", 2, DAY_MS + 1)).toEqual({ count: 2, samples: [] });
  });

  it("계정마다 따로 센다", () => {
    const counter = createShapeCounter();
    expect(counter.hit("a", 2, 0)).toBeNull();
    expect(counter.hit("b", 2, 0)).toBeNull();
    expect(counter.hit("a", 2, 1)).toEqual({ count: 2, samples: [] });
  });

  it("표본은 서로 다른 값 다섯 개까지만 남긴다", () => {
    const counter = createShapeCounter();
    for (let i = 0; i < 7; i += 1) counter.hit("k", 100, i, `/p${i}`);
    expect(counter.hit("k", 8, 8, "/p0")).toEqual({
      count: 8,
      samples: ["/p0", "/p1", "/p2", "/p3", "/p4"],
    });
  });

  it("보관 한도를 넘으면 오래된 칸부터 비운다", () => {
    const counter = createShapeCounter({ maxKeys: 2 });
    counter.hit("a", 2, 0);
    counter.hit("b", 2, 0);
    counter.hit("c", 2, 0);
    expect(counter.size()).toBe(2);
    // a 는 밀려났으므로 처음부터 다시 센다.
    expect(counter.hit("a", 2, 1)).toBeNull();
  });
});
