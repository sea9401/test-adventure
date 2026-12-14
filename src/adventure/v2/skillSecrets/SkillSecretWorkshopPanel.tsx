"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { SURFACE_INSET } from "@/components/ui/surfaces";
import {
  SKILL_SECRET_ACTION_GOLD,
  SKILL_SECRET_ACTION_MATERIAL,
  SKILL_SECRET_CRAFT_FRAGMENTS,
  SKILL_SECRET_GRADES,
  SKILL_SECRET_GRADE_LABEL,
  SKILL_SECRET_MERGE_SUCCESS,
  SKILL_SECRET_WORDING_NOTE,
  skillSecretKind,
  type SkillSecretGrade,
  type SkillSecretKindId,
} from "@/adventure/data/v2/skillSecrets";
import { isSkillSecretEquipped } from "@/adventure/data/v2/skillSecretSave";
import { pickMergeMaterials } from "@/adventure/data/v2/skillSecretWorkshop";
import { UNEXPLORED_MONSTER_POOLS, UNEXPLORED_POOL_BY_ID, type UnexploredPoolId } from "@/adventure/data/v2/unexploredMonsterPools";
import {
  SKILL_SECRET_GRADE_TONE,
  SKILL_SECRET_TYPE_LABEL,
  craftChoices,
  skillSecretEffectRangeText,
  skillSecretText,
  walletTotal,
  type SkillSecretsView,
} from "./skillSecretViewModel";

const SELECT = "min-h-10 w-full rounded-lg border border-zinc-300 bg-white px-2 text-sm dark:border-zinc-600 dark:bg-zinc-900";
const MERGE_GRADES = ["low", "mid", "high"] as const;
const NEXT_GRADE: Record<(typeof MERGE_GRADES)[number], SkillSecretGrade> = { low: "mid", mid: "high", high: "apex" };

/** 비용 한 줄: 골드(소지+은행)와 그 무리 특화 재료. 모자라면 빨간 글자. */
function CostLine({ view, poolId, extra }: { view: SkillSecretsView; poolId: UnexploredPoolId; extra?: React.ReactNode }) {
  const pool = UNEXPLORED_POOL_BY_ID[poolId];
  const materials = view.poolMaterials[poolId] ?? 0;
  const short = "text-red-600 dark:text-red-400";
  return (
    <ul className={`${SURFACE_INSET} space-y-1 p-3 text-sm tabular-nums`}>
      {extra}
      <li className={walletTotal(view) < SKILL_SECRET_ACTION_GOLD ? short : undefined}>
        골드 {SKILL_SECRET_ACTION_GOLD.toLocaleString("ko-KR")} <span className="text-zinc-600 dark:text-zinc-300">(소지금과 은행 {walletTotal(view).toLocaleString("ko-KR")})</span>
      </li>
      <li className={materials < SKILL_SECRET_ACTION_MATERIAL ? short : undefined}>
        {pool.materialName} {SKILL_SECRET_ACTION_MATERIAL}개 <span className="text-zinc-600 dark:text-zinc-300">(보유 {materials.toLocaleString("ko-KR")}개)</span>
      </li>
    </ul>
  );
}

function costReady(view: SkillSecretsView, poolId: UnexploredPoolId): boolean {
  return walletTotal(view) >= SKILL_SECRET_ACTION_GOLD && (view.poolMaterials[poolId] ?? 0) >= SKILL_SECRET_ACTION_MATERIAL;
}

/** 합성 탭을 열 때 고를 무리: 재료로 쓸 수 있는 하급이 가장 많은 무리(없으면 첫 무리). */
export function richestMergePool(view: Pick<SkillSecretsView, "save">): UnexploredPoolId {
  const counts = new Map<UnexploredPoolId, number>();
  for (const item of view.save.items) {
    const kind = skillSecretKind(item.kindId);
    if (!kind || item.grade !== "low" || item.locked || isSkillSecretEquipped(view.save, item.iid)) continue;
    counts.set(kind.poolId, (counts.get(kind.poolId) ?? 0) + 1);
  }
  return UNEXPLORED_MONSTER_POOLS.reduce<UnexploredPoolId>(
    (best, pool) => ((counts.get(pool.id) ?? 0) > (counts.get(best) ?? 0) ? pool.id : best),
    UNEXPLORED_MONSTER_POOLS[0].id,
  );
}

