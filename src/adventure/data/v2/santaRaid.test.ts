import { describe, expect, it } from "vitest";
import { applyGuildRaidDamage } from "./guildRaid";
import {
  FAKE_SANTA,
  SANTA_RAID_DAILY_ATTACKS,
  SANTA_RAID_ENDS_AT,
  SANTA_RAID_STARTS_AT,
  santaRaidAttacksRemaining,
  santaRaidMaxHp,
  santaRaidPhase,
  santaRaidSacksEarned,
} from "./santaRaid";

const EOK = 100_000_000;

describe("가짜 산타 토벌 규칙", () => {
  it("12월 24일 18시에 열리고 1월 3일 밤에 닫힌다", () => {
    expect(new Date(SANTA_RAID_STARTS_AT).toISOString()).toBe("2026-12-24T09:00:00.000Z");
    expect(new Date(SANTA_RAID_ENDS_AT).toISOString()).toBe("2027-01-03T15:00:00.000Z");
    expect(santaRaidPhase(SANTA_RAID_STARTS_AT - 1)).toBe("pending");
    expect(santaRaidPhase(SANTA_RAID_STARTS_AT)).toBe("active");
    expect(santaRaidPhase(SANTA_RAID_ENDS_AT - 1)).toBe("active");
    expect(santaRaidPhase(SANTA_RAID_ENDS_AT)).toBe("ended");
  });

  it("체력은 50억에서 시작해 단계마다 50억씩 늘어난다", () => {
    expect(santaRaidMaxHp(1)).toBe(50 * EOK);
    expect(santaRaidMaxHp(2)).toBe(100 * EOK);
    expect(santaRaidMaxHp(12)).toBe(600 * EOK);
    expect(santaRaidMaxHp(0)).toBe(50 * EOK);
    expect(FAKE_SANTA.hp).toBe(santaRaidMaxHp(1));
  });

  it("누적 4,400억이면 12번 처치된다", () => {
    const applied = applyGuildRaidDamage(
      { stage: 1, hp: santaRaidMaxHp(1), maxHp: santaRaidMaxHp(1) },
      4_400 * EOK,
      santaRaidMaxHp,
    );
    expect(applied.stagesCleared).toBe(12);
    expect(applied.stage).toBe(13);
  });

  it("공격한 사람만 지난 단계 수만큼 주머니를 받는다", () => {
    expect(santaRaidSacksEarned(1, true)).toBe(0);
    expect(santaRaidSacksEarned(5, true)).toBe(4);
    expect(santaRaidSacksEarned(5, false)).toBe(0);
  });

  it("남은 공격 횟수는 한국 날짜가 바뀌면 다시 찬다", () => {
    const noon = Date.parse("2026-12-25T12:00:00+09:00");
    expect(santaRaidAttacksRemaining("2026-12-25", 2, noon)).toBe(SANTA_RAID_DAILY_ATTACKS - 2);
    expect(santaRaidAttacksRemaining("2026-12-25", 9, noon)).toBe(0);
    expect(santaRaidAttacksRemaining("2026-12-24", 3, noon)).toBe(SANTA_RAID_DAILY_ATTACKS);
    expect(santaRaidAttacksRemaining("", 0, noon)).toBe(SANTA_RAID_DAILY_ATTACKS);
  });
});
