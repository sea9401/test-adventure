"use client";

import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { equipSkillSecret, markSkillSecretsSeen, setSkillSecretLocked, skillSecretSlotStatus, unequipSkillSecret } from "@/adventure/data/v2/skillSecretLoadout";
import {
  allocateSecretBranch,
  refundSecretBranch,
  secretBranchNodeId,
  secretBranchProgress,
  setSecretTarget,
} from "@/adventure/data/v2/skillSecretBranch";
import { discoveredSkillSecretKinds, emptySkillSecretSave, type SkillSecretItem, type SkillSecretSave } from "@/adventure/data/v2/skillSecretSave";
import { craftSkillSecret, dismantleSkillSecrets, mergeSkillSecrets } from "@/adventure/data/v2/skillSecretWorkshop";
import { UNEXPLORED_MONSTER_POOLS } from "@/adventure/data/v2/unexploredMonsterPools";
import type { V2SkillId } from "@/adventure/data/v2/v2Skills";
import { CombatLoadoutPresetList } from "@/adventure/v2/V2CombatLoadoutPresetsView";
import { GameStateProvider } from "@/adventure/v2/GameStateProvider";
import { UnexploredHuntSummaryPanel } from "@/adventure/v2/V2DungeonFloorView";
import { V2UnexploredTreeView } from "@/adventure/v2/V2UnexploredTreeView";
import type { UnexploredClientSnapshot } from "@/adventure/v2/unexploredTreeModel";
import { UNEXPLORED_SUMMON_STONE_GOLD_COST } from "@/adventure/data/v2/unexploredBosses";
import { shortestUnexploredPath } from "@/adventure/data/v2/unexploredTree";
import { UNEXPLORED_REFUND_GOLD_COST, unexploredSnapshot } from "@/lib/server/unexploredService";
import { V2SkillSecretsView } from "@/adventure/v2/V2SkillSecretsView";
import { MarketplaceSkillSecretBrowse } from "@/adventure/v2/marketplace/MarketplaceSkillSecretBrowse";
import { MarketplaceSkillSecretSell } from "@/adventure/v2/marketplace/MarketplaceSkillSecretSell";
import type { Listing } from "@/adventure/v2/marketplace/marketplaceShared";
import { SkillSecretHuntRewards } from "@/adventure/v2/skillSecrets/SkillSecretHuntRewards";
import { SecretBranchDetail } from "@/adventure/v2/unexplored/SecretBranchDetail";
import { SecretMasteryBar } from "@/adventure/v2/unexplored/SecretMasteryBar";
import { isUnexploredPresetIndex } from "@/adventure/data/v2/unexploredState";
import { useSecretBranch } from "@/adventure/v2/unexplored/useSecretBranch";
import { V2_ITEM_TABS } from "@/adventure/v2/v2ItemListShared";
import { PageShell } from "@/components/ui/PageShell";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { SURFACE_CARD } from "@/components/ui/surfaces";
import { TabBar } from "@/components/ui/TabBar";

// 룬 화면 시안 — /api/v2/skill-secrets 요청을 이 페이지 안의 예시 저장으로 응답한다.
//   끼기·빼기·잠금·분해·합성·제작은 실제 규칙(순수 함수)으로 동작한다. ?view=empty 는 빈 화면,
//   ?view=others 는 가지 노드 상세·사냥 결과 줄·프리셋·거래소 분류를 한 화면에 모아 보인다.
//   ?view=tree 는 탐사망 지도 위의 룬 가지(찍기·되돌리기·표적)를 보인다.
const NOW = "2026-12-10T12:00:00.000Z";
const item = (iid: string, kindId: string, grade: SkillSecretItem["grade"], value: number, extra: Partial<SkillSecretItem> = {}): SkillSecretItem =>
  ({ iid, kindId, grade, value, bound: false, locked: false, obtainedAt: NOW, seen: true, ...extra }) as SkillSecretItem;

const SAMPLE_ITEMS_DISCOVERED = ["yeongnin", "hwaheun", "baldok", "sayeon", "heobo", "cheolong", "dokryu", "ilseom", "samchim", "gyeolsa"];
const SAMPLE: SkillSecretSave = {
  ...emptySkillSecretSave(),
  mastery: 31,
  // 탐사망 프리셋 1에만 찍어 두었다. 다른 프리셋으로 바꾸면 빈 가지가 보인다.
  branchPresets: [
    [
      secretBranchNodeId("red_berserkers", "search"),
      secretBranchNodeId("red_berserkers", "target"),
      secretBranchNodeId("venom_colony", "search"),
      secretBranchNodeId("red_berserkers", "refine"),
    ],
    [],
    [],
    [],
    [],
  ],
  targets: { red_berserkers: "v2c_celestialdragon_breath" },
  discovered: discoveredSkillSecretKinds(SAMPLE_ITEMS_DISCOVERED, []),
  fragments: 212,
  slots: ["s1", "s2", null],
  items: [
    item("s1", "yeongnin", "high", 7, { bound: true }),
    item("s2", "hwaheun", "mid", 18, { bound: true }),
    item("s3", "baldok", "high", 13, { seen: false }),
    item("s4", "yeongnin", "low", 2),
    item("s5", "sayeon", "low", 24, { locked: true }),
    item("s6", "heobo", "low", 7),
    item("s7", "yeongnin", "low", 2),
    item("s8", "cheolong", "mid", 14, { seen: false }),
    item("s9", "dokryu", "low", 1),
    item("s10", "ilseom", "apex", 26),
  ],
};
const EQUIPPED: V2SkillId[] = ["v2c_celestialdragon_combo", "v2c_myriadvenom_mutation", "v2c_celestialdragon_breath"];

