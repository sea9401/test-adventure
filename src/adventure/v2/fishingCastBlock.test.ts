import { describe, expect, it } from "vitest";
import { fishingCastBlockLabel, fishingCastErrorMessage } from "./fishingCastBlock";

describe("손낚시가 막히는 경우", () => {
  it("막는 것이 없으면 null이다", () => {
    expect(fishingCastBlockLabel(null, false)).toBeNull();
    expect(fishingCastBlockLabel(undefined, undefined)).toBeNull();
  });

  it("자동 벌목·채광이 도는 중이면 그 이름을 알린다", () => {
    expect(fishingCastBlockLabel("woodcutting", false)).toBe("자동 벌목 진행 중");
    expect(fishingCastBlockLabel("mining", false)).toBe("자동 채광 진행 중");
  });

  it("통발이 놓여 있으면 걷어야 한다고 알린다", () => {
    expect(fishingCastBlockLabel(null, true)).toBe("통발을 걷으면 낚을 수 있습니다");
  });

  it("둘 다면 자동 채집을 먼저 알린다", () => {
    expect(fishingCastBlockLabel("mining", true)).toBe("자동 채광 진행 중");
  });

  it("통발 때문에 거부된 찌 던지기는 이유를 알린다", () => {
    expect(fishingCastErrorMessage(new Error("trap_active"))).toBe(
      "통발이 놓여 있는 동안에는 손낚시를 할 수 없습니다. 통발을 걷은 뒤 다시 던져 주세요.",
    );
    expect(fishingCastErrorMessage(new Error("cast_failed"))).toBe(
      "찌를 던지지 못했다. 잠시 후 다시 시도해 보자.",
    );
    expect(fishingCastErrorMessage("boom")).toBe("찌를 던지지 못했다. 잠시 후 다시 시도해 보자.");
  });
});
