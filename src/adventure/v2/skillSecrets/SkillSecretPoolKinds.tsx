"use client";

import { skillSecretKindsForPool, SKILL_SECRET_GRADE_LABEL } from "@/adventure/data/v2/skillSecrets";
import type { UnexploredPoolId } from "@/adventure/data/v2/unexploredMonsterPools";
import { V2_SKILLS } from "@/adventure/data/v2/v2Skills";
import { SURFACE_INSET } from "@/components/ui/surfaces";
import { skillSecretEffectRangeText } from "./skillSecretViewModel";

/** 한 무리의 비결 종류 셋: 이름, 대상 스킬, 상급 범위 효과. 트리 노드 상세와 빈 화면이 같이 쓴다. */
export function SkillSecretPoolKinds({ poolId, title }: { poolId: UnexploredPoolId; title?: string }) {
  const kinds = skillSecretKindsForPool(poolId);
  return (
    <section aria-label={title ?? "비결 종류"} className={`${SURFACE_INSET} space-y-2 p-3`}>
      {title && <h3 className="text-sm font-bold">{title}</h3>}
      <ul className="space-y-2">
        {kinds.map((kind) => (
          <li key={kind.id} className="text-sm">
            <p className="flex flex-wrap items-baseline gap-x-2">
              <strong>{kind.name} 비결</strong>
              <span className="text-xs text-zinc-600 dark:text-zinc-300">{V2_SKILLS[kind.skillId]?.name ?? kind.skillId}</span>
            </p>
            <p className="text-xs text-zinc-600 dark:text-zinc-300">
              {SKILL_SECRET_GRADE_LABEL.high} · {skillSecretEffectRangeText(kind.id, "high")}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}
