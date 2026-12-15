"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Scroll } from "@phosphor-icons/react";
import { EmptyState } from "@/components/ui/EmptyState";
import { LoadErrorBanner } from "@/components/ui/LoadErrorBanner";
import { PageShell } from "@/components/ui/PageShell";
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
  SKILL_SECRET_WORDING_NOTE,
  skillSecretDisplayName,
  type SkillSecretGrade,
  type SkillSecretKindId,
} from "@/adventure/data/v2/skillSecrets";
import { SECRET_TARGET_SHARE } from "@/adventure/data/v2/skillSecretBranch";
import { SECRET_START_POINTS } from "@/adventure/data/v2/skillSecretMastery";
import type { SkillSecretItem } from "@/adventure/data/v2/skillSecretSave";
import type { UnexploredPoolId } from "@/adventure/data/v2/unexploredMonsterPools";
import { SkillSecretCatalogPanel } from "./skillSecrets/SkillSecretCatalogPanel";
import { SkillSecretOwnedPanel } from "./skillSecrets/SkillSecretOwnedPanel";
import { SkillSecretSlotsCard } from "./skillSecrets/SkillSecretSlotsCard";
import { SkillSecretCraftPanel, SkillSecretMergePanel } from "./skillSecrets/SkillSecretWorkshopPanel";
import {
  SKILL_SECRET_ERRORS,
  defaultSecretOwnedFilter,
  type SecretOwnedFilter,
  type SkillSecretsView,
} from "./skillSecrets/skillSecretViewModel";

type Tab = "owned" | "catalog" | "merge" | "craft";
const TABS: ReadonlyArray<{ key: Tab; label: string }> = [
  { key: "owned", label: "가진 룬" },
  { key: "catalog", label: "룬 목록" },
  { key: "merge", label: "합성" },
  { key: "craft", label: "제작" },
];

type Notice = { text: string; alert?: boolean; area: Tab };
type ActionBody = Record<string, unknown> & { action: string };

const pct = (value: number) => `${Math.round(value * 100)}%`;

function HelpText() {
  return (
    <div className="space-y-1.5 text-sm">
      <p>룬은 스킬 하나의 규칙을 바꿉니다. 3개까지 낄 수 있고, 같은 스킬의 룬은 하나만 낄 수 있습니다. 대상 스킬을 장착해야 효과가 있습니다. 대상이 계열이면 여러 단계를 함께 장착해도 가장 높은 단계 하나에만 적용됩니다.</p>
      <p>미개척지 탐사망에서 <strong>룬 탐색</strong>을 찍은 무리의 특화 몬스터를 이기면 1/{Math.round(1 / SKILL_SECRET_DROP_CHANCE).toLocaleString("ko-KR")} 확률로 떨어집니다. 탐색은 탐색 포인트로 찍고, 처음에 {SECRET_START_POINTS}포인트가 있습니다. 사냥에서 룬을 얻을수록 탐색 숙련이 올라 포인트가 늘어납니다.</p>
      <p>같은 무리에서 <strong>표적 지정</strong>을 찍고 스킬을 고르면 떨어지는 룬의 {pct(SECRET_TARGET_SHARE)}가 그 스킬의 룬이 됩니다.</p>
      <p>합성은 같은 무리·같은 등급 3개로 한 등급 위에 도전합니다(하급→중급 {pct(SKILL_SECRET_MERGE_SUCCESS.low)}, 중급→상급 {pct(SKILL_SECRET_MERGE_SUCCESS.mid)}, 상급→극의 {pct(SKILL_SECRET_MERGE_SUCCESS.high)}). 합성과 제작은 1회에 골드 {SKILL_SECRET_ACTION_GOLD.toLocaleString("ko-KR")}과 그 무리 특화 재료 {SKILL_SECRET_ACTION_MATERIAL}개가 듭니다.</p>
      <p>{SKILL_SECRET_WORDING_NOTE}</p>
      <p>한 번이라도 끼면 계정에 묶여 거래할 수 없습니다. {SKILL_SECRET_ITEM_CAP}개까지 가질 수 있습니다.</p>
    </div>
  );
}

/** 룬이 하나도 없을 때: 얻는 법. 무리별 종류는 룬 목록 탭에 있다. */
export function SkillSecretsEmpty() {
  return (
    <EmptyState
      icon={<Scroll size={32} aria-hidden />}
      title="아직 룬이 없습니다"
      message="미개척지 탐사망에서 무리의 룬 탐색을 찍고 그 무리의 특화 몬스터를 이기면 얻습니다. 어떤 룬이 있는지는 룬 목록에서 볼 수 있습니다."
      action={{ label: "탐사망 열기", href: "/character/unexplored" }}
    />
  );
}

