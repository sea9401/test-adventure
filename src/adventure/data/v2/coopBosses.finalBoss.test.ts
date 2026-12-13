import { describe, expect, it } from "vitest";
import { COOP_BOSSES, coopBossForBattle, coopBossPortrait, coopBossRiskMax, coopBossSessionMaxHp } from "./coopBosses";
import { UNEXPLORED_BOSSES } from "./unexploredBosses";
import { UNEXPLORED_BOSS_RISK_MAX } from "./unexploredBossRisk";
import { UNEXPLORED_FINAL_BOSS_SEGMENT_ORDER } from "./unexploredFinalBoss";

const KING = COOP_BOSSES.unreached_king;
const MAX = KING.sharedMaxHp;

describe("미답의 왕 구간 전투", () => {
  it("구간마다 그 보스의 전투 몬스터와 같은 수치·스킬로 싸운다", () => {
    UNEXPLORED_FINAL_BOSS_SEGMENT_ORDER.forEach((bossId, index) => {
      // 구간 한가운데의 체력.
      const hp = Math.round(MAX * (1 - (index + 0.5) / 6));
      const king = coopBossForBattle(KING, hp);
      const source = coopBossForBattle(COOP_BOSSES[bossId], COOP_BOSSES[bossId].sharedMaxHp);
      expect(king.segment).toBe(index + 1);
      expect(king.monster.name).toBe("미답의 왕");
      expect(king.monster.hp).toBe(hp);
      for (const key of ["atk", "def", "magicDef", "spd", "accuracy", "evasionPct", "magicPenetration", "skill", "v2Skills", "tags"] as const) {
        expect(king.monster[key], `${bossId}.${key}`).toEqual(source.monster[key]);
      }
      expect(king.monster.image).toBe(UNEXPLORED_BOSSES[bossId].monster.image);
      expect(king.enrageNotes).toEqual([]);
    });
  });

  it("체력이 구간 경계를 넘으면 수치가 바뀐다", () => {
    const first = coopBossForBattle(KING, MAX);
    const justBefore = coopBossForBattle(KING, MAX - MAX / 6 + 1);
    const second = coopBossForBattle(KING, MAX - MAX / 6);
    expect(first.segment).toBe(1);
    expect(justBefore.segment).toBe(1);
    expect(second.segment).toBe(2);
    expect(second.monster.atk).not.toBe(first.monster.atk);
    expect(coopBossForBattle(KING, 1).segment).toBe(6);
  });

  it("위험도로 커진 세션은 그 세션의 최대 체력으로 구간을 나누고 능력치 배율도 받는다", () => {
    const sessionMax = coopBossSessionMaxHp(KING, 4);
    expect(sessionMax).toBe(MAX * 3);
    const options = { sharedMaxHp: sessionMax, riskTier: 4 };
    expect(coopBossForBattle(KING, sessionMax, options).segment).toBe(1);
    // 위험도 0의 최대 체력이면 이미 넷째 구간을 지난 것이 아니라, 커진 세션 기준으로 다섯째 구간이다.
    expect(coopBossForBattle(KING, MAX, options).segment).toBe(5);
    const plain = coopBossForBattle(KING, MAX / 12);
    const risky = coopBossForBattle(KING, sessionMax / 12, options);
    expect(risky.segment).toBe(plain.segment);
    expect(risky.monster.atk).toBeGreaterThan(plain.monster.atk);
  });

  it("MP 풀은 구간이 바뀌어도 세션 값을 이어 쓴다", () => {
    const fortress = coopBossForBattle(KING, Math.round(MAX * (1 - 3.5 / 6)), { bossMp: 40 });
    expect(fortress.segment).toBe(4);
    expect(fortress.monster.v2MaxMp).toBe(40);
  });

  it("여섯 보스와 협동 보스는 구간이 없고 결과가 그대로다", () => {
    for (const id of ["tracking_weapon", "immortal_berserker", "mountain_chief", "void_priest"] as const) {
      const result = coopBossForBattle(COOP_BOSSES[id], Math.round(COOP_BOSSES[id].sharedMaxHp / 2));
      expect(result).not.toHaveProperty("segment");
      expect(Object.keys(result).sort()).toEqual(["enrageNotes", "monster"]);
      expect(result.monster.name).toBe(COOP_BOSSES[id].name);
    }
  });
});

describe("협동 보스 그림", () => {
  it("미답의 왕은 목록과 상세에서 구간과 상관없이 자기 그림을, 나머지는 자기 그림을 쓴다", () => {
    const king = COOP_BOSSES.unreached_king;
    const max = king.sharedMaxHp;
    const own = "/images/monster/v2/unexplored-boss-unreached-king.webp";
    expect(king.base.image).toBe(own);
    expect(coopBossPortrait(king, max, max)).toBe(own);
    expect(coopBossPortrait(king, max * 0.75, max)).toBe(own);
    expect(coopBossPortrait(king, 0, max)).toBe(own);
    expect(coopBossPortrait(king)).toBe(own);
    const tracking = COOP_BOSSES.tracking_weapon;
    expect(coopBossPortrait(tracking, 1, 100)).toBe(tracking.base.image);
  });
});

describe("개인 보스 세션 체력과 DB 정수 범위", () => {
  it("최대 위험도에서도 세션 체력이 정수 열(int4)에 들어간다", () => {
    // coop_boss_sessions.hp, max_hp는 integer다. 체력을 올릴 때는 그 보스의 위험도 한도에서 이 범위를 넘기면 안 된다.
    // 미답의 왕은 체력이 커서 위험도 한도가 30이다(여섯 보스는 60).
    const INT4_MAX = 2_147_483_647;
    expect(coopBossRiskMax(COOP_BOSSES.unreached_king)).toBe(30);
    expect(coopBossRiskMax(COOP_BOSSES.tracking_weapon)).toBe(UNEXPLORED_BOSS_RISK_MAX);
    for (const kind of Object.values(COOP_BOSSES)) {
      if (kind.rewardMode !== "unexplored_personal") continue;
      expect(coopBossSessionMaxHp(kind, coopBossRiskMax(kind)), kind.id).toBeLessThanOrEqual(INT4_MAX);
      // 한도보다 높은 위험도를 넘겨도 한도의 체력으로 만든다.
      expect(coopBossSessionMaxHp(kind, 999), kind.id).toBe(coopBossSessionMaxHp(kind, coopBossRiskMax(kind)));
    }
  });
});
