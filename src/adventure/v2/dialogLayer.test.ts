import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// 화면 높이 가까이 커지는 창들. 게임 상단 바보다 아래에 두면 낮은 창에서 머리의 닫기 버튼이 가린다.
const TALL_DIALOGS = [
  "src/adventure/marketplace/SendMessageModal.tsx",
  "src/adventure/rankings/RankingsView.tsx",
  "src/adventure/v2/EquipmentCodexBulkDialog.tsx",
  "src/adventure/v2/SparringFullLogDialog.tsx",
  "src/adventure/v2/StormExpeditionAutoPlanDialog.tsx",
  "src/adventure/v2/StormExpeditionAutoplayResultDialog.tsx",
  "src/adventure/v2/StormExpeditionGuideDialog.tsx",
  "src/adventure/v2/StormExpeditionNodeDialog.tsx",
  "src/adventure/v2/V2InboxView.tsx",
  "src/adventure/v2/guild/GuildContributionDetailDialog.tsx",
  "src/adventure/v2/marketplace/MarketplacePriceTools.tsx",
];

function zIndexes(source: string, pattern: RegExp): number[] {
  return [...source.matchAll(pattern)].map((match) => Number(match[1]));
}

describe("키 큰 창의 겹침 순서", () => {
  const [headerZ] = zIndexes(
    readFileSync("src/adventure/v2/GameChrome.tsx", "utf8"),
    /SURFACE_GAME_HEADER\}[^`]*\bz-\[?(\d+)/g,
  );

  it.each(TALL_DIALOGS)("%s 창은 게임 상단 바보다 위에 뜬다", (path) => {
    const layers = zIndexes(readFileSync(path, "utf8"), /\bfixed inset-0 z-\[?(\d+)/g);
    expect(headerZ).toBeGreaterThan(0);
    expect(layers.length).toBeGreaterThan(0);
    for (const layer of layers) expect(layer).toBeGreaterThan(headerZ);
  });
});
