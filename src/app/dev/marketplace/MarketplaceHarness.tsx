"use client";

import {
  V2MarketplaceView,
  type MarketplacePreviewData,
} from "@/adventure/v2/V2MarketplaceView";
import { GameStateProvider } from "@/adventure/v2/GameStateProvider";
import { RewardToastProvider } from "@/adventure/v2/RewardToastProvider";
import { V2_EQUIPMENT } from "@/adventure/data/v2/v2Equipment";

const weaponSamples = Object.values(V2_EQUIPMENT)
  .filter((item) => item.slot === "weapon")
  .slice(0, 3);

const listings = weaponSamples.map((item, index) => ({
  id: index + 1,
  isMine: false,
  isHighestBidder: index === 0,
  hasMyBid: index === 0,
  kind: "equip" as const,
  itemId: item.id,
  itemName: item.name,
  quantity: 1,
  price: [840_000, 1_020_000, 1_340_000][index],
  instancePayload:
    index === 1
      ? { craftedBy: { name: "망치장이", level: 4, masterwork: true } }
      : {},
  createdAt: new Date(Date.now() - (index + 1) * 18 * 60_000).toISOString(),
  bidEndsAt: new Date(Date.now() + (index + 1) * 60 * 60_000).toISOString(),
  expiresAt: new Date(Date.now() + (index + 3) * 60 * 60_000).toISOString(),
  highestBid: index === 0 ? 850_000 : null,
  bidCount: index === 0 ? 3 : 0,
  bidResolvedAt: null,
  nextBid: index === 0 ? 892_500 : 1,
}));

const prices: MarketplacePreviewData["prices"] = Object.fromEntries(
  weaponSamples.map((item) => [
    item.id,
    { n: 12, avg: 1_000_000, min: 780_000, max: 1_420_000 },
  ]),
);

const crafter = {
  userId: "preview-smith",
  name: "망치장이",
  profession: "blacksmith" as const,
  level: 10,
  craftedAt: "2026-12-01T00:00:00.000Z",
};

// 판매 탭 미리보기용 보유 장비 — 일반·유니크·제작품·잠금(판매 목록에서 빠짐)을 섞는다.
const owned: MarketplacePreviewData["owned"] = [
  { iid: "w1", id: "v2_iron_sword", roll: { power: 9, weight: 2 } },
  { iid: "w2", id: "v2_boss_mountain_axe", roll: { power: 30, weight: 5 } },
  { iid: "w3", id: "v2_mithril_sword", roll: { power: 22, weight: 3 } },
  { iid: "w4", id: "v2_iron_sword", locked: true },
  { iid: "w5", id: "v2_boss_canyon_fang", craftedBy: { ...crafter, masterwork: true } },
  { iid: "w6", id: "v2_mithril_sword", craftedBy: crafter },
];

export const marketplacePreview: MarketplacePreviewData = {
  viewerGold: 12_340_000,
  auctionHours: 6,
  bidExtensionWindowMinutes: 10,
  bidExtensionMinutes: 10,
  listings,
  prices,
  owned,
};

export function MarketplaceHarness() {
  return (
    <GameStateProvider>
      <RewardToastProvider>
        <V2MarketplaceView onBack={() => {}} preview={marketplacePreview} />
      </RewardToastProvider>
    </GameStateProvider>
  );
}
