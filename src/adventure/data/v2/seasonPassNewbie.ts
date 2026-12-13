import { parseV2Class } from "./classes";
import { parseProficiency } from "./proficiency";
import { V2_JOB_CATALOG, jobIdFromLegacy } from "./v2JobCatalog";

/** 신규 줄을 받지 않게 되는 직업 차수. */
export const SEASON_PASS_VETERAN_JOB_TIER = 6;

/**
 * 신규 줄 대상인가: 6차 이상 직업을 한 번도 열지 않은 계정. 지금 직업, 전직 이력, 숙련도가
 * 쌓인 직업을 모두 본다(전직 이력이 생기기 전의 저장은 숙련도로 보완한다).
 */
export function seasonPassNewbie(
  charRaw: unknown,
  proficiencyRaw: unknown,
): boolean {
  const char = (charRaw ?? {}) as { class?: unknown; specChoice?: unknown };
  const proficiency = parseProficiency(proficiencyRaw);
  const jobIds = new Set<string>([
    jobIdFromLegacy(
      parseV2Class(char.class),
      typeof char.specChoice === "string" ? char.specChoice : null,
    ),
    ...(proficiency.jobHistory ?? []),
    ...Object.keys(proficiency.jobCumLevel ?? {}),
  ]);
  for (const jobId of jobIds) {
    const tier = V2_JOB_CATALOG[jobId as keyof typeof V2_JOB_CATALOG]?.tier;
    if (typeof tier === "number" && tier >= SEASON_PASS_VETERAN_JOB_TIER) {
      return false;
    }
  }
  return true;
}
