"use client";

import { useMemo, useState } from "react";
import { Card } from "@/components/ui/Card";
import { SKILL_SECRET_WORDING_NOTE } from "@/adventure/data/v2/skillSecrets";
import type { UnexploredPoolId } from "@/adventure/data/v2/unexploredMonsterPools";
import { secretCatalog } from "./skillSecretViewModel";

const SELECT = "min-h-10 w-full rounded-lg border border-zinc-300 bg-white px-2 text-sm dark:border-zinc-600 dark:bg-zinc-900";

/** 룬 목록: 무리별 전체 종류의 이름과 규칙 문장, 한 번이라도 얻었는지. */
export function SkillSecretCatalogPanel({
  discovered,
  initialPoolId,
}: {
  discovered: readonly string[];
  initialPoolId?: UnexploredPoolId;
}) {
  const catalog = useMemo(() => secretCatalog(discovered), [discovered]);
  const [poolId, setPoolId] = useState<UnexploredPoolId>(initialPoolId ?? catalog.pools[0].poolId);
  const pool = catalog.pools.find((entry) => entry.poolId === poolId) ?? catalog.pools[0];
  return (
    <Card as="section" aria-label="룬 목록" padding="md" className="space-y-3">
      <div className="space-y-1">
        <p className="text-sm font-semibold tabular-nums">얻은 종류 {catalog.found} / {catalog.total}</p>
        <p className="text-sm text-zinc-600 dark:text-zinc-300">스킬마다 전환형과 강화형이 하나씩 있습니다. 수치는 하급에서 극의까지의 범위입니다. {SKILL_SECRET_WORDING_NOTE}</p>
      </div>
      <select aria-label="무리" className={SELECT} value={pool.poolId} onChange={(event) => setPoolId(event.target.value as UnexploredPoolId)}>
        {catalog.pools.map((entry) => (
          <option key={entry.poolId} value={entry.poolId}>{entry.poolName} · {entry.found} / {entry.total}</option>
        ))}
      </select>
      <ul className="divide-y divide-zinc-200 dark:divide-zinc-700">
        {pool.targets.map((target) => (
          <li key={target.targetId} aria-label={target.name} className="space-y-1.5 py-3 first:pt-0 last:pb-0">
            <h3 className="text-sm font-bold">{target.name}</h3>
            <ul className="space-y-1.5">
              {target.kinds.map((kind) => (
                <li key={kind.id} className="grid grid-cols-[3.25rem_minmax(0,1fr)] gap-x-2 text-sm">
                  <span className="pt-0.5 text-xs font-semibold text-zinc-600 dark:text-zinc-300">{kind.typeLabel}</span>
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-baseline gap-x-2">
                      <strong className={kind.found ? undefined : "font-semibold text-zinc-600 dark:text-zinc-300"}>{kind.name}</strong>
                      {kind.found && <span className="text-xs font-bold text-emerald-700 dark:text-emerald-300">얻음</span>}
                    </p>
                    <p className="text-zinc-600 dark:text-zinc-300">{kind.text}</p>
                  </div>
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
    </Card>
  );
}