/** 합성: 같은 무리·같은 등급 3개로 한 등급 위에 도전한다. */
export function SkillSecretMergePanel({
  view,
  busy,
  onMerge,
  notice,
}: {
  view: SkillSecretsView;
  busy: boolean;
  onMerge: (iids: string[], poolId: UnexploredPoolId, grade: SkillSecretGrade) => void;
  notice: React.ReactNode;
}) {
  const [poolId, setPoolId] = useState<UnexploredPoolId>(() => richestMergePool(view));
  const [grade, setGrade] = useState<(typeof MERGE_GRADES)[number]>("low");
  const [picked, setPicked] = useState<string[]>([]);
  const candidates = view.save.items.filter((item) =>
    item.grade === grade &&
    !item.locked &&
    !isSkillSecretEquipped(view.save, item.iid) &&
    skillSecretKind(item.kindId)?.poolId === poolId,
  );
  const chosen = picked.filter((iid) => candidates.some((item) => item.iid === iid));
  const toggle = (iid: string) =>
    setPicked(chosen.includes(iid) ? chosen.filter((entry) => entry !== iid) : chosen.length < 3 ? [...chosen, iid] : chosen);
  const chance = Math.round(SKILL_SECRET_MERGE_SUCCESS[grade] * 100);
  return (
    <Card as="section" aria-label="합성" padding="md" className="space-y-3">
      <div className="grid gap-2 sm:grid-cols-2">
        <select aria-label="무리" className={SELECT} value={poolId} onChange={(event) => { setPoolId(event.target.value as UnexploredPoolId); setPicked([]); }}>
          {UNEXPLORED_MONSTER_POOLS.map((pool) => <option key={pool.id} value={pool.id}>{pool.name}</option>)}
        </select>
        <SegmentedControl
          ariaLabel="재료 등급"
          value={grade}
          onChange={(next) => { setGrade(next); setPicked([]); }}
          options={MERGE_GRADES.map((key) => ({ key, label: SKILL_SECRET_GRADE_LABEL[key] }))}
        />
      </div>
      <p className="text-sm">
        같은 무리 {SKILL_SECRET_GRADE_LABEL[grade]} 3개로 {SKILL_SECRET_GRADE_LABEL[NEXT_GRADE[grade]]}에 도전합니다. 성공 {chance}%. 성공하면 종류와 수치는 무작위이고, 실패하면 재료 3개와 비용이 사라집니다.
      </p>
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm font-semibold tabular-nums">재료 {chosen.length} / 3</p>
          <Button size="xs" variant="ghost" disabled={busy} onClick={() => setPicked(pickMergeMaterials(view.save, poolId, grade))}>자동 채우기</Button>
        </div>
        {candidates.length === 0
          ? <p className="text-sm text-zinc-600 dark:text-zinc-300">쓸 수 있는 룬이 없습니다. 잠갔거나 낀 룬은 재료로 쓰지 않습니다.</p>
          : (
            <ul className="divide-y divide-zinc-200 dark:divide-zinc-700">
              {candidates.map((item) => {
                const text = skillSecretText(item);
                return (
                  <li key={item.iid}>
                    <label className="flex min-h-11 items-center gap-2 py-1.5 text-sm">
                      <input type="checkbox" className="size-4" checked={chosen.includes(item.iid)} disabled={!chosen.includes(item.iid) && chosen.length >= 3} onChange={() => toggle(item.iid)} />
                      <span className="min-w-0 flex-1 truncate font-medium">{text.name}</span>
                      <span className={`shrink-0 text-xs font-bold ${SKILL_SECRET_GRADE_TONE[item.grade]}`}>{text.gradeLabel} {text.valueText}</span>
                    </label>
                  </li>
                );
              })}
            </ul>
          )}
      </div>
      <CostLine view={view} poolId={poolId} />
      <Button variant="primary" disabled={busy || chosen.length !== 3 || !costReady(view, poolId)} onClick={() => onMerge(chosen, poolId, grade)}>합성</Button>
      {notice}
    </Card>
  );
}

