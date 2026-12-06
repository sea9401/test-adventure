import { describe, expect, it } from "vitest";
import {
  buildShareErrorMessage,
  buildShareRequestValue,
} from "./buildShareCompose";

const pick = {
  kind: "pick",
  source: { source: "preset", slot: 2 },
  label: "보스용",
} as const;

describe("buildShareRequestValue", () => {
  it("새 글에서 붙이지 않으면 build 키를 보내지 않는다", () => {
    expect(buildShareRequestValue({ kind: "none" }, "create")).toBeUndefined();
    expect(buildShareRequestValue({ kind: "keep" }, "create")).toBeUndefined();
  });

  it("고른 세팅은 새 글과 수정 모두에서 그대로 보낸다", () => {
    expect(buildShareRequestValue(pick, "create")).toEqual(pick.source);
    expect(buildShareRequestValue(pick, "edit")).toEqual(pick.source);
  });

  it("수정에서 그대로 두면 키를 보내지 않고, 떼면 null을 보낸다", () => {
    expect(buildShareRequestValue({ kind: "keep" }, "edit")).toBeUndefined();
    expect(buildShareRequestValue({ kind: "none" }, "edit")).toBeNull();
  });
});

describe("buildShareErrorMessage", () => {
  it("세팅 첨부 오류를 안내문으로 바꾼다", () => {
    expect(buildShareErrorMessage("empty build")).toBe(
      "붙일 스킬이나 장비가 없습니다.",
    );
    expect(buildShareErrorMessage("empty preset")).toBe(
      "고른 프리셋이 비어 있습니다.",
    );
    expect(buildShareErrorMessage("build not allowed")).toBe(
      "공지사항에는 세팅을 붙일 수 없습니다.",
    );
    expect(buildShareErrorMessage("invalid build")).toBe(
      "세팅을 다시 골라 주세요.",
    );
  });

  it("다른 오류는 건드리지 않는다", () => {
    expect(buildShareErrorMessage("rate limited")).toBeNull();
  });
});
