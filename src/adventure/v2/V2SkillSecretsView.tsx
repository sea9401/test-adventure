"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Scroll } from "@phosphor-icons/react";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { LoadErrorBanner } from "@/components/ui/LoadErrorBanner";
import { PageShell } from "@/components/ui/PageShell";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { SubViewHeader } from "@/components/ui/SubViewHeader";
import { TabBar } from "@/components/ui/TabBar";
import { confirmGameAction } from "@/components/ui/gameDialog";
import {
  SKILL_SECRET_ACTION_GOLD,
  SKILL_SECRET_ACTION_MATERIAL,
  SKILL_SECRET_DROP_CHANCE,
  SKILL_SECRET_GRADE_LABEL,
  SKILL_SECRET_ITEM_CAP,
  SKILL_SECRET_MERGE_SUCCESS,
  skillSecretDisplayName,
  skillSecretKindsForPool,
  type SkillSecretGrade,
  type SkillSecretKindId,
} from "@/adventure/data/v2/skillSecrets";
import type { SkillSecretItem } from "@/adventure/data/v2/skillSecretSave";
import { UNEXPLORED_MONSTER_POOLS, type UnexploredPoolId } from "@/adventure/data/v2/unexploredMonsterPools";
import { V2_SKILLS } from "@/adventure/data/v2/v2Skills";
import { SkillSecretOwnedPanel } from "./skillSecrets/SkillSecretOwnedPanel";
import { SkillSecretSlotsCard } from "./skillSecrets/SkillSecretSlotsCard";
import { SkillSecretCraftPanel, SkillSecretMergePanel } from "./skillSecrets/SkillSecretWorkshopPanel";
import {
  ALL_SKILL_SECRETS,
  SKILL_SECRET_ERRORS,
  type SkillSecretFilter,
  type SkillSecretsView,
} from "./skillSecrets/skillSecretViewModel";

type Tab = "owned" | "merge" | "craft";
const TABS: ReadonlyArray<{ key: Tab; label: string }> = [
  { key: "owned", label: "가진 비결" },
  { key: "merge", label: "합성" },
  { key: "craft", label: "제작" },
];

type Notice = { text: string; alert?: boolean; area: Tab };
type ActionBody = Record<string, unknown> & { action: string };

const pct = (value: number) => `${Math.round(value * 100)}%`;

function HelpText() {
  return (
    <div className="space-y-1.5 text-sm">
      <p>비결은 스킬 하나의 규칙을 바꿉니다. 칸은 3개이고, 같은 스킬의 비결은 한 칸에만 낄 수 있습니다. 대상 스킬을 장착해야 효과가 있습니다.</p>
      <p>미개척지에서 <strong>비결 탐색</strong> 노드를 찍은 무리의 특화 몬스터를 이기면 1/{Math.round(1 / SKILL_SECRET_DROP_CHANCE).toLocaleString("ko-KR")} 확률로 떨어집니다.</p>
      <p>합성은 같은 무리·같은 등급 3개로 한 등급 위에 도전합니다(하급→중급 {pct(SKILL_SECRET_MERGE_SUCCESS.low)}, 중급→상급 {pct(SKILL_SECRET_MERGE_SUCCESS.mid)}, 상급→극의 {pct(SKILL_SECRET_MERGE_SUCCESS.high)}). 합성과 제작은 1회에 골드 {SKILL_SECRET_ACTION_GOLD.toLocaleString("ko-KR")}과 그 무리 특화 재료 {SKILL_SECRET_ACTION_MATERIAL}개가 듭니다.</p>
      <p>한 번이라도 끼면 계정에 묶여 거래할 수 없습니다. {SKILL_SECRET_ITEM_CAP}개까지 가질 수 있습니다.</p>
    </div>
  );
}

