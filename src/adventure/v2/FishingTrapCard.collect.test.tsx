// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FishingTrapCard } from "./FishingTrapCard";
import { FISHING_TRAP_DURATION_MS } from "./fishingTrap";

afterEach(() => {
  cleanup();
});

describe("통발 걷기 버튼", () => {
  it("방금 놓아 한 마리도 없는 통발도 누르면 걷는다", () => {
    // Break caught: 0마리일 때 버튼이 꺼져 있어 잘못 놓은 통발을 치울 수 없다.
    const onCollect = vi.fn(async () => {});
    const placedAt = Date.now() - 5_000;
    render(
      <FishingTrapCard
        trap={{
          spotId: "village_pier",
          spotName: "마을 선착장",
          placedAt,
          fullAt: placedAt + FISHING_TRAP_DURATION_MS,
        }}
        result={null}
        loading={false}
        defaultSpotId="village_pier"
        onPlace={vi.fn(async () => {})}
        onCollect={onCollect}
      />,
    );

    // 걷는 버튼은 하나뿐이다. 걷은 뒤에는 카드가 놓기 버튼으로 돌아가므로 다시 놓기는 따로 두지 않는다.
    const buttons = screen.getAllByRole("button");
    expect(buttons).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "통발 걷기" }));
    expect(onCollect).toHaveBeenCalledTimes(1);
    expect(onCollect).toHaveBeenCalledWith();
  });

  it("걷은 뒤에는 통발이 있던 낚시터가 놓을 곳으로 골라져 있다", () => {
    // Break caught: 다른 낚시터를 보다가 걷으면 놓을 곳이 보고 있던 낚시터로 바뀌어, 같은 자리에 다시 놓으려면 낚시터부터 다시 골라야 한다.
    const placedAt = Date.now() - FISHING_TRAP_DURATION_MS;
    const props = {
      result: null,
      loading: false,
      defaultSpotId: "village_pier" as const,
      onPlace: vi.fn(async () => {}),
      onCollect: vi.fn(async () => {}),
    };
    const view = render(
      <FishingTrapCard
        {...props}
        trap={{
          spotId: "mist_lake",
          spotName: "안개 호수",
          placedAt,
          fullAt: placedAt + FISHING_TRAP_DURATION_MS,
        }}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "통발 걷기" }));
    view.rerender(<FishingTrapCard {...props} trap={null} />);

    expect(screen.getByRole("button", { name: "안개 호수에 통발 놓기" })).toBeTruthy();
  });
});
