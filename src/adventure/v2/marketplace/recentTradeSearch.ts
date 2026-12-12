import { skillSecretKindOfListingItemId, skillSecretSearchText } from "@/adventure/v2/skillSecrets/skillSecretSearch";

/** 최근 거래 찾기: 품목 이름으로 찾고, 비결은 대상 스킬 이름으로도 찾는다. */
export function filterMarketplaceRecentTrades<
  T extends { itemName: string; itemId?: string },
>(rows: T[], search: string): T[] {
  const query = search.trim().toLocaleLowerCase("ko-KR");
  if (!query) return rows;
  return rows.filter((row) => {
    if (row.itemName.toLocaleLowerCase("ko-KR").includes(query)) return true;
    const kind = row.itemId ? skillSecretKindOfListingItemId(row.itemId) : null;
    return kind !== null && skillSecretSearchText(kind).includes(query);
  });
}
