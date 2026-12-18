import { MAGIC_VULN_SHARED_STACKS } from "@/adventure/data/v2/v2CombatConstants";

/**
 * 흉조 마법취약이 스킬 피해에 거는 배율.
 * 10중첩까지는 모든 스킬 피해에, 넘긴 중첩은 마법 몫에만 걸린다(토벌 같은 긴 전투의 마법 보강, 건의 #966).
 */
export function magicVulnDamageMultiplier(args: {
  stacks: number;
  pctPerStack: number;
  totalDamage: number;
  magicDamage: number;
}): number {
  const shared = Math.min(MAGIC_VULN_SHARED_STACKS, args.stacks);
  const magicOnly = args.stacks - shared;
  const magicShare = magicOnly > 0 && args.totalDamage > 0
    ? Math.min(1, Math.max(0, args.magicDamage / args.totalDamage))
    : 0;
  return 1 + ((shared + magicOnly * magicShare) * args.pctPerStack) / 100;
}

/** 중첩 수만큼 더해지는 효과가 세는 마법취약. 마법 피해가 아니면 10중첩까지만 센다. */
export function countedMagicVulnStacks(stacks: number, magicDamage: boolean): number {
  return magicDamage ? stacks : Math.min(MAGIC_VULN_SHARED_STACKS, stacks);
}
