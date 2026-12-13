// 2026-12-13 성장 도약 패키지 회복약 인상(합계 40개 → 80개)의 소급 지급. 인상 전에 산 계정에
// 모자란 만큼을 귀속 회복약으로 넣고 안내 쪽지를 보낸다. 모자란 수는 의뢰 상태에서 계산하므로
// (growthLeapPotionTopUp) 여러 번 실행해도 한 계정은 한 번만 받는다.
// DB 접근은 runtime으로 주입한다(scripts/top-up-growth-leap-potions.ts 참고).

export type GrowthLeapPotionTopUpRuntime = {
  /** 성장 의뢰가 있는 계정과 지금 기준으로 모자란 회복약 수. 잠그지 않고 읽는다. */
  listCandidates(): Promise<Array<{ userId: string; potions: number }>>;
  /** 한 계정을 한 트랜잭션으로 다시 계산해 지급하고 쪽지를 넣는다. 실제로 지급한 수를 돌려준다. */
  topUpUser(userId: string): Promise<{ potions: number }>;
};

export function growthLeapPotionTopUpNotice(
  potions: number,
  hasUnclaimedPotionMilestone: boolean,
): string {
  return [
    "성장 도약 패키지의 스태미나 회복약을 40개에서 80개로 늘렸습니다.",
    `먼저 구매하신 분께도 같은 수량이 되도록 귀속 스태미나 회복약 ${potions}개를 보내 드렸습니다. 보유 회복약에 바로 더해졌으니 따로 수령하실 필요는 없습니다.`,
    ...(hasUnclaimedPotionMilestone
      ? ["아직 받지 않은 의뢰 단계 보상은 받을 때 늘어난 수량으로 들어옵니다."]
      : []),
  ].join("\n");
}

export function parseGrowthLeapPotionTopUpArgs(args: readonly string[]): {
  apply: boolean;
} {
  const apply = args.includes("--apply");
  const dryRun = args.includes("--dry-run");
  if (apply === dryRun) throw new Error("pass exactly one of --dry-run or --apply");
  const unknown = args.find((arg) => arg !== "--apply" && arg !== "--dry-run");
  if (unknown !== undefined) throw new Error(`unsupported argument: ${unknown}`);
  return { apply };
}

export async function executeGrowthLeapPotionTopUpCli(
  args: readonly string[],
  dependencies: {
    loadRuntime(): Promise<GrowthLeapPotionTopUpRuntime>;
    log(message: string): void;
    error(message: string): void;
  },
): Promise<number> {
  const options = parseGrowthLeapPotionTopUpArgs(args);
  const runtime = await dependencies.loadRuntime();
  const candidates = await runtime.listCandidates();
  const owed = candidates.filter((candidate) => candidate.potions > 0);
  const plannedPotions = owed.reduce((sum, candidate) => sum + candidate.potions, 0);

  dependencies.log(
    `${options.apply ? "APPLY" : "DRY RUN"}: missions=${candidates.length} owed=${owed.length} potions=${plannedPotions}`,
  );
  for (const candidate of owed) {
    dependencies.log(`  owe user=${candidate.userId} potions=${candidate.potions}`);
  }
  if (!options.apply) {
    dependencies.log("No changes made. Re-run with --apply.");
    return 0;
  }

  let users = 0;
  let potions = 0;
  let errors = 0;
  for (const candidate of owed) {
    try {
      const result = await runtime.topUpUser(candidate.userId);
      if (result.potions > 0) users += 1;
      potions += result.potions;
      dependencies.log(`  ✓ user=${candidate.userId} potions=${result.potions}`);
    } catch (error) {
      errors += 1;
      dependencies.error(
        `  ✗ user=${candidate.userId}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
  dependencies.log(`done: users=${users} potions=${potions} errors=${errors}`);
  return errors > 0 ? 1 : 0;
}
