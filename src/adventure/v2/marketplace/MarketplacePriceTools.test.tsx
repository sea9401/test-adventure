// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MarketToolsDialog } from "./MarketplacePriceTools";
import type { MarketplaceStackGroup } from "./marketplaceShared";

const group = {
  key: "material:v2_red_enhance_stone",
  kind: "material",
  itemId: "v2_red_enhance_stone",
  itemName: "붉은 강화석",
  minUnitPrice: 1_000,
  listings: [],
} as unknown as MarketplaceStackGroup;

function zIndexOf(className: string): number {
  return Number(/(?:^|\s)z-\[?(\d+)\]?(?:\s|$)/.exec(className)?.[1]);
}

describe("MarketToolsDialog", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ points: [] })));
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("닫기 버튼이 가리지 않도록 게임 상단 바보다 위에 뜬다", async () => {
    const onClose = vi.fn();
    const { container } = render(
      <MarketToolsDialog group={group} busy={false} onCreateAlert={vi.fn()} onClose={onClose} />,
    );
    await screen.findByText("최근 체결 기록이 없어요.");

    const chrome = readFileSync("src/adventure/v2/GameChrome.tsx", "utf8");
    const headerClass = /SURFACE_GAME_HEADER\} ([^`]+)`/.exec(chrome)?.[1] ?? "";
    const headerZ = zIndexOf(headerClass);
    expect(headerZ).toBeGreaterThan(0);
    expect(zIndexOf((container.firstElementChild as HTMLElement).className)).toBeGreaterThan(headerZ);

    fireEvent.click(screen.getByRole("button", { name: "닫기" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
