import { describe, expect, it } from "vitest";
import {
  qualityRerollConfirmMessage,
  qualityRerollErrorMessage,
  qualityRerollResultMessage,
} from "./qualityRerollText";

describe("품질 재굴림권 문구", () => {
  it("확인 창에 지금 품질과 쓰는 장수, 보유 장수를 알려 준다", () => {
    const message = qualityRerollConfirmMessage("폭풍의 검", 54, 1234);
    expect(message).toContain("폭풍의 검");
    expect(message).toContain("지금 품질 54% 이상");
    expect(message).toContain("1장");
    expect(message).toContain("보유 1,234장");
  });

  it("오른 결과와 그대로인 결과를 구분한다", () => {
    expect(qualityRerollResultMessage("폭풍의 검", 54, 81)).toBe(
      "폭풍의 검 품질 54% → 81%",
    );
    expect(qualityRerollResultMessage("폭풍의 검", 99, 99)).toContain("그대로");
  });

  it("거절 사유를 플레이어 말로 바꾼다", () => {
    expect(qualityRerollErrorMessage("no_ticket")).toBe("품질 재굴림권이 없습니다");
    expect(qualityRerollErrorMessage("max_quality")).toContain("100%");
    expect(qualityRerollErrorMessage("no_quality")).toContain("품질이 없는");
    expect(qualityRerollErrorMessage("not_owned")).toContain("찾을 수 없습니다");
    expect(qualityRerollErrorMessage("http 500")).toBe("http 500");
  });
});
