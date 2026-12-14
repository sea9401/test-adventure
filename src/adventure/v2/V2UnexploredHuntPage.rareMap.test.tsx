// @vitest-environment jsdom

import { cleanup, render, waitFor } from "@testing-library/react";
import type { ComponentProps } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { RareMapInstance } from "@/adventure/data/v2/rareMaps";

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  floorProps: null as Record<string, unknown> | null,
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mocks.push }),
}));
vi.mock("@/adventure/data/v2/coreLoopConfig", async (importActual) => ({
  ...(await importActual<typeof import("@/adventure/data/v2/coreLoopConfig")>()),
  V2_UNEXPLORED: true,
}));
vi.mock("./GameStateProvider", () => ({
  useGameState: () => ({
    viewerName: "모험가",
    viewerGender: "male",
    viewerLevel: 100,
    stamina: { current: 100, lastUpdatedAt: 0 },
    setStamina: vi.fn(),
    frontierDepth: 10,
    setFrontierDepth: vi.fn(),
    refreshGameState: vi.fn(),
    applyResourcePatch: vi.fn(),
    setCombatCooldown: vi.fn(),
  }),
}));
vi.mock("./unexploredHuntPageModel", () => ({
  unexploredSnapshotToHuntSummary: () => ({ difficulty: 105 }),
}));
vi.mock("./V2DungeonFloorView", () => ({
  V2DungeonFloorView: (props: ComponentProps<"div">) => {
    mocks.floorProps = props as Record<string, unknown>;
    return null;
  },
}));

import { V2UnexploredHuntPage } from "./V2UnexploredHuntPage";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  mocks.push.mockReset();
  mocks.floorProps = null;
});

describe("미개척지 사냥 화면의 희귀 탐사 지도", () => {
  it("지도를 고르면 그 지도의 일반 사냥터 희귀 탐사로 이동한다", async () => {
    // Break caught: 미개척지 화면이 지도 입장 동작을 넘기지 않아 단추가 보이지 않는다(건의 #956).
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            ok: true,
            snapshot: { eligible: true, level: 100, selectedNodeIds: ["start"] },
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
      ),
    );

    render(<V2UnexploredHuntPage />);

    await waitFor(() => expect(mocks.floorProps).not.toBeNull());
    const onEnterRareMap = mocks.floorProps?.onEnterRareMap as
      | ((map: RareMapInstance) => void)
      | undefined;
    expect(onEnterRareMap).toBeTypeOf("function");

    onEnterRareMap?.({
      iid: "found-in-unexplored",
      kind: "worn_map",
      depth: 10,
      runsLeft: 30,
      foundAt: 0,
    });
    expect(mocks.push).toHaveBeenCalledWith(
      "/battle/dungeon/10?rareMap=found-in-unexplored",
    );
  });
});
