import { PgDialect } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import {
  guildActivityArchiveQuery,
  guildActivityTrimBefore,
} from "./guildActivityRetention";

describe("길드 활동 기록 보관 기준", () => {
  it("이번 주(KST 월요일 00:00) 시작 전 기록만 정리 대상으로 삼는다", () => {
    // 일요일 13:20 KST 정리: 그 주 월요일 00:00 KST가 기준이다.
    expect(
      guildActivityTrimBefore(new Date("2026-12-06T04:20:00.000Z")).toISOString(),
    ).toBe("2026-11-29T15:00:00.000Z");
    // 월요일 00:00 KST 정각부터는 새 주가 기준이 된다.
    expect(
      guildActivityTrimBefore(new Date("2026-12-06T15:00:00.000Z")).toISOString(),
    ).toBe("2026-12-06T15:00:00.000Z");
    expect(
      guildActivityTrimBefore(new Date("2026-12-06T14:59:59.999Z")).toISOString(),
    ).toBe("2026-11-29T15:00:00.000Z");
  });

  it("정리 쿼리에 보관 건수·기준 시각·묶음 크기를 넘긴다", () => {
    const compiled = new PgDialect().sqlToQuery(
      guildActivityArchiveQuery({
        keepPerGuild: 500,
        batchSize: 5_000,
        trimBefore: new Date("2026-11-29T15:00:00.000Z"),
      }),
    );
    expect(compiled.params).toEqual([500, "2026-11-29T15:00:00.000Z", 5_000]);
  });
});