export function V2SkillSecretsView() {
  const router = useRouter();
  const [view, setView] = useState<SkillSecretsView | null>(null);
  const [loadError, setLoadError] = useState("");
  const [tab, setTab] = useState<Tab>("owned");
  // 고르기 전에는 처음 보기(장착한 스킬의 룬이 있으면 그것부터)를 쓴다.
  const [pickedFilter, setFilter] = useState<SecretOwnedFilter | null>(null);
  const filter = pickedFilter ?? (view ? defaultSecretOwnedFilter(view.save, view.equippedSkillIds) : null);
  const [selectedIid, setSelectedIid] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const inFlight = useRef(false);

  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      const response = await fetch("/api/v2/skill-secrets", { signal, cache: "no-store" });
      const data = await response.json();
      if (!response.ok || !data.ok) throw new Error(SKILL_SECRET_ERRORS[data.error] ?? "룬 정보를 불러오지 못했습니다.");
      if (!signal?.aborted) { setView(data as SkillSecretsView); setLoadError(""); }
    } catch (err) {
      if (!signal?.aborted) setLoadError(err instanceof Error ? err.message : "룬 정보를 불러오지 못했습니다.");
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
      if (!item.bound && !(await confirmGameAction({ title: "룬 끼기", message: "끼면 계정에 묶여 거래할 수 없습니다.", confirmLabel: "끼기" }))) return;
      await post({ action: "equip", slot, iid: item.iid }, "owned", () => `${skillSecretDisplayName(item.kindId, item.grade)}을 끼었습니다.`);
    },
    unequip: (item: SkillSecretItem, slot: number) =>
      post({ action: "unequip", slot }, "owned", () => `${skillSecretDisplayName(item.kindId, item.grade)}을 뺐습니다.`),
    lock: (item: SkillSecretItem, locked: boolean) => post({ action: "lock", iid: item.iid, locked }, "owned", () => locked ? "잠갔습니다." : "잠금을 풀었습니다."),
    dismantle: async (item: SkillSecretItem) => {
      if (!(await confirmGameAction({ title: "룬 분해", message: `${skillSecretDisplayName(item.kindId, item.grade)}을 분해합니다. 되돌릴 수 없습니다.`, confirmLabel: "분해", tone: "danger" }))) return;
      setSelectedIid(null);
      await post({ action: "dismantle", iids: [item.iid] }, "owned", (result) => `룬 조각 ${Number(result?.fragmentsGained ?? 0)}개를 얻었습니다.`);
    },
  };

  const merge = async (iids: string[], _poolId: UnexploredPoolId, grade: SkillSecretGrade) => {
    const next = grade === "low" ? "mid" : grade === "mid" ? "high" : "apex";
    const ok = await confirmGameAction({
      title: "룬 합성",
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
        title="룬"
        onBack={() => router.push("/character")}
        right={view ? <span className="text-sm tabular-nums text-zinc-600 dark:text-zinc-300">조각 {view.save.fragments.toLocaleString("ko-KR")}</span> : undefined}
        help={<HelpText />}
      />
      {loadError && <LoadErrorBanner message={loadError} onRetry={() => void load()} />}
      {view && (
        <>
          <SkillSecretSlotsCard view={view} selectedIid={selectedIid} onSelect={(iid) => { setTab("owned"); setSelectedIid(iid); }} />
          <TabBar tabs={TABS} active={tab} onChange={setTab} ariaLabel="룬 화면" />
          {tab === "owned" && (view.save.items.length === 0
            ? <SkillSecretsEmpty />
            : filter && <SkillSecretOwnedPanel view={view} filter={filter} onFilter={setFilter} selectedIid={selectedIid} onSelect={setSelectedIid} busy={busy} actions={actions} notice={noticeFor("owned")} />)}
          {tab === "catalog" && <SkillSecretCatalogPanel discovered={view.save.discovered} />}
          {tab === "merge" && <SkillSecretMergePanel view={view} busy={busy} onMerge={merge} notice={noticeFor("merge")} />}
          {tab === "craft" && <SkillSecretCraftPanel view={view} busy={busy} onCraft={craft} notice={noticeFor("craft")} />}
        </>
      )}
    </PageShell>
  );
}