/** 제작: 무리 → 대상 스킬 → 전환형·강화형 → 등급 순서로 골라 조각과 비용으로 1개를 확정으로 얻는다. */
export function SkillSecretCraftPanel({
  view,
  busy,
  onCraft,
  notice,
}: {
  view: SkillSecretsView;
  busy: boolean;
  onCraft: (kindId: SkillSecretKindId, grade: SkillSecretGrade) => void;
  notice: React.ReactNode;
}) {
  // 처음에는 장착한 스킬이 대상인 무리를 연다(없으면 첫 무리).
  const [poolId, setPoolId] = useState<UnexploredPoolId>(
    () => UNEXPLORED_MONSTER_POOLS.find((pool) => craftChoices(pool.id, view.equippedSkillIds)[0]?.equipped)?.id ?? UNEXPLORED_MONSTER_POOLS[0].id,
  );
  const choices = craftChoices(poolId, view.equippedSkillIds);
  const [targetId, setTargetId] = useState<string | null>(null);
  const [type, setType] = useState<"convert" | "boost">("convert");
  const [grade, setGrade] = useState<SkillSecretGrade>("high");
  const choice = choices.find((entry) => entry.targetId === targetId) ?? choices[0];
  const kind = choice[type];
  const cost = SKILL_SECRET_CRAFT_FRAGMENTS[grade];
  return (
    <Card as="section" aria-label="제작" padding="md" className="space-y-3">
      <div className="grid gap-2 lg:grid-cols-2">
        <select aria-label="무리" className={SELECT} value={poolId} onChange={(event) => { setPoolId(event.target.value as UnexploredPoolId); setTargetId(null); }}>
          {UNEXPLORED_MONSTER_POOLS.map((pool) => <option key={pool.id} value={pool.id}>{pool.name}</option>)}
        </select>
        <select aria-label="대상 스킬" className={SELECT} value={choice.targetId} onChange={(event) => setTargetId(event.target.value)}>
          {choices.map((entry) => <option key={entry.targetId} value={entry.targetId}>{entry.name}{entry.equipped ? " · 장착 중" : ""}</option>)}
        </select>
      </div>
      <SegmentedControl
        ariaLabel="종류"
        value={type}
        onChange={setType}
        options={(["convert", "boost"] as const).map((key) => ({ key, label: `${SKILL_SECRET_TYPE_LABEL[key]} · ${choice[key].name}` }))}
      />
      <SegmentedControl ariaLabel="등급" value={grade} onChange={setGrade} options={SKILL_SECRET_GRADES.map((key) => ({ key, label: SKILL_SECRET_GRADE_LABEL[key] }))} />
      <div className="space-y-1 text-sm">
        <p className="font-semibold">{kind.name} 룬 · {choice.name}</p>
        <p>{skillSecretEffectRangeText(kind.id, grade)}</p>
        <p className="text-xs text-zinc-600 dark:text-zinc-300">수치는 범위 안에서 무작위입니다. 만든 룬은 묶이지 않은 새 룬입니다. {SKILL_SECRET_WORDING_NOTE}</p>
      </div>
      <CostLine
        view={view}
        poolId={poolId}
        extra={<li className={view.save.fragments < cost ? "text-red-600 dark:text-red-400" : undefined}>룬 조각 {cost.toLocaleString("ko-KR")} <span className="text-zinc-600 dark:text-zinc-300">(보유 {view.save.fragments.toLocaleString("ko-KR")})</span></li>}
      />
      <Button variant="primary" disabled={busy || view.save.fragments < cost || !costReady(view, poolId)} onClick={() => onCraft(kind.id, grade)}>제작</Button>
      {notice}
    </Card>
  );
}