/** 비결이 하나도 없을 때: 얻는 법과 무리별 종류. */
export function SkillSecretsEmpty() {
  return (
    <div className="space-y-3">
      <EmptyState
        icon={<Scroll size={32} aria-hidden />}
        title="아직 비결이 없습니다"
        message="미개척지 탐사망에서 무리의 비결 탐색 노드를 찍고 그 무리의 특화 몬스터를 이기면 얻습니다."
        action={{ label: "탐사망 열기", href: "/character/unexplored" }}
      />
      <Card as="section" aria-label="무리별 비결 종류" padding="md" className="space-y-2">
        <SectionHeading title="무리별 비결 종류" />
        <ul className="divide-y divide-zinc-200 dark:divide-zinc-700">
          {UNEXPLORED_MONSTER_POOLS.map((pool) => (
            <li key={pool.id} className="grid gap-1 py-2 text-sm lg:grid-cols-[10rem_minmax(0,1fr)]">
              <span className="font-semibold">{pool.name}</span>
              <span className="text-zinc-600 dark:text-zinc-300">
                {skillSecretKindsForPool(pool.id).map((kind) => `${kind.name}(${V2_SKILLS[kind.skillId]?.name ?? kind.skillId})`).join(" · ")}
              </span>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}

export function V2SkillSecretsView() {
  const router = useRouter();
  const [view, setView] = useState<SkillSecretsView | null>(null);
  const [loadError, setLoadError] = useState("");
  const [tab, setTab] = useState<Tab>("owned");
  const [filter, setFilter] = useState<SkillSecretFilter>(ALL_SKILL_SECRETS);
  const [selectedIid, setSelectedIid] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const inFlight = useRef(false);

  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      const response = await fetch("/api/v2/skill-secrets", { signal, cache: "no-store" });
      const data = await response.json();
      if (!response.ok || !data.ok) throw new Error(SKILL_SECRET_ERRORS[data.error] ?? "비결 정보를 불러오지 못했습니다.");
      if (!signal?.aborted) { setView(data as SkillSecretsView); setLoadError(""); }
    } catch (err) {
      if (!signal?.aborted) setLoadError(err instanceof Error ? err.message : "비결 정보를 불러오지 못했습니다.");
    }
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    queueMicrotask(() => {
      if (!controller.signal.aborted) void load(controller.signal);
    });
    return () => controller.abort();
  }, [load]);

  async function post(body: ActionBody, area: Tab, done: (result: Record<string, unknown> | undefined) => string) {
    if (!view || inFlight.current) return;
    inFlight.current = true;
    setBusy(true); setNotice(null);
    try {
      const response = await fetch("/api/v2/skill-secrets", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
      });
      const data = await response.json();
      if (!response.ok || !data.ok) throw new Error(SKILL_SECRET_ERRORS[data.error] ?? "처리하지 못했습니다. 잠시 뒤 다시 시도해 주세요.");
      setView(data as SkillSecretsView);
      setNotice({ area, text: done(data.result) });
    } catch (err) {
      setNotice({ area, alert: true, text: err instanceof Error ? err.message : "요청을 처리하지 못했습니다." });
    } finally {
      inFlight.current = false; setBusy(false);
    }
  }

  // 목록을 처음 열면 "새로 얻음"을 읽음으로 돌린다(표시는 이번 화면에서는 그대로 둔다).
  const markedSeen = useRef(false);
  useEffect(() => {
    if (!view || markedSeen.current) return;
    const unseen = view.save.items.filter((item) => !item.seen).map((item) => item.iid);
    markedSeen.current = true;
    if (unseen.length > 0) {
      void fetch("/api/v2/skill-secrets", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "seen", iids: unseen }),
      }).catch(() => undefined);
    }
  }, [view]);

  const noticeFor = (area: Tab) => notice?.area === area ? (
    <p role={notice.alert ? "alert" : "status"} className={`text-sm font-medium ${notice.alert ? "text-red-600 dark:text-red-400" : "text-emerald-700 dark:text-emerald-300"}`}>{notice.text}</p>
  ) : null;

  const actions = {
    equip: async (item: SkillSecretItem, slot: number) => {
      if (!item.bound && !(await confirmGameAction({ title: "비결 끼기", message: "끼면 계정에 묶여 거래할 수 없습니다.", confirmLabel: "끼기" }))) return;
      await post({ action: "equip", slot, iid: item.iid }, "owned", () => `칸 ${slot + 1}에 끼었습니다.`);
    },
    unequip: (slot: number) => post({ action: "unequip", slot }, "owned", () => `칸 ${slot + 1}에서 뺐습니다.`),
    lock: (item: SkillSecretItem, locked: boolean) => post({ action: "lock", iid: item.iid, locked }, "owned", () => locked ? "잠갔습니다." : "잠금을 풀었습니다."),
    dismantle: async (item: SkillSecretItem) => {
      if (!(await confirmGameAction({ title: "비결 분해", message: `${skillSecretDisplayName(item.kindId, item.grade)}을 분해합니다. 되돌릴 수 없습니다.`, confirmLabel: "분해", tone: "danger" }))) return;
      setSelectedIid(null);
      await post({ action: "dismantle", iids: [item.iid] }, "owned", (result) => `비결 조각 ${Number(result?.fragmentsGained ?? 0)}개를 얻었습니다.`);
    },
  };

  const merge = async (iids: string[], _poolId: UnexploredPoolId, grade: SkillSecretGrade) => {
    const next = grade === "low" ? "mid" : grade === "mid" ? "high" : "apex";
    const ok = await confirmGameAction({
      title: "비결 합성",
      message: `${SKILL_SECRET_GRADE_LABEL[next]} 성공 확률은 ${pct(SKILL_SECRET_MERGE_SUCCESS[grade as "low" | "mid" | "high"])}입니다. 실패하면 재료 3개와 비용이 사라집니다.`,
      confirmLabel: "합성",
      tone: "warning",
    });
    if (!ok) return;
    await post({ action: "merge", iids }, "merge", (result) => {
      const item = result?.item as SkillSecretItem | null | undefined;
      return result?.success && item ? `성공했습니다. ${skillSecretDisplayName(item.kindId, item.grade)}을 얻었습니다.` : "실패했습니다. 재료와 비용이 사라졌습니다.";
    });
  };
  const craft = (kindId: SkillSecretKindId, grade: SkillSecretGrade) =>
    post({ action: "craft", kindId, grade }, "craft", (result) => {
      const item = result?.item as SkillSecretItem | undefined;
      return item ? `${skillSecretDisplayName(item.kindId, item.grade)}을 만들었습니다.` : "만들었습니다.";
    });

  return (
    <PageShell>
      <SubViewHeader
        title="비결"
        onBack={() => router.push("/character")}
        right={view ? <span className="text-sm tabular-nums text-zinc-600 dark:text-zinc-300">조각 {view.save.fragments.toLocaleString("ko-KR")}</span> : undefined}
        help={<HelpText />}
      />
      {loadError && <LoadErrorBanner message={loadError} onRetry={() => void load()} />}
      {view && (
        <>
          <SkillSecretSlotsCard view={view} selectedIid={selectedIid} onSelect={(iid) => { setTab("owned"); setSelectedIid(iid); }} />
          <TabBar tabs={TABS} active={tab} onChange={setTab} ariaLabel="비결 화면" />
          {tab === "owned" && (view.save.items.length === 0
            ? <SkillSecretsEmpty />
            : <SkillSecretOwnedPanel view={view} filter={filter} onFilter={setFilter} selectedIid={selectedIid} onSelect={setSelectedIid} busy={busy} actions={actions} notice={noticeFor("owned")} />)}
          {tab === "merge" && <SkillSecretMergePanel view={view} busy={busy} onMerge={merge} notice={noticeFor("merge")} />}
          {tab === "craft" && <SkillSecretCraftPanel view={view} busy={busy} onCraft={craft} notice={noticeFor("craft")} />}
        </>
      )}
    </PageShell>
  );
}
