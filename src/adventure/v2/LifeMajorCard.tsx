"use client";

import { useEffect, useState } from "react";
import { Medal } from "@phosphor-icons/react";
import { Button } from "@/components/ui/Button";
import { StatusBanner } from "@/components/ui/StatusBanner";
import { confirmGameAction } from "@/components/ui/gameDialog";
import { SURFACE_CARD, SURFACE_INSET } from "@/components/ui/surfaces";
import {
  FARM_BREEDING_MASTER_STAGE,
  FARM_BREEDING_STAGE_COSTS,
} from "./farmBreedingRules";
import { ENHANCE_CATALYST_DEMOTE_SHIFT } from "@/adventure/data/v2/v2Enhance";
import { RANCH_LINEAGE_MASTER_CROP_COST } from "./ranchLineageRules";
import {
  GATHERING_SITE_MASTER_PRODUCT_COUNT,
  GATHERING_SITE_MASTER_STAGE,
} from "./gatheringSiteUpkeep";
import type { LifeMajorActivity, LifeMajorActivityView, LifeMajorView } from "./lifeMajor";
import { LIFE_MAJOR_PRODUCT_ID, TEMPERING_CATALYST, TEMPERING_CATALYST_MAX_BATCH } from "./lifeMajorProducts";
import {
  LIFE_MAJOR_CHANGE_COOLDOWN_MS,
  LIFE_MAJOR_GRAND_TITLE_GRADE,
  LIFE_MAJOR_GRAND_TOTAL_TITLE_GRADE,
  LIFE_PERKS,
} from "./lifeMajorRules";
import {
  craftTemperingCatalyst,
  fetchLifeMajorView,
  isLifeMajorChange,
  lifeMajorErrorLabel,
  saveLifeMajors,
} from "./lifeMajorClient";
import { LifeWorkshopQuantityControls } from "./LifeWorkshopQuantityControls";

const COOLDOWN_DAYS = LIFE_MAJOR_CHANGE_COOLDOWN_MS / 86_400_000;
const CATALYST_RECIPE_TEXT = `1개당 명장 합금 2 + 명장 목재 1 · 강화 시 하락 확률을 최대 ${ENHANCE_CATALYST_DEMOTE_SHIFT}%p 낮춥니다.`;

type Selection = { major: LifeMajorActivity | null; minor: LifeMajorActivity | null };

