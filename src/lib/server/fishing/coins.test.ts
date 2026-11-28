import { describe, it, expect } from "vitest";
import {
  applyCappedCatchCoins,
  applyCatchCoin,
  FISHING_CATCH_COIN_BY_TIER,
  FISHING_CATCH_COIN_DAILY_CAP,
  fishingWalletWithCoins,
} from "./coins";

describe("applyCatchCoin — 챔질당 코인(티어 소량·일일 상한)", () => {
  const DAY = "2026-06-27";

  it("챔질 코인 일일 상한은 3000", () => {
    expect(FISHING_CATCH_COIN_DAILY_CAP).toBe(3000);
  });

  it("티어별 지급액 + 같은 날 누적", () => {
    const w = applyCatchCoin({ coins: 100 }, "common", DAY);
    expect(w.awarded).toBe(FISHING_CATCH_COIN_BY_TIER.common); // 3
    expect(w.next.coins).toBe(103);
    expect(w.next.catchDay).toEqual({ date: DAY, earned: 3 });
    // 같은 날 전설(15) 추가 → 누적.
    const w2 = applyCatchCoin(w.next, "legendary", DAY);
    expect(w2.awarded).toBe(15);
    expect(w2.next.coins).toBe(118);
    expect(w2.next.catchDay).toEqual({ date: DAY, earned: 18 });
  });

  it("일일 상한: 부분 지급 후 0", () => {
    // earned 가 상한−2 → 전설(15) 중 2 만 지급.
    const near = {
      coins: 0,
      catchDay: { date: DAY, earned: FISHING_CATCH_COIN_DAILY_CAP - 2 },
    };
    const w = applyCatchCoin(near, "legendary", DAY);
    expect(w.awarded).toBe(2);
    expect(w.next.coins).toBe(2);
    expect(w.next.catchDay?.earned).toBe(FISHING_CATCH_COIN_DAILY_CAP);
    // 상한 도달 후엔 0(잡기는 되지만 코인 멈춤).
    const w2 = applyCatchCoin(w.next, "common", DAY);
    expect(w2.awarded).toBe(0);
    expect(w2.next.coins).toBe(2);
  });

  it("날짜 롤오버 시 earned 리셋", () => {
    const w = {
      coins: 50,
      catchDay: { date: "2026-06-26", earned: FISHING_CATCH_COIN_DAILY_CAP },
    };
    const r = applyCatchCoin(w, "rare", DAY); // 다른 날 → 0 부터
    expect(r.awarded).toBe(FISHING_CATCH_COIN_BY_TIER.rare); // 5
    expect(r.next.coins).toBe(55);
    expect(r.next.catchDay).toEqual({ date: DAY, earned: 5 });
  });

  it("빈/무효 지갑도 안전(coins 0 시드)", () => {
    const r = applyCatchCoin({}, "epic", DAY);
    expect(r.awarded).toBe(8);
    expect(r.next.coins).toBe(8);
    expect(applyCatchCoin(null, "common", DAY).next.coins).toBe(3);
  });

  it("연속 성공 보너스도 일일 상한 안에서 합산한다", () => {
    const r = applyCatchCoin({ coins: 0 }, "common", DAY, 2);
    expect(r.awarded).toBe(FISHING_CATCH_COIN_BY_TIER.common + 2);
    expect(r.next.coins).toBe(5);

    const near = {
      coins: 0,
      catchDay: { date: DAY, earned: FISHING_CATCH_COIN_DAILY_CAP - 1 },
    };
    const capped = applyCatchCoin(near, "common", DAY, 5);
    expect(capped.awarded).toBe(1);
    expect(capped.next.catchDay?.earned).toBe(FISHING_CATCH_COIN_DAILY_CAP);
  });

  it("의뢰/상점 같은 외부 코인 증감은 챔질 일일 상한 추적값을 보존한다", () => {
    const wallet = {
      coins: 1000,
      catchDay: { date: DAY, earned: FISHING_CATCH_COIN_DAILY_CAP },
    };
    const next = fishingWalletWithCoins(wallet, 1150);

    expect(next).toEqual({
      coins: 1150,
      catchDay: { date: DAY, earned: FISHING_CATCH_COIN_DAILY_CAP },
    });
    expect(applyCatchCoin(next, "legendary", DAY).awarded).toBe(0);
  });
});

describe("applyCappedCatchCoins — 여러 코인을 하루 한도 안에서 한 번에", () => {
  const DAY = "2026-11-29";

  it("한도까지 남은 만큼만 더한다", () => {
    const raw = { coins: 100, catchDay: { date: DAY, earned: 2_990 } };
    const r = applyCappedCatchCoins(raw, 180, DAY);
    expect(r.awarded).toBe(10);
    expect(r.next).toEqual({ coins: 110, catchDay: { date: DAY, earned: 3_000 } });
  });

  it("날이 바뀌면 새 한도에서 센다", () => {
    const raw = { coins: 100, catchDay: { date: DAY, earned: 2_990 } };
    const r = applyCappedCatchCoins(raw, 180, "2026-11-30");
    expect(r.awarded).toBe(180);
    expect(r.next).toEqual({ coins: 280, catchDay: { date: "2026-11-30", earned: 180 } });
  });

  it("0 이하와 숫자가 아닌 값은 주지 않는다", () => {
    expect(applyCappedCatchCoins({ coins: 5 }, 0, DAY).awarded).toBe(0);
    expect(applyCappedCatchCoins({ coins: 5 }, -4, DAY).awarded).toBe(0);
    expect(applyCappedCatchCoins({ coins: 5 }, Number.NaN, DAY).next.coins).toBe(5);
  });
});
