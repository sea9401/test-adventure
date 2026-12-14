import { describe, expect, it } from "vitest";
import {
  MASTERY_TOWER_MAX_FLOOR,
  MASTERY_TOWER_REWARD_MAX_FLOOR,
  clearMasteryTowerFloor,
  creditMasteryTowerCheckpointStart,
  failMasteryTowerRun,
  markMasteryTowerEntryStaminaPaid,
  masteryTowerAttemptLog,
  masteryTowerClaimPreview,
  masteryTowerCheckpointStartFloor,
  masteryTowerEntryStaminaCost,
  masteryTowerFloorReward,
  masteryTowerGuardianForFloor,
  masteryTowerGuardianPreview,
  masteryTowerRequiredPower,
  masteryTowerStartFloors,
  parseMasteryTowerState,
  resetMasteryTowerDailyProgress,
  resolveMasteryTowerAttemptFloor,
  rolloverMasteryTowerState,
} from "./masteryTower";

describe("masteryTower", () => {
  it("50층 보상을 유지한 채 도전 상한을 150층으로 확장한다", () => {
    expect(MASTERY_TOWER_MAX_FLOOR).toBe(150);
    expect(MASTERY_TOWER_REWARD_MAX_FLOOR).toBe(50);
    expect(masteryTowerFloorReward(51)).toBe(2_400);
    expect(masteryTowerFloorReward(100)).toBe(2_400);
    expect(masteryTowerFloorReward(150)).toBe(2_400);
  });

  it("101층부터 150층까지 100층 105,000에서 150층 950,000으로 오르는 지수 난이도를 적용한다", () => {
    expect(masteryTowerRequiredPower(101)).toBe(109_730);
    expect(masteryTowerRequiredPower(110)).toBe(163_120);
    expect(masteryTowerRequiredPower(120)).toBe(253_400);
    expect(masteryTowerRequiredPower(130)).toBe(393_650);
    expect(masteryTowerRequiredPower(140)).toBe(611_530);
    expect(masteryTowerRequiredPower(150)).toBe(950_000);
    for (let floor = 100; floor < 150; floor += 1) {
      expect(masteryTowerRequiredPower(floor + 1)).toBeGreaterThan(
        masteryTowerRequiredPower(floor),
      );
    }
  });

  it("110층부터 150층까지 10층마다 60~100층 보스의 기믹을 이어 받은 새 보스를 배치한다", () => {
    for (const [floor, template, name, gimmickName] of [
      [110, 60, "핏빛 집행관", "집행 연격"],
      [120, 70, "비전 대심판관", "비전 대판결"],
      [130, 80, "추격의 그림자", "그림자 추격"],
      [140, 90, "영원의 수문장", "영원의 성벽"],
      [150, 100, "탑의 주인", "정점의 시험"],
    ] as const) {
      const boss = masteryTowerGuardianPreview(floor);
      const base = masteryTowerGuardianPreview(template);
      expect(boss).toMatchObject({
        name,
        gimmickName,
        atkType: base.atkType,
        skills: base.skills,
        bonusAttackChancePct: base.bonusAttackChancePct,
      });
      expect(boss.gimmickDescription).toBeTruthy();
      expect(boss.hp).toBeGreaterThan(base.hp);
      expect(boss.atk).toBeGreaterThan(base.atk);
    }
    expect(masteryTowerGuardianPreview(150).gimmickDescription).toContain("최종 시험");
    expect(masteryTowerGuardianPreview(100).gimmickDescription).not.toContain("최종");
  });

  it("101~149층의 10층 단위가 아닌 층은 보스 기믹 없는 수호자다", () => {
    for (const floor of [101, 105, 119, 149]) {
      expect(masteryTowerGuardianPreview(floor).gimmickName).toBeNull();
    }
  });

  it("1~100층 수호자는 확장 전과 같다", () => {
    expect(masteryTowerGuardianPreview(99)).toMatchObject({
      name: "최심층 수호자",
      hp: 800_366,
      atk: 71_381,
      spd: 748,
    });
    expect(masteryTowerGuardianPreview(100)).toMatchObject({
      name: "탑의 초월자",
      hp: 1_525_968,
      atk: 117_518,
      spd: 1_057,
    });
  });

  it("51층부터 100층까지 미래 성장용 지수 난이도를 적용한다", () => {
    expect(masteryTowerRequiredPower(50)).toBe(5_100);
    expect(masteryTowerRequiredPower(51)).toBe(5_420);
    expect(masteryTowerRequiredPower(60)).toBe(9_340);
    expect(masteryTowerRequiredPower(70)).toBe(17_100);
    expect(masteryTowerRequiredPower(80)).toBe(31_310);
    expect(masteryTowerRequiredPower(90)).toBe(57_340);
    expect(masteryTowerRequiredPower(100)).toBe(105_000);
  });

  it("층별 일일 보상은 뒤쪽 층일수록 더 크게 늘고 50층은 2400이다", () => {
    expect(masteryTowerFloorReward(5)).toBe(100);
    expect(masteryTowerFloorReward(10)).toBe(200);
    expect(masteryTowerFloorReward(20)).toBe(500);
    expect(masteryTowerFloorReward(30)).toBe(950);
    expect(masteryTowerFloorReward(40)).toBe(1550);
    expect(masteryTowerFloorReward(50)).toBe(2400);
  });

  it("첫 도달 보너스는 미수령 milestone 만 합산한다", () => {
    const preview = masteryTowerClaimPreview({
      date: "2026-07-03",
      todayBestFloor: 50,
      runFloor: 50,
      claimed: false,
      lifetimeBestFloor: 50,
      firstClearRewardsClaimed: [10],
    });
    expect(preview).toEqual({
      base: 2400,
      firstClearBonus: 1400,
      total: 3800,
      newlyClaimedMilestones: [20, 30, 40, 50],
    });
  });

  it("날짜가 바뀌면 오늘 최고층/수령 상태만 초기화한다", () => {
    expect(
      parseMasteryTowerState(
        {
          date: "2026-07-02",
          todayBestFloor: 18,
          runFloor: 16,
          claimed: true,
          lifetimeBestFloor: 22,
          firstClearRewardsClaimed: [10, 20],
          cooldownUntil: 123456,
        },
        "2026-07-03",
      ),
    ).toEqual({
      date: "2026-07-03",
      todayBestFloor: 0,
      runFloor: 0,
      claimed: false,
      lifetimeBestFloor: 22,
      firstClearRewardsClaimed: [10, 20],
      weekStartedAt: "2026-06-29",
      weekBestFloor: 0,
      entryStaminaPaid: false,
    });
  });

  it("날짜 변경 시 전날 미수령 기본 보상과 첫 달성 보너스를 자동 정산한다", () => {
    const rollover = rolloverMasteryTowerState(
      {
        date: "2026-07-02",
        todayBestFloor: 18,
        runFloor: 16,
        claimed: false,
        lifetimeBestFloor: 22,
        firstClearRewardsClaimed: [],
        entryStaminaPaid: true,
      },
      "2026-07-03",
    );

    expect(rollover).toEqual({
      rolledOver: true,
      reward: {
        base: 440,
        firstClearBonus: 100,
        total: 540,
        newlyClaimedMilestones: [10],
        previousDate: "2026-07-02",
        previousBestFloor: 18,
      },
      tower: {
        date: "2026-07-03",
        todayBestFloor: 0,
        runFloor: 0,
        claimed: false,
        lifetimeBestFloor: 22,
        firstClearRewardsClaimed: [10],
        weekStartedAt: "2026-06-29",
        weekBestFloor: 0,
        entryStaminaPaid: false,
      },
    });
  });

  it("이미 수령한 전날 상태는 날짜만 넘기고 추가 보상을 만들지 않는다", () => {
    const rollover = rolloverMasteryTowerState(
      {
        date: "2026-07-02",
        todayBestFloor: 20,
        runFloor: 20,
        claimed: true,
        lifetimeBestFloor: 20,
        firstClearRewardsClaimed: [10, 20],
      },
      "2026-07-03",
    );

    expect(rollover.reward).toBeNull();
    expect(rollover.tower).toMatchObject({
      date: "2026-07-03",
      todayBestFloor: 0,
      firstClearRewardsClaimed: [10, 20],
    });
  });

  it("같은 날짜에 정산을 다시 실행해도 보상을 만들지 않는다", () => {
    const first = rolloverMasteryTowerState(
      {
        date: "2026-07-02",
        todayBestFloor: 10,
        claimed: false,
        lifetimeBestFloor: 10,
        firstClearRewardsClaimed: [],
      },
      "2026-07-03",
    );
    const duplicate = rolloverMasteryTowerState(first.tower, "2026-07-03");

    expect(duplicate.rolledOver).toBe(false);
    expect(duplicate.reward).toBeNull();
  });

  it("당일 첫 입장만 스태미나 200을 받고 이후 재도전은 무료다", () => {
    const state = parseMasteryTowerState(null, "2026-07-20");
    expect(masteryTowerEntryStaminaCost(state)).toBe(200);
    expect(
      masteryTowerEntryStaminaCost(markMasteryTowerEntryStaminaPaid(state)),
    ).toBe(0);
  });

  it("입장 비용이 면제되면 첫 입장도 스태미나를 받지 않는다", () => {
    const state = parseMasteryTowerState(null, "2026-07-20");
    expect(masteryTowerEntryStaminaCost(state, { waived: true })).toBe(0);
    expect(masteryTowerEntryStaminaCost(state, { waived: false })).toBe(200);
  });

  it("저장된 당일 입장료 납부 여부는 유지하고 날짜 변경 시 초기화한다", () => {
    const paid = parseMasteryTowerState(
      { date: "2026-07-20", entryStaminaPaid: true },
      "2026-07-20",
    );
    expect(paid.entryStaminaPaid).toBe(true);
    expect(
      parseMasteryTowerState(paid, "2026-07-21").entryStaminaPaid,
    ).toBe(false);
  });

  it("요구 전투력은 층이 오를수록 증가한다", () => {
    expect(masteryTowerRequiredPower(1)).toBeGreaterThan(0);
    expect(masteryTowerRequiredPower(10)).toBeLessThan(
      masteryTowerRequiredPower(20),
    );
    expect(masteryTowerRequiredPower(20)).toBeLessThan(
      masteryTowerRequiredPower(30),
    );
    expect(masteryTowerRequiredPower(30)).toBeLessThan(
      masteryTowerRequiredPower(50),
    );
  });

  it("수호자는 층이 오를수록 실제 전투 스탯과 기믹이 강화된다", () => {
    const low = masteryTowerGuardianPreview(5);
    const mid = masteryTowerGuardianPreview(15);
    const high = masteryTowerGuardianPreview(50);
    expect(low.hp).toBeLessThan(mid.hp);
    expect(mid.hp).toBeLessThan(high.hp);
    expect(low.atk).toBeLessThan(mid.atk);
    expect(mid.atk).toBeLessThan(high.atk);
    expect(low.skills).toHaveLength(0);
    expect(mid.skills.length).toBeGreaterThan(0);
    expect(high.skills.length).toBeGreaterThan(mid.skills.length);
    expect(high.bonusAttackChancePct).toBeGreaterThan(0);
  });

  it("30/40/50층 수호자는 전용 이름과 기믹을 가진다", () => {
    expect(masteryTowerRequiredPower(10)).toBe(390);
    expect(masteryTowerRequiredPower(20)).toBe(1200);
    expect(masteryTowerRequiredPower(30)).toBe(2500);
    expect(masteryTowerRequiredPower(40)).toBe(3800);
    expect(masteryTowerRequiredPower(50)).toBe(5100);

    expect(masteryTowerGuardianPreview(30)).toMatchObject({
      name: "탑의 숙련자",
      gimmickName: "집중 방패",
      skills: ["mob_crushing_blow", "mob_savage_roar", "mob_rending_claw"],
    });
    expect(masteryTowerGuardianPreview(40)).toMatchObject({
      name: "침묵의 교관",
      gimmickName: "침묵 압박",
      atkType: "magic",
      skills: ["mob_arcane_burst", "mob_chilling_touch", "mob_venom_bite"],
    });
    expect(masteryTowerGuardianPreview(50)).toMatchObject({
      name: "정점의 대련자",
      gimmickName: "삼중 시험",
      atkType: "magic",
      skills: [
        "mob_arcane_nova",
        "mob_savage_roar",
        "mob_crushing_blow",
        "mob_chilling_touch",
      ],
    });
  });

  it("60층부터 100층까지 10층마다 고정 도전 보스를 배치한다", () => {
    expect(masteryTowerGuardianPreview(60)).toMatchObject({
      name: "심연의 처형자",
      atkType: "physical",
      skills: ["mob_crushing_blow", "mob_savage_roar", "mob_rending_claw"],
    });
    expect(masteryTowerGuardianPreview(70)).toMatchObject({
      name: "비전 재판관",
      atkType: "magic",
      skills: ["mob_arcane_nova", "mob_chilling_touch", "mob_venom_bite"],
    });
    expect(masteryTowerGuardianPreview(80)).toMatchObject({
      name: "추격의 환영",
      skills: ["mob_savage_roar", "mob_crushing_blow", "mob_chilling_touch"],
    });
    expect(masteryTowerGuardianPreview(90)).toMatchObject({
      name: "불멸의 문지기",
      skills: ["mob_crushing_blow", "mob_rending_claw", "mob_savage_roar"],
    });
    expect(masteryTowerGuardianPreview(100)).toMatchObject({
      name: "탑의 초월자",
      atkType: "magic",
      bonusAttackChancePct: 500,
      skills: [
        "mob_arcane_nova",
        "mob_savage_roar",
        "mob_crushing_blow",
        "mob_chilling_touch",
      ],
    });
    expect(masteryTowerGuardianPreview(80).spd).toBeGreaterThan(
      masteryTowerGuardianPreview(70).spd,
    );
    expect(masteryTowerGuardianPreview(90).def).toBeGreaterThan(
      masteryTowerGuardianPreview(80).def,
    );
  });

  it("수호자 전투 몬스터는 드랍/경험치 없이 생성된다", () => {
    const guardian = masteryTowerGuardianForFloor(25);
    expect(guardian.exp).toBe(0);
    expect(guardian.drops).toEqual([]);
    expect(guardian.directActionSpd).toBe(true);
    expect(guardian.v2Skills?.equipped.length).toBeGreaterThan(0);
  });

  it("관리자 일일 초기화는 오늘 진행만 초기화하고 영구 기록은 유지한다", () => {
    expect(
      resetMasteryTowerDailyProgress({
        date: "2026-07-03",
        todayBestFloor: 18,
        runFloor: 18,
        claimed: true,
        lifetimeBestFloor: 24,
        firstClearRewardsClaimed: [10, 20],
      }),
    ).toEqual({
      date: "2026-07-03",
      todayBestFloor: 0,
      runFloor: 0,
      claimed: false,
      lifetimeBestFloor: 24,
      firstClearRewardsClaimed: [10, 20],
      entryStaminaPaid: false,
    });
  });

  it("도전 로그는 성공 판정과 보상 프리뷰를 포함한다", () => {
    const log = masteryTowerAttemptLog({
      floor: 10,
      success: true,
      tower: {
        date: "2026-07-03",
        todayBestFloor: 10,
        runFloor: 10,
        claimed: false,
        lifetimeBestFloor: 10,
        firstClearRewardsClaimed: [],
      },
      claimPreview: {
        base: 200,
        firstClearBonus: 100,
        total: 300,
        newlyClaimedMilestones: [10],
      },
      turns: 7,
      playerHp: 1200,
      playerMaxHp: 1500,
      enemyHp: 0,
      enemyMaxHp: 3000,
    });
    expect(log.map((entry) => entry.kind)).toContain("success");
    expect(log.at(-1)?.text).toContain("300");
  });

  it("도전 로그는 실패 시 수호자 잔여 HP를 표시한다", () => {
    const log = masteryTowerAttemptLog({
      floor: 20,
      success: false,
      tower: {
        date: "2026-07-03",
        todayBestFloor: 19,
        runFloor: 19,
        claimed: false,
        lifetimeBestFloor: 19,
        firstClearRewardsClaimed: [10],
      },
      claimPreview: {
        base: 0,
        firstClearBonus: 0,
        total: 0,
        newlyClaimedMilestones: [],
      },
      turns: 12,
      playerHp: 0,
      playerMaxHp: 1800,
      enemyHp: 850,
      enemyMaxHp: 4200,
    });
    expect(log.map((entry) => entry.kind)).toContain("fail");
    expect(log.some((entry) => entry.text.includes("850"))).toBe(true);
  });

  it("50층 연습 로그는 추가 보상 없이 기록 유지 전투임을 표시한다", () => {
    const log = masteryTowerAttemptLog({
      floor: 50,
      success: true,
      practice: true,
      tower: {
        date: "2026-08-09",
        todayBestFloor: 50,
        runFloor: 50,
        claimed: false,
        lifetimeBestFloor: 50,
        firstClearRewardsClaimed: [],
      },
      claimPreview: {
        base: 2_400,
        firstClearBonus: 1_500,
        total: 3_900,
        newlyClaimedMilestones: [10, 20, 30, 40, 50],
      },
    });

    expect(log.some((entry) => entry.text.includes("연습 승리"))).toBe(true);
    expect(log.some((entry) => entry.text.includes("기록 및 보상 변동 없음"))).toBe(
      true,
    );
    expect(log.some((entry) => entry.kind === "reward")).toBe(false);
  });

  it("패배하면 오늘 최고 기록은 유지하고 현재 등반만 초기화한다", () => {
    const cleared = clearMasteryTowerFloor(
      {
        date: "2026-07-03",
        todayBestFloor: 7,
        runFloor: 7,
        claimed: false,
        lifetimeBestFloor: 12,
        firstClearRewardsClaimed: [10],
        weekStartedAt: "2026-06-29",
        weekBestFloor: 7,
      },
      8,
    );

    expect(cleared).toEqual({
      date: "2026-07-03",
      todayBestFloor: 8,
      runFloor: 8,
      claimed: false,
      lifetimeBestFloor: 12,
      firstClearRewardsClaimed: [10],
      weekStartedAt: "2026-06-29",
      weekBestFloor: 8,
    });

    expect(failMasteryTowerRun(cleared, 1000)).toEqual({
      date: "2026-07-03",
      todayBestFloor: 8,
      runFloor: 0,
      claimed: false,
      lifetimeBestFloor: 12,
      firstClearRewardsClaimed: [10],
      weekStartedAt: "2026-06-29",
      weekBestFloor: 8,
      cooldownUntil: 31_000,
    });
  });

  it("기존 저장 최고층으로 최근 10층 체크포인트의 다음 층을 계산한다", () => {
    for (const [weekBestFloor, expected] of [
      [0, null],
      [9, null],
      [10, 11],
      [37, 31],
      [50, 51],
      [90, 91],
      [100, 101],
      [139, 131],
      [149, 141],
      [150, 141],
    ] as const) {
      const state = parseMasteryTowerState(
        {
          date: "2026-08-09",
          weekStartedAt: "2026-08-03",
          weekBestFloor,
        },
        "2026-08-09",
        "2026-08-03",
      );
      expect(masteryTowerCheckpointStartFloor(state)).toBe(expected);
    }
  });

  it("새 등반은 1층과 최근 체크포인트만 시작할 수 있다", () => {
    const state = parseMasteryTowerState(
      {
        date: "2026-08-09",
        weekStartedAt: "2026-08-03",
        weekBestFloor: 37,
      },
      "2026-08-09",
      "2026-08-03",
    );

    expect(masteryTowerStartFloors(state)).toEqual([1, 31]);
    expect(resolveMasteryTowerAttemptFloor(state, 1)).toEqual({ ok: true, floor: 1 });
    expect(resolveMasteryTowerAttemptFloor(state, 31)).toEqual({ ok: true, floor: 31 });
    expect(resolveMasteryTowerAttemptFloor(state, 27)).toEqual({
      ok: false,
      error: "invalid_start_floor",
    });
    expect(resolveMasteryTowerAttemptFloor(state, 31.5)).toEqual({
      ok: false,
      error: "invalid_start_floor",
    });
  });

  it.each(["2026-09-20", "2026-09-21"])(
    "%s 날짜 정산 후 시작층 없는 이어 하기는 보존된 체크포인트에서 시작한다",
    (date) => {
      const { tower } = rolloverMasteryTowerState({
        date: "2026-09-19",
        todayBestFloor: 85,
        runFloor: 85,
        lifetimeBestFloor: 85,
        weekStartedAt: "2026-09-14",
        weekBestFloor: 85,
        claimed: true,
        entryStaminaPaid: true,
      }, date);

      expect(resolveMasteryTowerAttemptFloor(tower)).toEqual({ ok: true, floor: 81 });
      expect(resolveMasteryTowerAttemptFloor(tower, 1)).toEqual({ ok: true, floor: 1 });
      expect(masteryTowerClaimPreview(tower).total).toBe(0);
      expect(masteryTowerEntryStaminaCost(tower)).toBe(200);
    },
  );

  it("주간 기록이 초기화된 저장도 시작층을 생략하면 역대 기록으로 입장한다", () => {
    const tower = parseMasteryTowerState({
      date: "2026-09-21",
      lifetimeBestFloor: 85,
      weekStartedAt: "2026-09-21",
      weekBestFloor: 0,
    }, "2026-09-21");

    expect(resolveMasteryTowerAttemptFloor(tower)).toEqual({ ok: true, floor: 81 });
  });

  it("79층 패배 후 기본 재입장은 기존 80층 체크포인트를 사용한다", () => {
    const tower = failMasteryTowerRun(parseMasteryTowerState({
      date: "2026-09-21",
      todayBestFloor: 78,
      runFloor: 78,
      lifetimeBestFloor: 85,
      weekBestFloor: 78,
      entryStaminaPaid: true,
    }, "2026-09-21"), 1_000);

    expect(resolveMasteryTowerAttemptFloor(tower)).toEqual({ ok: true, floor: 81 });
    expect(tower.todayBestFloor).toBe(78);
    expect(masteryTowerEntryStaminaCost(tower)).toBe(0);
  });

  it("체크포인트에서 시작하면 바로 아래층까지 오늘 기록으로 인정한다", () => {
    const fresh = parseMasteryTowerState({
      date: "2026-10-16",
      lifetimeBestFloor: 75,
      weekBestFloor: 75,
      entryStaminaPaid: true,
    }, "2026-10-16");

    const credited = creditMasteryTowerCheckpointStart(fresh, 71);
    expect(credited.todayBestFloor).toBe(70);
    expect(credited.runFloor).toBe(0);
    expect(credited.lifetimeBestFloor).toBe(75);
    expect(credited.weekBestFloor).toBe(75);

    // 71층에서 바로 패배해도 70층 기준 보상은 남는다.
    const failed = failMasteryTowerRun(credited, 1_000);
    expect(failed.todayBestFloor).toBe(70);
    expect(masteryTowerClaimPreview(failed).base).toBe(2_400);
  });

  it("체크포인트 인정은 오늘 더 높은 기록을 낮추지 않고 1층 시작·이어 하기에는 적용하지 않는다", () => {
    const base = parseMasteryTowerState({
      date: "2026-10-16",
      lifetimeBestFloor: 45,
    }, "2026-10-16");

    expect(creditMasteryTowerCheckpointStart(base, 41).todayBestFloor).toBe(40);
    expect(creditMasteryTowerCheckpointStart(base, 1)).toEqual(base);
    expect(
      creditMasteryTowerCheckpointStart({ ...base, todayBestFloor: 44 }, 41)
        .todayBestFloor,
    ).toBe(44);

    const running = { ...base, runFloor: 42, todayBestFloor: 42 };
    expect(creditMasteryTowerCheckpointStart(running, 43)).toEqual(running);
  });

  it("체크포인트가 없는 새 등반은 시작층을 생략해도 1층에서 시작한다", () => {
    const tower = parseMasteryTowerState(null, "2026-09-21");

    expect(resolveMasteryTowerAttemptFloor(tower)).toEqual({ ok: true, floor: 1 });
  });

  it("진행 중인 등반은 시작 층 변경 없이 다음 층만 이어간다", () => {
    const state = parseMasteryTowerState(
      {
        date: "2026-08-09",
        runFloor: 12,
        weekStartedAt: "2026-08-03",
        weekBestFloor: 37,
      },
      "2026-08-09",
      "2026-08-03",
    );

    expect(masteryTowerStartFloors(state)).toEqual([]);
    expect(resolveMasteryTowerAttemptFloor(state)).toEqual({ ok: true, floor: 13 });
    expect(resolveMasteryTowerAttemptFloor(state, 1)).toEqual({
      ok: false,
      error: "invalid_start_floor",
    });
  });

  it("기존 50층 완료 기록은 51층 도전으로 이어진다", () => {
    const state = parseMasteryTowerState(
      {
        date: "2026-08-09",
        todayBestFloor: 50,
        runFloor: 50,
        lifetimeBestFloor: 50,
        weekStartedAt: "2026-08-03",
        weekBestFloor: 50,
      },
      "2026-08-09",
      "2026-08-03",
    );

    expect(resolveMasteryTowerAttemptFloor(state)).toEqual({
      ok: true,
      floor: 51,
    });
    expect(resolveMasteryTowerAttemptFloor(state, 50)).toEqual({
      ok: false,
      error: "invalid_start_floor",
    });
  });

  it("50층 이후 일반 도전 패배도 이번 등반만 초기화한다", () => {
    const completed = parseMasteryTowerState(
      {
        date: "2026-08-09",
        todayBestFloor: 50,
        runFloor: 50,
        claimed: true,
        lifetimeBestFloor: 50,
        firstClearRewardsClaimed: [10, 20, 30, 40, 50],
        weekStartedAt: "2026-08-03",
        weekBestFloor: 50,
        entryStaminaPaid: true,
      },
      "2026-08-09",
      "2026-08-03",
    );

    expect(failMasteryTowerRun(completed, 1_000)).toEqual({
      ...completed,
      runFloor: 0,
      cooldownUntil: 31_000,
    });
  });

  it("이미 주간 초기화된 계정도 역대 최고층 체크포인트에서 시작한다", () => {
    const state = parseMasteryTowerState({
      date: "2026-08-10",
      lifetimeBestFloor: 100,
      weekStartedAt: "2026-08-10",
      weekBestFloor: 0,
    }, "2026-08-10");
    expect(masteryTowerStartFloors(state)).toEqual([1, 101]);
    expect(resolveMasteryTowerAttemptFloor(state, 101)).toEqual({ ok: true, floor: 101 });
    expect(masteryTowerClaimPreview(state).total).toBe(0);
  });

  it("월요일에도 최고층 체크포인트를 유지한다", () => {
    const monday = parseMasteryTowerState(
      {
        date: "2026-08-09",
        todayBestFloor: 37,
        runFloor: 37,
        claimed: true,
        lifetimeBestFloor: 44,
        firstClearRewardsClaimed: [10, 20, 30, 40],
        weekStartedAt: "2026-08-03",
        weekBestFloor: 37,
      },
      "2026-08-10",
      "2026-08-10",
    );

    expect(masteryTowerStartFloors(monday)).toEqual([1, 41]);
    expect(monday).toMatchObject({
      date: "2026-08-10",
      todayBestFloor: 0,
      runFloor: 0,
      claimed: false,
      lifetimeBestFloor: 44,
      firstClearRewardsClaimed: [10, 20, 30, 40],
      weekStartedAt: "2026-08-10",
      weekBestFloor: 37,
    });
  });

  it("승리하면 저장 최고층을 올리고 패배해도 유지한다", () => {
    const state = parseMasteryTowerState(
      {
        date: "2026-08-09",
        weekStartedAt: "2026-08-03",
        weekBestFloor: 20,
      },
      "2026-08-09",
      "2026-08-03",
    );
    const cleared = clearMasteryTowerFloor(state, 21);

    expect(cleared.weekBestFloor).toBe(21);
    expect(failMasteryTowerRun(cleared, 1_000).weekBestFloor).toBe(21);
  });
});
