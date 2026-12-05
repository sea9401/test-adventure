import { beforeEach, describe, expect, it } from "vitest";
import {
  notePointerDown,
  pressSampleOf,
  resetPressTrackingForTests,
} from "./usePressSample";

describe("pressSampleOf", () => {
  beforeEach(() => {
    resetPressTrackingForTests();
  });

  it("누름이 시작된 때부터 눌림이 끝날 때까지의 시간과 자리를 돌려준다", () => {
    notePointerDown({ timeStamp: 1_000, pointerType: "touch" });
    expect(
      pressSampleOf({
        type: "click",
        timeStamp: 1_084.4,
        pointerType: "touch",
        clientX: 180.3,
        clientY: 402.7,
        detail: 1,
      }),
    ).toEqual({ kind: "touch", x: 180, y: 403, holdMs: 84 });
  });

  it("리액트 이벤트는 안에 든 원래 이벤트로 본다", () => {
    notePointerDown({ timeStamp: 500, pointerType: "mouse" });
    expect(
      pressSampleOf({
        nativeEvent: {
          type: "click",
          timeStamp: 560,
          pointerType: "mouse",
          clientX: 40,
          clientY: 50,
          detail: 1,
        },
      }),
    ).toEqual({ kind: "mouse", x: 40, y: 50, holdMs: 60 });
  });

  it("눌림 종류를 알려 주지 않는 브라우저에서는 직전 누름의 종류를 쓴다", () => {
    notePointerDown({ timeStamp: 100, pointerType: "pen" });
    expect(
      pressSampleOf({
        type: "click",
        timeStamp: 190,
        clientX: 5,
        clientY: 6,
        detail: 1,
      }),
    ).toEqual({ kind: "pen", x: 5, y: 6, holdMs: 90 });
  });

  it("한 번 쓴 누름 시각은 다음 입력에 다시 쓰지 않는다", () => {
    notePointerDown({ timeStamp: 100, pointerType: "mouse" });
    pressSampleOf({ type: "click", timeStamp: 150, pointerType: "mouse", detail: 1 });
    expect(
      pressSampleOf({
        type: "click",
        timeStamp: 4_000,
        pointerType: "mouse",
        clientX: 9,
        clientY: 9,
        detail: 1,
      }),
    ).toEqual({ kind: "mouse", x: 9, y: 9 });
  });

  it("키로 낸 입력은 종류만 남긴다", () => {
    expect(pressSampleOf({ type: "keydown", timeStamp: 10 })).toEqual({
      kind: "key",
    });
    // 단추에 초점을 두고 키로 누르면 누름 없이 click 만 온다.
    expect(
      pressSampleOf({ type: "click", timeStamp: 10, pointerType: "", detail: 0 }),
    ).toEqual({ kind: "key" });
  });

  it("이벤트가 없으면 아무것도 돌려주지 않는다", () => {
    expect(pressSampleOf(null)).toBeUndefined();
    expect(pressSampleOf(undefined)).toBeUndefined();
  });
});
