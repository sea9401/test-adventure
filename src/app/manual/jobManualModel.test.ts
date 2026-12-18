import { describe, expect, it } from "vitest";
import {
  V2_JOB_LIST,
} from "@/adventure/data/v2/v2JobCatalog";
import { V2_SKILLS } from "@/adventure/data/v2/v2Skills";
import { skillsForJob } from "@/adventure/data/v2/v2SkillsByJob";
import { jobCultivationProfile } from "@/adventure/v2/jobExplorer";
import {
  buildJobManualEntry,
  buildJobManualIndex,
  jobManualStaticParams,
} from "./jobManualModel";

describe("job manual model", () => {
  it("includes every catalog job and static route exactly once", () => {
    const index = buildJobManualIndex();

    expect(index.map((job) => job.id)).toEqual(
      V2_JOB_LIST.map((job) => job.id),
    );
    expect(new Set(index.map((job) => job.id)).size).toBe(V2_JOB_LIST.length);
    expect(jobManualStaticParams()).toEqual(
      V2_JOB_LIST.map((job) => ({ jobId: job.id })),
    );
  });

  it("links the golem lineage under the mutant line", () => {
    const golem = buildJobManualEntry("golem");
    expect(golem!.nextJobs.map((job) => job.name)).toEqual(["바위투사"]);
    const primeval = buildJobManualEntry("primevalgolem");
    expect(primeval!.classification.line).toBe("mutant");
    expect(primeval!.prerequisites.map((job) => job.name)).toEqual(["산맥골렘"]);
    expect(primeval!.skills.map((skill) => skill.name)).toEqual([
      "태고의 붕괴",
      "대지의 정점",
    ]);
  });

  it.each([
    ["alraune", "홀씨"], ["sacredtree", "홀씨"], ["insectkin", "허물"],
    ["imago", "허물"], ["symbiote", "공생체"], ["perfectsymbiote", "공생체"],
  ])("explains the resource of the %s line", (jobId, resource) => {
    const entry = buildJobManualEntry(jobId);
    expect(entry!.classification.line).toBe("mutant");
    expect(entry!.guide?.rules.join(" ")).toContain(resource);
  });

  it("builds forward and reverse links for a hybrid job", () => {
    const templar = buildJobManualEntry("templar");

    expect(templar).not.toBeNull();
    expect(templar!.prerequisites.map((job) => job.name)).toEqual([
      "기사",
      "사제",
    ]);
    expect(templar!.classification.line).toBe("hybrid");
    expect(templar!.nextJobs.map((job) => job.name)).toContain("성전사");
  });

  it("expands primordial spell variants and equipped synergies", () => {
    const primordial = buildJobManualEntry("primordialmage");
    const skill = primordial?.skills.find((entry) => entry.name === "태초회귀");

    expect(skill?.variants[0]?.name).toBe("개벽·오원소 회귀");
    expect(skill?.variants[0]?.requiredEquippedSkillNames).toContain("홍련술");
    expect(
      skill?.synergies.some(
        (entry) =>
          entry.requiredSkillNames.includes("근원공명") &&
          entry.requiredSkillNames.includes("오원소 폭주"),
      ),
    ).toBe(true);
    expect(
      skill?.variants[0]?.effectLines.some((line) => line.startsWith("피해 ")),
    ).toBe(true);
  });

  it("classifies roots and lifestyle jobs without hiding their data", () => {
    const adventurer = buildJobManualEntry("none");
    const chef = buildJobManualEntry("legendarychef");

    expect(adventurer?.classification).toEqual({
      kind: "combat",
      kindLabel: "전투",
      line: "adventurer",
      lineLabel: "모험가",
    });
    expect(chef?.classification).toMatchObject({
      kind: "life",
      line: "survivor",
    });
    expect(chef?.prerequisites.map((job) => job.name)).toContain("요리 명장");
    expect(chef?.additionalUnlockConditions).toContain("요리 Lv 50");
  });

  it("includes every first-unlock requirement for tier seven jobs", () => {
    const sage = buildJobManualEntry("primordialsage");

    expect(sage?.additionalUnlockConditions).toEqual([
      "선행 직업 중 하나로 Lv 100",
      "최초 해금: 폭풍 기원의 파편 30개",
      "해금 후 영구 유지",
    ]);
  });

  it("explains every public tier seven and new advancement with concrete play examples", () => {
    for (const jobId of [
      ...V2_JOB_LIST.filter((job) => job.tier === 7).map((job) => job.id),
      "radiantknight", "dawnpaladin", "dragonknight", "drakeblood",
      "dragonwing", "dragonsovereign", "pyromancer", "infernomancer",
      "aeromancer", "stormbringer",
      "electromancer", "thundersovereign", "spellswordmaster", "spellswordemperor",
      "geomancer", "tectomancer", "darkpriest", "confessor", "atonementbishop", "darksaint",
    ]) {
      const entry = buildJobManualEntry(jobId);

      expect(entry?.guide?.overview, `${jobId} overview`).toBeTruthy();
      expect(entry?.guide?.rules.length, `${jobId} rules`).toBeGreaterThan(0);
      expect(entry?.guide?.examples.length, `${jobId} examples`).toBeGreaterThan(0);
    }
    expect(buildJobManualEntry("none")?.guide).toBeNull();
  });

  it("explains the golem weight cycle on every golem line page", () => {
    for (const jobId of [
      "golem", "rockbrawler", "rockgiant", "irongolem", "mountaingolem", "primevalgolem",
    ]) {
      const guide = buildJobManualEntry(jobId)?.guide;

      expect(guide?.overview, `${jobId} overview`).toContain("중량");
      expect(guide?.rules, `${jobId} rules`).toContain(
        "중량 1당 직접 물리 스킬 피해 +5%, 유효 속도 −5% (강철 골격 장착 시 −3%)",
      );
      expect(guide?.examples.length, `${jobId} examples`).toBeGreaterThan(0);
    }
  });

  it("lists the exact Sky Ascendant crossover families and both directions", () => {
    const guide = buildJobManualEntry("skyascendant")?.guide;

    expect(guide?.rules).toContain("원거리 계열: 낙성 · 천궁궤적");
    expect(guide?.rules).toContain("체술 계열: 파공 · 천룡난무");
    expect(guide?.rules).toContain("체술 다음 원거리 적중: 포획");
    expect(guide?.rules).toContain("원거리 다음 체술 적중: 추격");
    expect(guide?.rules).toContain("같은 계열을 연속 사용하면 교차가 발동하지 않음");
    expect(guide?.examples).toContain("파공 → 낙성 = 포획");
    expect(guide?.examples).toContain("낙성 → 파공 = 추격");
  });

  it("shows the same cultivation profile the cultivate route applies", () => {
    const duelist = buildJobManualEntry("duelist");
    expect(duelist?.cultivation).toEqual([
      { stat: "str", label: "힘", value: 2 },
      { stat: "dex", label: "민첩", value: 1 },
      { stat: "vit", label: "활력", value: 1 },
    ]);
    expect(duelist?.primaryStats).toEqual(["힘", "민첩", "활력"]);

    for (const job of V2_JOB_LIST) {
      const entry = buildJobManualEntry(job.id)!;
      const actual = Object.fromEntries(
        entry.cultivation.map(({ stat, value }) => [stat, value]),
      );
      const expected = Object.fromEntries(
        Object.entries(jobCultivationProfile(job.id) ?? {}).filter(
          ([, value]) => (value ?? 0) > 0,
        ),
      );
      expect(actual, job.id).toEqual(expected);
    }

    expect(buildJobManualEntry("fisher")?.cultivation).toEqual([]);
  });

  it("returns null for an unknown job", () => {
    expect(buildJobManualEntry("missing-job")).toBeNull();
  });

  it("resolves every catalog skill reference", () => {
    for (const job of V2_JOB_LIST) {
      for (const skillId of skillsForJob(job.id)) {
        expect(
          V2_SKILLS[skillId],
          `${job.id} references missing skill ${skillId}`,
        ).toBeDefined();
      }
    }
  });
});
