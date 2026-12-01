"use client";

import { FarmItemIcon } from "@/adventure/v2/FarmItemIcon";
import {
  FARM_CROPS,
  FARM_ITEMS,
  type FarmCropId,
  type FarmItemInventory,
  type FarmItemId,
  type FarmSeedInventory,
} from "./farm";

export const FARM_TOAST_MS = 2800;

export const ITEM_LABELS = Object.fromEntries(
  Object.entries(FARM_ITEMS).map(([id, item]) => [id, item.name]),
) as Record<FarmItemId, string>;

export function FarmItemImage({
  itemId,
  alt,
  className = "h-12 w-12",
}: {
  itemId: FarmItemId;
  alt: string;
  className?: string;
}) {
  return <FarmItemIcon itemId={itemId} label={alt} className={className} />;
}

export function formatSeedRewards(seeds: FarmSeedInventory): string {
  const entries = Object.entries(seeds).filter(([, count]) => (count ?? 0) > 0) as [
    FarmCropId,
    number,
  ][];
  if (entries.length === 0) return "씨앗 없음";
  return entries
    .map(([cropId, count]) => `${FARM_CROPS[cropId].seedName} ${count}개`)
    .join(", ");
}

export function hasSeedRewards(seeds: FarmSeedInventory): boolean {
  return Object.values(seeds).some((count) => (count ?? 0) > 0);
}

export function hasRequiredItems(
  inventory: FarmItemInventory,
  requirements: FarmItemInventory,
): boolean {
  return Object.entries(requirements).every(([itemId, count]) => {
    const required = Math.max(0, Math.floor(Number(count) || 0));
    return (inventory[itemId as FarmItemId] ?? 0) >= required;
  });
}
