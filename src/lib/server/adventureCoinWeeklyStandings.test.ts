import { describe, expect, it } from "vitest";
import {
  buildWeeklyCoinStandings,
  type WeeklyCoinSources,
} from "./adventureCoinWeeklyStandings";

const NOW = new Date("2027-01-11T00:07:00+09:00");
const at = (minute: number) => new Date(Date.UTC(2027, 0, 6, 0, minute));
const BAN = new Date("2027-02-01T00:00:00Z");

const empty: WeeklyCoinSources = {
  raid: { scores: [], participants: [] },
  arena: [],
  tower: [],
  festival: [],
};

describe("주간 주화 순위표", () => {
  it("아무 기록이 없으면 빈 표다", () => {
    expect(buildWeeklyCoinStandings(empty, NOW).size).toBe(0);
  });

  it("토벌전은 공격 횟수와 길드의 보스별 순위를 준다", () => {
    const standings = buildWeeklyCoinStandings(
      {
        ...empty,
        raid: {
          scores: [
            { guildId: 1, damage: 900, bossKind: "a", finalRank: null },
            { guildId: 2, damage: 500, bossKind: "a", finalRank: null },
            { guildId: 3, damage: 700, bossKind: "b", finalRank: null },
            { guildId: 4, damage: 0, bossKind: "b", finalRank: null },
          ],
          participants: [
            { userId: "u1", guildId: 1, attackCount: 5, bannedUntil: null },
            { userId: "u2", guildId: 2, attackCount: 1, bannedUntil: null },
            { userId: "u3", guildId: 3, attackCount: 3, bannedUntil: null },
            { userId: "u4", guildId: 4, attackCount: 0, bannedUntil: null },
          ],
        },
      },
      NOW,
    );

    expect(standings.get("u1")?.raid).toEqual({ value: 5, rank: 1 });
    expect(standings.get("u2")?.raid).toEqual({ value: 1, rank: 2 });
    // 다른 보스를 고른 길드는 그 보스 안에서 순위를 매긴다.
    expect(standings.get("u3")?.raid).toEqual({ value: 3, rank: 1 });
    // 공격하지 않은 사람은 표에 없다.
    expect(standings.has("u4")).toBe(false);
  });

  it("정산된 토벌전은 확정 순위를 쓴다", () => {
    const standings = buildWeeklyCoinStandings(
      {
        ...empty,
        raid: {
          scores: [
            { guildId: 1, damage: 900, bossKind: "a", finalRank: 2 },
            { guildId: 2, damage: 500, bossKind: "a", finalRank: 1 },
          ],
          participants: [
            { userId: "u1", guildId: 1, attackCount: 5, bannedUntil: null },
          ],
        },
      },
      NOW,
    );

    expect(standings.get("u1")?.raid.rank).toBe(2);
  });

  it("길드 점수가 없는 참가자는 순위 없이 공격 횟수만 센다", () => {
    const standings = buildWeeklyCoinStandings(
      {
        ...empty,
        raid: {
          scores: [],
          participants: [
            { userId: "u1", guildId: 9, attackCount: 2, bannedUntil: null },
          ],
        },
      },
      NOW,
    );

    expect(standings.get("u1")).toEqual({
      raid: { value: 2, rank: null },
      arena: { value: 0, rank: null },
      tower: { value: 0, rank: null },
      festival: { value: 0, rank: null },
    });
  });

  it("아레나는 판수와 레이팅 순위를 준다(같으면 승수, 그다음 먼저 도달한 쪽)", () => {
    const standings = buildWeeklyCoinStandings(
      {
        ...empty,
        arena: [
          { userId: "u1", rating: 1200, wins: 10, losses: 9, draws: 1, updatedAt: at(5), bannedUntil: null },
          { userId: "u2", rating: 1300, wins: 3, losses: 1, draws: 0, updatedAt: at(9), bannedUntil: null },
          { userId: "u3", rating: 1200, wins: 12, losses: 0, draws: 0, updatedAt: at(7), bannedUntil: null },
          { userId: "u4", rating: 1200, wins: 10, losses: 2, draws: 0, updatedAt: at(1), bannedUntil: null },
        ],
      },
      NOW,
    );

    expect(standings.get("u2")?.arena).toEqual({ value: 4, rank: 1 });
    expect(standings.get("u3")?.arena).toEqual({ value: 12, rank: 2 });
    expect(standings.get("u4")?.arena).toEqual({ value: 12, rank: 3 });
    expect(standings.get("u1")?.arena).toEqual({ value: 20, rank: 4 });
  });

  it("숙련의 탑은 그 주 최고층으로 매기고 같은 층이면 먼저 오른 쪽이 앞선다", () => {
    const standings = buildWeeklyCoinStandings(
      {
        ...empty,
        tower: [
          { userId: "u1", bestFloor: 52, reachedAt: at(30), bannedUntil: null },
          { userId: "u2", bestFloor: 60, reachedAt: at(50), bannedUntil: null },
          { userId: "u3", bestFloor: 52, reachedAt: at(10), bannedUntil: null },
        ],
      },
      NOW,
    );

    expect(standings.get("u2")?.tower).toEqual({ value: 60, rank: 1 });
    expect(standings.get("u3")?.tower).toEqual({ value: 52, rank: 2 });
    expect(standings.get("u1")?.tower).toEqual({ value: 52, rank: 3 });
  });

  it("생활 축제는 납품 횟수와 점수 순위를 준다", () => {
    const standings = buildWeeklyCoinStandings(
      {
        ...empty,
        festival: [
          { userId: "u1", score: 300, deliveries: 4, updatedAt: at(3), bannedUntil: null },
          { userId: "u2", score: 800, deliveries: 12, updatedAt: at(4), bannedUntil: null },
          { userId: "u3", score: 0, deliveries: 1, updatedAt: at(5), bannedUntil: null },
        ],
      },
      NOW,
    );

    expect(standings.get("u2")?.festival).toEqual({ value: 12, rank: 1 });
    expect(standings.get("u1")?.festival).toEqual({ value: 4, rank: 2 });
    // 점수 0은 순위에 들지 않지만 납품 횟수는 센다.
    expect(standings.get("u3")?.festival).toEqual({ value: 1, rank: null });
  });

  it("정지 중인 계정은 표에서 빠지고 뒤 순위가 당겨진다", () => {
    const standings = buildWeeklyCoinStandings(
      {
        raid: {
          scores: [{ guildId: 1, damage: 900, bossKind: "a", finalRank: null }],
          participants: [
            { userId: "banned", guildId: 1, attackCount: 5, bannedUntil: BAN },
            { userId: "u1", guildId: 1, attackCount: 5, bannedUntil: null },
          ],
        },
        arena: [
          { userId: "banned", rating: 2000, wins: 30, losses: 0, draws: 0, updatedAt: at(1), bannedUntil: BAN },
          { userId: "u1", rating: 1100, wins: 5, losses: 5, draws: 0, updatedAt: at(2), bannedUntil: null },
        ],
        tower: [
          { userId: "banned", bestFloor: 99, reachedAt: at(1), bannedUntil: BAN },
          { userId: "u1", bestFloor: 20, reachedAt: at(2), bannedUntil: null },
        ],
        festival: [
          { userId: "banned", score: 999, deliveries: 20, updatedAt: at(1), bannedUntil: BAN },
          { userId: "u1", score: 10, deliveries: 1, updatedAt: at(2), bannedUntil: null },
        ],
      },
      NOW,
    );

    expect(standings.has("banned")).toBe(false);
    expect(standings.get("u1")).toEqual({
      raid: { value: 5, rank: 1 },
      arena: { value: 10, rank: 1 },
      tower: { value: 20, rank: 1 },
      festival: { value: 1, rank: 1 },
    });
  });

  it("정지 기간이 끝난 계정은 다시 든다", () => {
    const standings = buildWeeklyCoinStandings(
      {
        ...empty,
        tower: [
          { userId: "u1", bestFloor: 20, reachedAt: at(2), bannedUntil: new Date("2027-01-01T00:00:00Z") },
        ],
      },
      NOW,
    );

    expect(standings.get("u1")?.tower).toEqual({ value: 20, rank: 1 });
  });
});
