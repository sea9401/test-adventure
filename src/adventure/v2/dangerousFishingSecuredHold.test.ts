import { describe, expect, it } from "vitest";
import {
  DANGEROUS_BAITS,
  DANGEROUS_DEPTHS,
  DANGEROUS_FISH,
  DANGEROUS_ZONES,
  type DangerousBaitId,
  type DangerousFish,
} from "@/adventure/data/v2/dangerousFishing";
import {
  dangerousRealtimeModifiers,
  type DangerousRealtimeModifiers,
} from "./dangerousFishingRealtimeModifiers";
import {
  advanceDangerousRealtimeTick,
  createDangerousRealtimeState,
  dangerousRealtimeMinimumCatchTick,
  dangerousRealtimeTargetCalibration,
  dangerousRealtimeTargetTicks,
  dangerousRealtimeView,
  type DangerousRealtimeConfig,
  type DangerousRealtimeMode,
  type DangerousRealtimeState,
} from "./dangerousFishingRealtime";
import { dangerousRealtimeSecuredHoldMode } from "./dangerousFishingSecuredHold";

function fishConfig(
  fish: DangerousFish,
  seed: number,
  modifiers: DangerousRealtimeModifiers,
  maxTensionBonus = 0,
): DangerousRealtimeConfig {
  const base: DangerousRealtimeConfig = {
    seed,
    risk: Math.min(
      5,
      DANGEROUS_ZONES[fish.zoneId].baseRisk +
        DANGEROUS_DEPTHS[fish.depthId].riskBonus,
    ),
    targetKind: "fish",
    rarity: fish.rarity,
    behaviorPattern: [...fish.behaviorPattern],
    ...dangerousRealtimeTargetCalibration({
      stamina: fish.stamina,
      distance: fish.distance,
      baseTension: fish.baseTension,
      maxTensionBonus,
    }),
    maxTicks: 0,
    modifiers,
  };
  return { ...base, maxTicks: dangerousRealtimeTargetTicks(base) * 2 };
}

/** 건의 #909 계정의 장비: 레비아탄 낚싯대 +3·대소용돌이 릴 +3·입문 낚싯줄·심연 응축 미끼. */
function reportedModifiers(baitId: DangerousBaitId = "abyss_bait") {
  return dangerousRealtimeModifiers({
    fishingLevel: 100,
    baitId,
    reelPowerBonus: 5,
    staminaDamageBonus: 7,
    tensionControlBonus: 2,
    slackTolerance: 0,
    rodEnhancementLevel: 3,
    reelEnhancementLevel: 3,
    lineEnhancementLevel: 0,
  });
}
const REPORTED_MAX_TENSION_BONUS = 12;

function strongestModifiers(baitId: DangerousBaitId) {
  return dangerousRealtimeModifiers({
    fishingLevel: 100,
    baitId,
    reelPowerBonus: 7,
    staminaDamageBonus: 12,
    tensionControlBonus: 5,
    slackTolerance: 1,
    telegraphSteps: 1,
    rodEnhancementLevel: 3,
    reelEnhancementLevel: 3,
    lineEnhancementLevel: 3,
  });
}

/** 확보 전에는 장력을 안전 구간에 맞추며 감고, 확보 뒤에는 afterSecured가 정한다. */
function play(
  config: DangerousRealtimeConfig,
  afterSecured: (state: DangerousRealtimeState) => DangerousRealtimeMode,
) {
  let state = createDangerousRealtimeState(config);
  const bounds = dangerousRealtimeView(state, config);
  let securedTick: number | null = null;
  while (state.status === "active") {
    let mode: DangerousRealtimeMode;
    if (securedTick !== null) {
      mode = afterSecured(state);
    } else {
      const view = dangerousRealtimeView(state, config);
      const dangerous =
        (view.phase === "telegraph" || view.phase === "active") &&
        (view.behavior === "charge" || view.behavior === "dive");
      mode =
        state.tension <= bounds.safeTensionMin + 80
          ? "reel"
          : state.tension >= bounds.safeTensionMax - 80 || dangerous
            ? "release"
            : "reel";
    }
    state = advanceDangerousRealtimeTick(state, config, mode);
    if (
      securedTick === null &&
      state.status === "active" &&
      state.stamina === 0 &&
      state.distance === 0
    ) {
      securedTick = state.tick;
    }
  }
  return { state, securedTick };
}

function holdAfterSecured(config: DangerousRealtimeConfig) {
  return (state: DangerousRealtimeState) =>
    dangerousRealtimeSecuredHoldMode(state, config, 5) ?? state.mode;
}

function securedState(
  config: DangerousRealtimeConfig,
  patch: Partial<DangerousRealtimeState> = {},
): DangerousRealtimeState {
  return {
    ...createDangerousRealtimeState(config),
    tick: 10,
    stamina: 0,
    distance: 0,
    ...patch,
  };
}