function formatDate(ms: number): string {
  return new Intl.DateTimeFormat("ko-KR", {
    timeZone: "Asia/Seoul",
    month: "long",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(ms));
}

function toActivity(value: string): LifeMajorActivity | null {
  return value === "" ? null : (value as LifeMajorActivity);
}

// 생활 기록 화면의 "생활 전공" 카드 — Lv.100 생활 중 주전공·부전공을 고르고 명장 단계를 본다.
export function LifeMajorCard() {
  const [view, setView] = useState<LifeMajorView | null>(null);
  const [selection, setSelection] = useState<Selection>({ major: null, minor: null });
  const [loadFailed, setLoadFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [now, setNow] = useState(0);

  useEffect(() => {
    let cancelled = false;
    void fetchLifeMajorView().then((next) => {
      if (cancelled) return;
      if (!next) {
        setLoadFailed(true);
        return;
      }
      setView(next);
      setSelection({ major: next.major, minor: next.minor });
      setNow(Date.now());
    });
    return () => {
      cancelled = true;
    };
  }, []);

  if (loadFailed) {
    return (
      <section className={`${SURFACE_CARD} p-3 text-sm text-zinc-600 dark:text-zinc-300`}>
        생활 전공 정보를 불러오지 못했습니다.
      </section>
    );
  }
  if (!view) return null;

  const eligible = view.activities.filter((entry) => entry.eligible);
  const changed = selection.major !== view.major || selection.minor !== view.minor;
  const isChange = isLifeMajorChange(view, selection);
  const coolingDown = view.nextChangeAt !== null && view.nextChangeAt > now;
  const saveDisabled = !changed || (isChange && coolingDown) || saving;

  const save = async () => {
    if (isChange) {
      const confirmed = await confirmGameAction({
        title: "전공 변경",
        message: `전공을 바꾸면 ${COOLDOWN_DAYS}일 동안 다시 바꿀 수 없습니다. 쌓은 명장 단계는 그대로 남습니다.`,
        confirmLabel: "변경",
      });
      if (!confirmed) return;
    }
    setSaving(true);
    setNotice(null);
    const result = await saveLifeMajors(selection);
    setSaving(false);
    if (result.ok) {
      setView(result.view);
      setSelection({ major: result.view.major, minor: result.view.minor });
      setNow(Date.now());
      setNotice({ tone: "success", text: "전공을 저장했습니다." });
    } else {
      setNotice({ tone: "error", text: lifeMajorErrorLabel(result.error) });
    }
  };

  return (
    <section className={`${SURFACE_CARD} space-y-3 p-3`} aria-labelledby="life-major-heading">
      <div className="flex items-center gap-2">
        <Medal size={20} weight="duotone" className="shrink-0 text-amber-500" aria-hidden />
        <h2 id="life-major-heading" className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
          생활 전공
        </h2>
      </div>

      {eligible.length === 0 ? (
        <p className="text-sm text-zinc-600 dark:text-zinc-300">
          Lv.100을 달성한 생활이 생기면 주전공과 부전공을 고를 수 있습니다. 전공 생활은 Lv.100 이후에도 명장 단계로 계속 성장합니다.
        </p>
      ) : (
        <>
          <div className="grid gap-2 sm:grid-cols-2">
            {(["major", "minor"] as const).map((slot) => (
              <label key={slot} className="flex flex-col gap-1 text-xs font-semibold text-zinc-600 dark:text-zinc-300">
                {slot === "major" ? "주전공" : "부전공"}
                <select
                  value={selection[slot] ?? ""}
                  onChange={(event) =>
                    setSelection((current) => ({ ...current, [slot]: toActivity(event.target.value) }))
                  }
                  className="min-h-10 rounded-md border border-zinc-300 bg-white px-2 text-sm text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                >
                  <option value="">선택 안 함</option>
                  {eligible.map((entry) => (
                    <option key={entry.id} value={entry.id}>
                      {entry.name}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="primary" size="sm" disabled={saveDisabled} loading={saving} onClick={() => void save()}>
              전공 저장
            </Button>
            {coolingDown && view.nextChangeAt !== null ? (
              <span className="text-xs text-zinc-500 dark:text-zinc-400">
                다음 변경 가능 {formatDate(view.nextChangeAt)}
              </span>
            ) : null}
          </div>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            전공을 바꿔도 쌓은 명장 단계는 생활별로 남습니다. 지정한 전공을 바꾸거나 비우면 {COOLDOWN_DAYS}일 동안 다시 바꿀 수 없습니다.
          </p>
        </>
      )}

      {notice ? <StatusBanner tone={notice.tone}>{notice.text}</StatusBanner> : null}

      {view.crafting.catalystUnlocked ? (
        <CatalystRow
          crafting={view.crafting}
          onCrafted={(next) => setView(next)}
          onNotice={setNotice}
        />
      ) : (
        <div className={`${SURFACE_INSET} p-2.5`}>
          <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">단련 촉매</p>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            채광 주전공 명장 {view.crafting.requiredStage}단계부터 이곳에서 만듭니다. {CATALYST_RECIPE_TEXT}
          </p>
        </div>
      )}

      <div className={`${SURFACE_INSET} p-2.5`}>
        <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">명장 요리</p>
        <p className="text-xs text-zinc-500 dark:text-zinc-400">
          요리 주전공 명장 {view.crafting.requiredStage}단계부터 주방의 명장 요리 탭에서 만듭니다. 걸작 요리 1개와 명장 작물 1개(해산물 요리는 명장 어획)가 듭니다.
        </p>
      </div>

      <div className={`${SURFACE_INSET} p-2.5`}>
        <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">명장 품종</p>
        <p className="text-xs text-zinc-500 dark:text-zinc-400">
          농사 주전공 명장 {view.crafting.requiredStage}단계부터 농장의 품종 탭에서 작물을 {FARM_BREEDING_MASTER_STAGE}단계로 올릴 수 있습니다. 명장 작물 {FARM_BREEDING_STAGE_COSTS[FARM_BREEDING_MASTER_STAGE - 1].masterCrop}개가 듭니다.
        </p>
      </div>

      <div className={`${SURFACE_INSET} p-2.5`}>
        <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">명장 혈통</p>
        <p className="text-xs text-zinc-500 dark:text-zinc-400">
          농사 주전공 명장 {view.crafting.requiredStage}단계부터 목장에서 명품 혈통의 가축을 명장 혈통으로 교배할 수 있습니다. 교배마다 명장 작물 {RANCH_LINEAGE_MASTER_CROP_COST}개가 더 듭니다.
        </p>
      </div>

      <div className={`${SURFACE_INSET} p-2.5`}>
        <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">명장 정비</p>
        <p className="text-xs text-zinc-500 dark:text-zinc-400">
          채광 또는 벌목 주전공 명장 {view.crafting.requiredStage}단계부터 생활 공방의 채집지 정비 탭에서 그 생활의 채집지를 {GATHERING_SITE_MASTER_STAGE}단계로 올릴 수 있습니다. 명장 합금 또는 명장 목재 {GATHERING_SITE_MASTER_PRODUCT_COUNT}개가 듭니다.
        </p>
      </div>

      <div className={`${SURFACE_INSET} p-2.5`}>
        <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">거장 등급</p>
        <p className="text-xs text-zinc-500 dark:text-zinc-400">
          명장 10단계 뒤에도 주전공과 부전공 모두 경험치가 쌓여 거장 등급이 상한 없이 오릅니다. 생활별 거장 {LIFE_MAJOR_GRAND_TITLE_GRADE}등급과 합계 {LIFE_MAJOR_GRAND_TOTAL_TITLE_GRADE}등급에서 칭호를 받고, 생활 숙련도 랭킹에서 순위가 같을 때 합계가 높은 쪽이 앞섭니다.
        </p>
      </div>

      <div className={`${SURFACE_INSET} p-2.5`}>
        <p className="text-sm font-semibold tabular-nums text-zinc-900 dark:text-zinc-100">
          생활 명성 {view.renown.toLocaleString("ko-KR")}
        </p>
        <p className="text-xs text-zinc-500 dark:text-zinc-400">
          다섯 생활의 명장 단계와 거장 등급을 더한 값입니다. 명성이 오르면 반복 조작을 줄이는 편의가 열립니다.
        </p>
        <ul aria-label="편의 해금" className="mt-2 divide-y divide-zinc-200 dark:divide-zinc-700">
          {LIFE_PERKS.map((perk) => {
            const unlocked = view.renown >= perk.renown;
            return (
              <li key={perk.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 py-2 text-xs">
                <div className="min-w-0">
                  <p className="font-semibold text-zinc-900 dark:text-zinc-100">{perk.name}</p>
                  <p className="text-zinc-600 dark:text-zinc-300">{perk.description}</p>
                </div>
                <span
                  className={
                    unlocked
                      ? "font-semibold text-emerald-700 dark:text-emerald-300"
                      : "tabular-nums text-zinc-500 dark:text-zinc-400"
                  }
                >
                  {unlocked ? "열림" : `명성 ${perk.renown}`}
                </span>
              </li>
            );
          })}
        </ul>
      </div>

      <ul className="space-y-1.5">
        {view.activities.filter((entry) => entry.role || entry.stage > 0).map((entry) => (
          <MajorRow key={entry.id} entry={entry} />
        ))}
      </ul>
    </section>
  );
}

function CatalystRow({
  crafting,
  onCrafted,
  onNotice,
}: {
  crafting: LifeMajorView["crafting"];
  onCrafted: (view: LifeMajorView) => void;
  onNotice: (notice: { tone: "success" | "error"; text: string }) => void;
}) {
  const [busy, setBusy] = useState(false);
  const maxQuantity = Math.min(
    TEMPERING_CATALYST_MAX_BATCH,
    Math.floor(crafting.alloy / TEMPERING_CATALYST.recipe[LIFE_MAJOR_PRODUCT_ID.mining]),
    Math.floor(crafting.wood / TEMPERING_CATALYST.recipe[LIFE_MAJOR_PRODUCT_ID.woodcutting]),
  );
  const craft = async (quantity: number) => {
    setBusy(true);
    const result = await craftTemperingCatalyst(quantity);
    setBusy(false);
    if (result.ok) {
      onCrafted(result.view);
      onNotice({ tone: "success", text: `단련 촉매 ${quantity}개를 만들었습니다.` });
    } else {
      onNotice({ tone: "error", text: lifeMajorErrorLabel(result.error, "단련 촉매를 만들지 못했습니다.") });
    }
  };
  return (
    <div className={`${SURFACE_INSET} flex flex-wrap items-center gap-3 p-2.5`}>
      <div className="min-w-52 flex-1">
        <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">단련 촉매</p>
        <p className="text-xs text-zinc-500 dark:text-zinc-400">
          명장 합금 {crafting.alloy} · 명장 목재 {crafting.wood} · 보유 촉매 {crafting.catalysts}
        </p>
        <p className="text-xs text-zinc-500 dark:text-zinc-400">
          {CATALYST_RECIPE_TEXT}
        </p>
      </div>
      <LifeWorkshopQuantityControls
        maxQuantity={maxQuantity}
        unit="개"
        actionLabel="제작"
        inputLabel="단련 촉매 제작 수량"
        busy={busy}
        onSubmit={(quantity) => void craft(quantity)}
      />
    </div>
  );
}

function MajorRow({ entry }: { entry: LifeMajorActivityView }) {
  // 10단계 뒤에는 막대가 다음 거장 등급까지의 진행도를 보여 준다.
  const progress = entry.capped
    ? Math.min(100, (entry.grandXpInto / Math.max(1, entry.grandXpForNext)) * 100)
    : Math.min(100, (entry.stageXpInto / Math.max(1, entry.stageXpForNext)) * 100);
  return (
    <li className={`${SURFACE_INSET} p-2.5`}>
      <div className="flex items-center gap-2 text-sm">
        <span className="font-semibold text-zinc-900 dark:text-zinc-100">{entry.name}</span>
        {entry.role ? (
          <span className="text-xs font-semibold text-amber-700 dark:text-amber-300">
            {entry.role === "major" ? "주전공" : "부전공"}
          </span>
        ) : null}
        <span className="ml-auto font-semibold tabular-nums text-zinc-700 dark:text-zinc-200">
          {entry.capped
            ? `명장 ${entry.stage}단계 · 거장 ${entry.grandGrade.toLocaleString("ko-KR")}등급`
            : `명장 ${entry.stage}단계`}
        </span>
      </div>
      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
        <div className="h-full rounded-full bg-amber-500" style={{ width: `${progress}%` }} />
      </div>
      {entry.capped ? (
        <p className="mt-1.5 text-xs tabular-nums text-zinc-600 dark:text-zinc-300">
          다음 등급까지 {entry.grandXpInto.toLocaleString("ko-KR")} /{" "}
          {entry.grandXpForNext.toLocaleString("ko-KR")}
        </p>
      ) : null}
      {entry.role ? (
        <p className="mt-1.5 text-xs text-zinc-600 dark:text-zinc-300">
          {entry.effectText ? <span>{entry.effectText}</span> : null}
          {entry.productName && entry.productChancePct > 0 ? (
            <span>
              {entry.effectText ? " · " : ""}
              {entry.productName} 확률 {Number(entry.productChancePct.toFixed(3))}%
              {entry.productsEarned > 0
                ? ` · 누적 ${entry.productsEarned.toLocaleString("ko-KR")}개`
                : ""}
            </span>
          ) : null}
        </p>
      ) : (
        <p className="mt-1.5 text-xs text-zinc-500 dark:text-zinc-400">전공이 아니라 성장과 효과가 멈춰 있습니다.</p>
      )}
    </li>
  );
}