let current: SkillSecretSave = SAMPLE;
let installed = false;
let seq = 100;

function viewOf(save: SkillSecretSave) {
  return {
    ok: true,
    save,
    branch: { ...secretBranchProgress(save, 0), refundGoldCost: UNEXPLORED_REFUND_GOLD_COST },
    slotStatus: skillSecretSlotStatus(save, EQUIPPED),
    equippedSkillIds: EQUIPPED,
    wallet: { gold: 2_400_000, bankedGold: 18_000_000 },
    poolMaterials: Object.fromEntries(UNEXPLORED_MONSTER_POOLS.map((pool, index) => [pool.id, index % 3 === 0 ? 4 : 36])),
  };
}

function act(body: Record<string, unknown>): Response {
  const fail = (error: string) => Response.json({ ok: false, error }, { status: 409 });
  const preset = isUnexploredPresetIndex(body.presetIndex) ? body.presetIndex : 0;
  const now = new Date(NOW);
  switch (body.action) {
    case "equip": {
      const out = equipSkillSecret(current, Number(body.slot), String(body.iid));
      if (!out.ok) return fail(out.error);
      current = out.save;
      return Response.json({ ...viewOf(current), result: { newlyBound: out.newlyBound } });
    }
    case "unequip":
      current = unequipSkillSecret(current, Number(body.slot));
      return Response.json(viewOf(current));
    case "lock": {
      const next = setSkillSecretLocked(current, String(body.iid), Boolean(body.locked));
      if (!next) return fail("not_found");
      current = next;
      return Response.json(viewOf(current));
    }
    case "seen":
      current = markSkillSecretsSeen(current, body.iids as string[]);
      return Response.json(viewOf(current));
    case "dismantle": {
      const out = dismantleSkillSecrets(current, body.iids as string[], preset);
      if (!out.ok) return fail(out.error);
      current = out.save;
      return Response.json({ ...viewOf(current), result: { fragmentsGained: out.fragmentsGained } });
    }
    case "branch_allocate":
    case "branch_refund":
    case "set_target": {
      const out =
        body.action === "branch_allocate"
          ? allocateSecretBranch(current, preset, String(body.nodeId))
          : body.action === "branch_refund"
            ? refundSecretBranch(current, preset, String(body.nodeId))
            : setSecretTarget(current, preset, body.poolId as never, body.targetId as string | null);
      if ("error" in out) return fail(out.error);
      current = out;
      return Response.json(viewOf(current));
    }
    case "merge": {
      const out = mergeSkillSecrets(current, body.iids as string[], Math.random, `m${seq++}`, now, preset);
      if (!out.ok) return fail(out.error);
      current = out.save;
      return Response.json({ ...viewOf(current), result: { success: out.success, item: out.item } });
    }
    case "craft": {
      const out = craftSkillSecret(current, body.kindId as never, body.grade as never, Math.random, `c${seq++}`, now);
      if (!out.ok) return fail(out.error);
      current = out.save;
      return Response.json({ ...viewOf(current), result: { item: out.item } });
    }
    default:
      return fail("bad_request");
  }
}

function installMockFetch(empty: boolean) {
  if (installed || typeof window === "undefined") return;
  installed = true;
  if (empty) current = emptySkillSecretSave();
  const realFetch = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (!url.includes("/api/v2/skill-secrets")) return realFetch(input, init);
    if (!init?.method || init.method === "GET") return Response.json(viewOf(current));
    return act(JSON.parse(String(init.body ?? "{}")));
  };
}

const listing = (id: number, itemId: string, value: number, price: number, bidCount = 0): Listing => ({
  id, isMine: false, isHighestBidder: false, hasMyBid: false, kind: "consumable", itemId, itemName: itemId,
  quantity: 1, price, instancePayload: { kind: "skill_secret", value }, createdAt: NOW,
  bidEndsAt: "2026-12-10T16:20:00.000Z", expiresAt: "2026-12-12T12:00:00.000Z",
  highestBid: bidCount > 0 ? Math.round(price * 1.1) : null, bidCount, bidResolvedAt: null, nextBid: price,
});

