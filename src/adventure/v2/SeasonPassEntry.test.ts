import { describe, expect, it } from "vitest";
import {
  seasonPassSeasonById,
  seasonPassView,
  type SeasonPassProgress,
} from "@/adventure/data/v2/seasonPass";
import { seasonPassEntryText } from "./SeasonPassEntry";

const SEASON = seasonPassSeasonById("s1")!;
const NOW = SEASON.startsAt + 3 * 86_400_000;

function view(patch: Partial<SeasonPassProgress> = {}, now = NOW) {
  return seasonPassView(
    {
      seasons: [
        {
          seasonId: "s1",
          xp: 1260,
          premium: false,
          newbie: false,
          claimed: { basic: 12, premium: 0, newbie: 0 },
          credited: { daily: null, weekly: null },
          ...patch,
        },
      ],
    },
    now,
  );
}

describe("퀘스트 화면의 시즌 패스 줄", () => {
  it("받을 것이 없으면 단계와 다음 단계까지 남은 경험치를 적는다", () => {
    expect(seasonPassEntryText(view())).toBe("12단계 · 다음까지 경험치 40");
  });

  it("받을 것이 있으면 개수를 적는다", () => {
    expect(
      seasonPassEntryText(view({ claimed: { basic: 10, premium: 0, newbie: 0 } })),
    ).toBe("12단계 · 받을 보상 2개");
  });

  it("마지막 단계에서는 남은 경험치를 적지 않는다", () => {
    expect(
      seasonPassEntryText(view({ xp: 9000, claimed: { basic: 75, premium: 0, newbie: 0 } })),
    ).toBe("75단계 · 마지막 단계");
  });

  it("첫 시즌 전에는 시작하는 날을 적는다", () => {
    expect(
      seasonPassEntryText(seasonPassView({ seasons: [] }, SEASON.startsAt - 86_400_000)),
    ).toBe("12월 14일 시작");
  });

  it("패스 정보가 없으면 줄을 그리지 않는다", () => {
    expect(seasonPassEntryText(null)).toBeNull();
    expect(seasonPassEntryText(undefined)).toBeNull();
  });
});
