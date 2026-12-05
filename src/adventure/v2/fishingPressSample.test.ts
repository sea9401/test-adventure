import { describe, expect, it } from "vitest";
import { parseFishingPressSample } from "./fishingPressSample";

describe("parseFishingPressSample", () => {
  it("누른 자리와 누르고 있던 시간을 정수로 받아 둔다", () => {
    expect(
      parseFishingPressSample({ kind: "touch", x: 181.6, y: 402.2, holdMs: 83.4 }),
    ).toEqual({ kind: "touch", x: 182, y: 402, holdMs: 83 });
  });

  it("키 입력은 종류만 남긴다", () => {
    expect(parseFishingPressSample({ kind: "key", x: 10, y: 10 })).toEqual({
      kind: "key",
    });
  });

  it("모르는 종류나 모양이 깨진 값은 버린다", () => {
    expect(parseFishingPressSample(null)).toBeUndefined();
    expect(parseFishingPressSample("touch")).toBeUndefined();
    expect(parseFishingPressSample({ kind: "robot", x: 1, y: 1 })).toBeUndefined();
  });

  it("범위를 벗어난 숫자는 그 항목만 뺀다", () => {
    expect(
      parseFishingPressSample({ kind: "mouse", x: -5, y: 300, holdMs: 99_999 }),
    ).toEqual({ kind: "mouse" });
    expect(
      parseFishingPressSample({ kind: "mouse", x: 12, y: 300, holdMs: "80" }),
    ).toEqual({ kind: "mouse", x: 12, y: 300 });
  });
});
