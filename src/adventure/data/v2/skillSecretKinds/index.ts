// 종류표 전체. 순서는 저장·정렬에 쓰이므로 뒤에만 덧붙인다.
import { CRYSTAL_ARTILLERY_SKILL_SECRET_KINDS } from "./crystal_artillery";
import { IRON_LEGION_SKILL_SECRET_KINDS } from "./iron_legion";
import { LEGACY_SKILL_SECRET_KINDS } from "./legacy";
import { MANA_BARRIER_SKILL_SECRET_KINDS } from "./mana_barrier";
import { PRECISION_HUNTERS_SKILL_SECRET_KINDS } from "./precision_hunters";
import { RED_BERSERKERS_SKILL_SECRET_KINDS } from "./red_berserkers";
import { REGENERATING_SWARM_SKILL_SECRET_KINDS } from "./regenerating_swarm";
import { RUNAWAY_MACHINES_SKILL_SECRET_KINDS } from "./runaway_machines";

export const ALL_SKILL_SECRET_KINDS = [
  ...LEGACY_SKILL_SECRET_KINDS,
  ...IRON_LEGION_SKILL_SECRET_KINDS,
  ...MANA_BARRIER_SKILL_SECRET_KINDS,
  ...REGENERATING_SWARM_SKILL_SECRET_KINDS,
  ...RED_BERSERKERS_SKILL_SECRET_KINDS,
  ...CRYSTAL_ARTILLERY_SKILL_SECRET_KINDS,
  ...PRECISION_HUNTERS_SKILL_SECRET_KINDS,
  ...RUNAWAY_MACHINES_SKILL_SECRET_KINDS,
] as const;
