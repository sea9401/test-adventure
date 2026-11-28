import { describe, expect, it } from "vitest";
import {
  correctedRareMapExpiry,
  formatRareMapRemaining,
  formatRareMapRemainingShort,
  rareMapRemainingMs,
} from "./rareMapCountdown";

describe("희귀 탐사 남은 시간", () => {
  it("서버에 남은 시간을 클라이언트 수신 시각 기준으로 보정한다", () => {
    expect(correctedRareMapExpiry(1_000_000, 2_200_000, 9_000_000)).toBe(
      9_600_000,
    );
  });

  it("남은 초를 올림해 MM:SS로 표시하고 만료값은 0으로 제한한다", () => {
    expect(formatRareMapRemaining(29 * 60_000 + 59_000)).toBe("29:59");
    expect(formatRareMapRemaining(1)).toBe("00:01");
    expect(formatRareMapRemaining(-1)).toBe("00:00");
  });

  it("시계 차이를 한 번 재 두면 나중에 얻은 지도도 같은 기준으로 남은 시간을 센다", () => {
    // Break caught: a map found 20 minutes after the page loaded shows 50 minutes left.
    const offset = 5_000; // 서버가 이 기기보다 5초 빠르다
    const foundAt = 20 * 60_000;
    expect(rareMapRemainingMs(foundAt, offset, foundAt - offset)).toBe(30 * 60_000);
    expect(rareMapRemainingMs(foundAt, offset, foundAt - offset + 60_000)).toBe(29 * 60_000);
    expect(rareMapRemainingMs(foundAt, offset, foundAt + 31 * 60_000)).toBe(0);
  });

  it("단추에는 분만, 1분 아래로는 초를 적는다", () => {
    expect(formatRareMapRemainingShort(29 * 60_000 + 57_000)).toBe("29분");
    expect(formatRareMapRemainingShort(60_000)).toBe("1분");
    expect(formatRareMapRemainingShort(59_001)).toBe("1분");
    expect(formatRareMapRemainingShort(42_000)).toBe("42초");
    expect(formatRareMapRemainingShort(-5)).toBe("0초");
  });
});
