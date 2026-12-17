import { describe, expect, it } from "vitest";
import { MUTANT_LINE_ASSUMPTIONS } from "@/adventure/data/v2/mutantLines";
import {
  measureResources, MUTANT_LINES, sampleJob, type MutantLineId,
} from "../../../../scripts/sim-v2-mutant-lines";

// 전체 비교표는 scripts/sim-v2-mutant-lines.ts 로 본다. 여기서는 짧게 돌려 크게 어긋난 변경만 잡는다.
const SEEDS = 2;

describe("변이자 세 갈래 밸런스", () => {
  it("같은 조건이면 같은 결과가 나온다", () => {
    expect(sampleJob("imago", "late", 1)).toEqual(sampleJob("imago", "late", 1));
  });

  it.each([
    // 6차 화력과 생존이 같은 능력치 또는 같은 역할의 기존 6차를 넘어서지 않는다.
    ["sacredtree", "stormbringer"],
    ["imago", "heavenlybow"],
    ["perfectsymbiote", "blackmoon"],
  ] as const)("%s 는 같은 능력치의 강한 6차보다 화력이 낮다", (jobId, rival) => {
    const mine = sampleJob(jobId, "late", SEEDS);
    const other = sampleJob(rival, "late", SEEDS);
    expect(mine.dps).toBeLessThan(other.dps);
    expect(mine.dps).toBeGreaterThan(other.dps * 0.15);
  });

  it("우화선이 쓰러지지 않는 빌드가 되지 않는다", () => {
    expect(sampleJob("imago", "late", SEEDS).survivalTicks).toBeLessThan(4_000);
  });

  it.each(Object.keys(MUTANT_LINES) as MutantLineId[])("%s 의 점수 가정이 잰 값과 크게 다르지 않다", (line) => {
    const measured = measureResources(line, 4, "late", SEEDS);
    const a = MUTANT_LINE_ASSUMPTIONS;
    if (line === "alraune") {
      expect(measured.bloomsPerAction / a.bloomsPerAction).toBeGreaterThan(0.7);
      expect(measured.bloomsPerAction / a.bloomsPerAction).toBeLessThan(1.5);
      expect(Math.abs(measured.sporesPerBloom - a.sporesPerBloom)).toBeLessThan(1.5);
    } else if (line === "insectkin") {
      // 짧은 사냥까지 감안해 가정은 장기전 실측보다 낮게 잡는다.
      expect(measured.averageMolt).toBeGreaterThanOrEqual(a.averageMolt);
      expect(measured.fullMoltUptime).toBeGreaterThanOrEqual(a.fullMoltUptime);
    } else {
      // 즉시 공격을 포함하므로 제 박자만 센 가정보다 크다.
      expect(measured.strikesPerAction).toBeGreaterThan(a.strikesPerAction * 0.8);
      expect(measured.symbiontSharePct).toBeLessThan(75);
    }
  });
});
