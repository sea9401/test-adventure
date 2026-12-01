"use client";

import { Card } from "@/components/ui/Card";
import { TabBar } from "@/components/ui/TabBar";
import { Pagination } from "@/components/ui/Pagination";
import type {
  V2EquipInstance,
  V2EquipSlot,
  V2EquipDisplayTier,
} from "@/adventure/data/v2/v2Equipment";
import {
  EquipmentCardGrid,
  type EquipmentCard,
} from "@/adventure/v2/V2InventoryView";
import type { EnhanceCandidateFilter } from "@/adventure/v2/v2EnhanceList";
import { EnhanceCandidateFilters } from "./EnhanceCandidateFilters";
import type { Dispatch, SetStateAction } from "react";
import { SLOT_TABS } from "./smithyForgeShared";

export function SmithyEquipmentPicker({
  tab,
  setTab,
  setCandidateFilter,
  setSelectedIid,
  setMsg,
  setFeedIid,
  setStormRefineConfirmOpen,
  tabInstances,
  activeFilter,
  tierOptions,
  lockedCount,
  selectedIid,
  pager,
  equipped,
}: {
  tab: V2EquipSlot;
  setTab: Dispatch<SetStateAction<V2EquipSlot>>;
  setCandidateFilter: Dispatch<SetStateAction<EnhanceCandidateFilter>>;
  setSelectedIid: Dispatch<SetStateAction<string | null>>;
  setMsg: Dispatch<SetStateAction<{ kind: "success" | "fail" | "error"; text: string; } | null>>;
  setFeedIid: Dispatch<SetStateAction<string | null>>;
  setStormRefineConfirmOpen: Dispatch<SetStateAction<boolean>>;
  tabInstances: V2EquipInstance[];
  activeFilter: EnhanceCandidateFilter;
  tierOptions: { tier: V2EquipDisplayTier; count: number; }[];
  lockedCount: number;
  selectedIid: string | null;
  pager: { page: number; pageCount: number; pageItems: V2EquipInstance[]; setPage: (n: number) => void; next: () => void; prev: () => void; hasNext: boolean; hasPrev: boolean; };
  equipped: Partial<Record<V2EquipSlot, string>>;
}) {
  return (
    <Card as="section" padding="sm">
      <TabBar
        tabs={SLOT_TABS}
        active={tab}
        onChange={(t) => {
          setTab(t);
          // 티어 구성은 부위마다 달라 부위를 바꾸면 티어만 처음으로 돌린다.
          setCandidateFilter((f) => ({ ...f, tier: "all" }));
          setSelectedIid(null);
          setMsg(null);
          setFeedIid(null);
          setStormRefineConfirmOpen(false);
        }}
        ariaLabel="강화 슬롯"
        size="sm"
        variant="highlight"
        scrollable
      />
      {tabInstances.length > 0 && (
        <div className="mt-2">
          <EnhanceCandidateFilters
            filter={activeFilter}
            onChange={setCandidateFilter}
            tierOptions={tierOptions}
            totalCount={tabInstances.length}
            lockedCount={lockedCount}
          />
        </div>
      )}
      <div className="mt-2">
        <EquipmentCardGrid
          selectedIid={selectedIid}
          emptyState={
            tabInstances.length > 0
              ? {
                  title: "조건에 맞는 장비가 없습니다",
                  message: "검색어를 지우거나 티어·잠금 보기를 바꿔 주세요.",
                }
              : undefined
          }
          cards={pager.pageItems.map(
            (inst: V2EquipInstance): EquipmentCard => ({
              inst,
              isEquipped: (equipped[tab] ?? null) === inst.iid,
            }),
          )}
          onOpenCard={(inst) => {
            setSelectedIid(inst.iid);
            setMsg(null);
            setFeedIid(null);
            setStormRefineConfirmOpen(false);
          }}
        />
        <Pagination
          page={pager.page}
          pageCount={pager.pageCount}
          setPage={pager.setPage}
        />
      </div>
    </Card>
  );
}