function OtherSurfaces() {
  const secretBranch = useSecretBranch({ fetchOnMount: true, presetIndex: 0 });
  const [tab, setTab] = useState<string>("skill_secret");
  const [sellPrices, setSellPrices] = useState<Record<string, string>>({});
  return (
    <PageShell>
      <SectionHeading title="미개척지 탐사망 · 탐색 숙련과 가지 상세" />
      <div className="space-y-3 lg:max-w-md">
        {secretBranch.view && <SecretMasteryBar progress={secretBranch.view.branch} />}
        <SecretBranchDetail controller={secretBranch} nodeId={secretBranchNodeId("red_berserkers", "target")} />
      </div>

      <SectionHeading title="사냥 결과 · 보상 줄" />
      <section className={`${SURFACE_CARD} p-4 lg:max-w-md`}>
        <SkillSecretHuntRewards drops={[{ kindId: "dokryu", grade: "apex", value: 4 }]} />
        <SkillSecretHuntRewards drops={[{ kindId: "heungeum", grade: "low", value: 1 }, { kindId: "yeongnin", grade: "mid", value: 3 }]} />
        <UnexploredHuntSummaryPanel summary={{ difficulty: 118, encounterShares: [{ kind: "base", share: 30 }, { kind: "pool", poolId: "red_berserkers", share: 30 }] as never, rewardPct: { gold: 0, baseMaterial: 0, equipment: 0, quality: 0, specialMaterial: 20, rare: 0 } as never, rareCopyChancePct: 0, traceEnabled: true, traceExtraChancePct: 0 }} />
      </section>

      <SectionHeading title="전투 프리셋" />
      <CombatLoadoutPresetList
        presets={[
          { name: "탑 등반", savedAt: NOW, skills: EQUIPPED, pattern: null, equipment: {}, skillSecrets: ["s1", "s2", null] } as never,
          { name: "아레나", savedAt: NOW, skills: EQUIPPED, pattern: null, equipment: {}, skillSecrets: ["s4", null, "gone"] } as never,
          { name: "룬 전 저장", savedAt: NOW, skills: EQUIPPED, pattern: null, equipment: {} } as never,
        ]}
        activeSlot={0}
        sp={null}
        busySlot={null}
        draftName=""
        onDraftNameChange={() => undefined}
        onSave={() => undefined}
        onApply={() => undefined}
        onDelete={() => undefined}
        onOverwrite={() => undefined}
        onRename={() => undefined}
        onMove={() => undefined}
        onLink={() => undefined}
        skillSecretItems={SAMPLE.items}
      />

      <SectionHeading title="거래소 · 룬 분류" />
      <TabBar tabs={[...V2_ITEM_TABS.slice(0, 6), { key: "skill_secret", label: "룬" }, ...V2_ITEM_TABS.slice(6)]} active={tab} onChange={setTab} ariaLabel="거래소 목록 분류" scrollable />
      <MarketplaceSkillSecretBrowse
        clockMs={Date.parse(NOW)}
        busy={false}
        onBid={() => undefined}
        listings={[
          listing(1, "skill_secret:yeongnin:high", 7, 18_000_000, 3),
          listing(2, "skill_secret:yeongnin:high", 6, 9_500_000),
          listing(3, "skill_secret:sayeon:mid", 27, 2_400_000, 1),
          listing(4, "skill_secret:dokryu:low", 1, 300_000),
        ]}
      />

      <SectionHeading title="거래소 · 룬 판매" />
      <MarketplaceSkillSecretSell save={SAMPLE} prices={sellPrices} setPrices={setSellPrices} busy={false} onList={() => undefined} />
    </PageShell>
  );
}

/** 탐사망 지도 위의 룬 가지. 탐사망은 붉은 광전대 무리까지 찍은 예시다. */
function TreePreview() {
  const [snapshot] = useState(() => ({
    ...unexploredSnapshot({
      level: 100,
      gold: 2_400_000,
      bankedGold: 18_000_000,
      unexplored: { xpPoints: 12, selectedNodeIds: shortestUnexploredPath("enh-red_berserkers-focus") },
    }),
    summonStoneCraftCost: {
      baseGoldCost: UNEXPLORED_SUMMON_STONE_GOLD_COST,
      goldCost: UNEXPLORED_SUMMON_STONE_GOLD_COST,
      liberationDiscountPct: 0,
    },
  }) as UnexploredClientSnapshot);
  return (
    <GameStateProvider>
      <V2UnexploredTreeView initialSnapshot={snapshot} initialSecretView={viewOf(current)} onBack={() => undefined} />
    </GameStateProvider>
  );
}

function SkillSecretsPreview() {
  const params = useSearchParams();
  const mode = params.get("view");
  useState(() => installMockFetch(mode === "empty"));
  if (mode === "others") return <OtherSurfaces />;
  if (mode === "tree") return <TreePreview />;
  return <V2SkillSecretsView />;
}

export default function SkillSecretsPreviewPage() {
  return (
    <Suspense>
      <SkillSecretsPreview />
    </Suspense>
  );
}