describe("dangerousRealtimeSecuredHoldMode", () => {
  const config = fishConfig(
    DANGEROUS_FISH.thunder_ray,
    7,
    reportedModifiers(),
    REPORTED_MAX_TENSION_BONUS,
  );
  const view = dangerousRealtimeView(createDangerousRealtimeState(config), config);
  const middle = Math.floor((view.safeTensionMin + view.safeTensionMax) / 2);

  it("포획 확보 전이거나 조우가 끝났으면 관여하지 않는다", () => {
    const fighting = createDangerousRealtimeState(config);
    expect(dangerousRealtimeSecuredHoldMode(fighting, config, 5)).toBeNull();
    expect(
      dangerousRealtimeSecuredHoldMode(
        securedState(config, { distance: 1 }),
        config,
        5,
      ),
    ).toBeNull();
    expect(
      dangerousRealtimeSecuredHoldMode(
        securedState(config, { status: "caught" }),
        config,
        5,
      ),
    ).toBeNull();
  });

  it("확보 뒤 장력이 멈추는 옛 규칙(revision 3 이하)에는 관여하지 않는다", () => {
    for (const revision of [1, 2, 3] as const) {
      expect(
        dangerousRealtimeSecuredHoldMode(securedState(config), config, revision),
      ).toBeNull();
    }
  });

  it("안전 구간 가운데 위에서는 풀고, 아래쪽에서는 감고, 그 사이에서는 하던 대로 둔다", () => {
    for (const revision of [4, 5] as const) {
      expect(
        dangerousRealtimeSecuredHoldMode(
          securedState(config, { tension: view.safeTensionMax, mode: "reel" }),
          config,
          revision,
        ),
      ).toBe("release");
      expect(
        dangerousRealtimeSecuredHoldMode(
          securedState(config, { tension: view.safeTensionMin, mode: "release" }),
          config,
          revision,
        ),
      ).toBe("reel");
      for (const mode of ["reel", "release"] as const) {
        expect(
          dangerousRealtimeSecuredHoldMode(
            securedState(config, { tension: middle - 20, mode }),
            config,
            revision,
          ),
        ).toBe(mode);
      }
    }
  });

  it("건의 #909 장비로 뇌광 가오리를 확보한 뒤 손을 떼거나 계속 누르면 대기 중에 놓친다", () => {
    let released = 0;
    let reeled = 0;
    for (let seed = 1; seed <= 40; seed += 1) {
      const rayConfig = fishConfig(
        DANGEROUS_FISH.thunder_ray,
        seed,
        reportedModifiers(),
        REPORTED_MAX_TENSION_BONUS,
      );
      const letGo = play(rayConfig, () => "release");
      const keptReeling = play(rayConfig, () => "reel");
      expect(letGo.securedTick, `seed ${seed}`).not.toBeNull();
      if (letGo.state.status === "hook_lost") released += 1;
      if (keptReeling.state.status === "line_broken") reeled += 1;
    }
    expect(released).toBeGreaterThan(0);
    expect(reeled).toBeGreaterThan(0);
  });

  it("건의 #909 장비로 뇌광 가오리를 확보하면 최소 연출 시간에 포획이 확정된다", () => {
    for (let seed = 1; seed <= 40; seed += 1) {
      const rayConfig = fishConfig(
        DANGEROUS_FISH.thunder_ray,
        seed,
        reportedModifiers(),
        REPORTED_MAX_TENSION_BONUS,
      );
      const held = play(rayConfig, holdAfterSecured(rayConfig));
      const minimumCatchTick = dangerousRealtimeMinimumCatchTick(
        held.state.targetTicks,
      );
      expect(held.securedTick, `seed ${seed}`).not.toBeNull();
      expect(held.securedTick, `seed ${seed}`).toBeLessThan(minimumCatchTick);
      expect(held.state.status, `seed ${seed}`).toBe("caught");
      expect(held.state.tick, `seed ${seed}`).toBe(minimumCatchTick);
    }
  });

  it("모든 어종·미끼에서 확보한 포획은 대기 중에 사라지지 않는다", () => {
    const baits = Object.keys(DANGEROUS_BAITS) as DangerousBaitId[];
    let securedRuns = 0;
    for (const fish of Object.values(DANGEROUS_FISH)) {
      for (const baitId of baits) {
        for (const [label, modifiers, bonus] of [
          ["reported", reportedModifiers(baitId), REPORTED_MAX_TENSION_BONUS],
          ["strongest", strongestModifiers(baitId), 31],
        ] as const) {
          for (let seed = 1; seed <= 6; seed += 1) {
            const sweepConfig = fishConfig(fish, seed, modifiers, bonus);
            const held = play(sweepConfig, holdAfterSecured(sweepConfig));
            if (held.securedTick === null) continue;
            securedRuns += 1;
            expect(
              held.state.status,
              `${fish.id}/${baitId}/${label}/seed${seed}`,
            ).toBe("caught");
          }
        }
      }
    }
    expect(securedRuns).toBeGreaterThan(500);
  });
});
