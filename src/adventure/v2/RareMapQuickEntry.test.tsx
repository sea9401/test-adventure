// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  heldRareMapsAfterExpedition,
  RareMapEntryButton,
  RareMapEntryList,
  RareMapEntryModeSetting,
  sortHuntRareMaps,
} from "./RareMapQuickEntry";
import type { RareMapInstance } from "@/adventure/data/v2/rareMaps";

const maps: RareMapInstance[] = [
  {
    iid: "rm-later",
    kind: "sage_map",
    depth: 84,
    runsLeft: 30,
    foundAt: 2_000,
  },
  {
    iid: "rm-location",
    kind: "secret_shop_map",
    depth: 84,
    runsLeft: 1,
    foundAt: 500,
  },
  {
    iid: "rm-first",
    kind: "worn_map",
    depth: 82,
    runsLeft: 17,
    foundAt: 1_000,
  },
];

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("희귀 탐사 빠른 입장", () => {
  it("사냥형 지도만 만료 순으로 정렬한다", () => {
    // Break caught: a location map or later-expiring map becomes the default hunt action.
    expect(sortHuntRareMaps(maps).map((map) => map.iid)).toEqual([
      "rm-first",
      "rm-later",
    ]);
  });

  it("바로 입장이면 단추를 누르는 즉시 가장 먼저 만료되는 지도로 들어간다", () => {
    // Break caught: 지도를 고를 필요가 없는데도 목록을 한 번 더 거친다.
    vi.useFakeTimers();
    vi.setSystemTime(10_000);
    const onEnter = vi.fn();
    const onToggle = vi.fn();
    render(
      <RareMapEntryButton
        maps={maps}
        clockOffsetMs={-9_000}
        mode="direct"
        onEnter={onEnter}
        open={false}
        onToggle={onToggle}
      />,
    );

    const button = screen.getByRole("button", {
      name: "희귀 탐사 입장: 낡은 탐사로, 지도 2개, 남은 시간 30분",
    });
    // 펼칠 목록이 없으므로 펼침 상태를 알리지 않는다.
    expect(button.hasAttribute("aria-expanded")).toBe(false);
    fireEvent.click(button);
    expect(onEnter).toHaveBeenCalledTimes(1);
    expect(onEnter).toHaveBeenCalledWith(maps[2]);
    expect(onToggle).not.toHaveBeenCalled();
  });

  it("목록에서 고르기이면 단추는 가장 먼저 만료되는 지도의 남은 시간과 지도 수를 보여 주고 목록을 여닫는다", () => {
    vi.useFakeTimers();
    vi.setSystemTime(10_000);
    const onToggle = vi.fn();
    // 서버가 이 기기보다 9초 느리다고 보면 서버 시각은 1,000이고 낡은 탐사로(1,000에 발견)는 30분이 그대로 남는다.
    render(
      <RareMapEntryButton
        maps={maps}
        clockOffsetMs={-9_000}
        mode="list"
        onEnter={vi.fn()}
        open={false}
        onToggle={onToggle}
      />,
    );

    const button = screen.getByRole("button", {
      name: "희귀 탐사 지도 2개, 남은 시간 30분",
    });
    expect(button.getAttribute("aria-expanded")).toBe("false");
    expect(button.textContent).toContain("30분");
    expect(button.textContent).toContain("2");
    fireEvent.click(button);
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it("전투 설정에서 단추 동작을 고르면 고른 값을 알린다", () => {
    // Break caught: 설정 칸이 지금 고른 동작을 보여 주지 않거나, 눌러도 바뀌지 않는다.
    const onChange = vi.fn();
    render(<RareMapEntryModeSetting mode="direct" onChange={onChange} />);

    const direct = screen.getByRole("button", { name: "바로 입장" });
    const list = screen.getByRole("button", { name: "목록에서 고르기" });
    expect(direct.getAttribute("aria-pressed")).toBe("true");
    expect(list.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(list);
    expect(onChange).toHaveBeenCalledWith("list");
  });

  it("지도가 한 장이면 수를 붙이지 않고, 사냥형 지도가 없으면 단추를 그리지 않는다", () => {
    vi.useFakeTimers();
    vi.setSystemTime(10_000);
    const view = render(
      <RareMapEntryButton
        maps={[maps[2]]}
        clockOffsetMs={-9_000}
        mode="list"
        onEnter={vi.fn()}
        open={false}
        onToggle={vi.fn()}
      />,
    );
    expect(
      screen.getByRole("button", { name: "희귀 탐사 지도 1개, 남은 시간 30분" })
        .textContent,
    ).toBe("30분");

    view.rerender(
      <RareMapEntryButton
        maps={[maps[1]]}
        clockOffsetMs={-9_000}
        mode="list"
        onEnter={vi.fn()}
        open={false}
        onToggle={vi.fn()}
      />,
    );
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("시간이 다 된 지도는 한 번만 만료를 알린다", () => {
    // Break caught: an expired map stays enterable, or the parent is told about the same map every second.
    vi.useFakeTimers();
    vi.setSystemTime(10_000);
    const onExpire = vi.fn();
    render(
      <RareMapEntryButton
        maps={maps}
        clockOffsetMs={-9_000}
        mode="list"
        onEnter={vi.fn()}
        open={false}
        onToggle={vi.fn()}
        onExpire={onExpire}
      />,
    );
    expect(onExpire).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(30 * 60 * 1_000 + 3_000);
    });
    // 낡은 탐사로(1,000에 발견)는 끝났고 현자의 탐사로(2,000에 발견)도 1초 뒤에 끝난다.
    expect(onExpire.mock.calls.map(([map]) => map.iid)).toEqual([
      "rm-first",
      "rm-later",
    ]);
  });

  it("목록은 지역, 보상 회분, 남은 시간을 보여 주고 누른 지도로 입장한다", () => {
    vi.useFakeTimers();
    vi.setSystemTime(10_000);
    const onEnter = vi.fn();
    render(
      <RareMapEntryList maps={maps} clockOffsetMs={-9_000} onEnter={onEnter} />,
    );

    expect(screen.getByText("희귀 탐사 · 지도 2개")).toBeDefined();
    const first = screen.getByRole("button", { name: "낡은 탐사로 입장" });
    expect(first.textContent).toContain("별의 무덤 · 심부 · 보상 17회분");
    expect(first.textContent).toContain("남은 시간 30:00");
    const buttons = screen.getAllByRole("button");
    expect(buttons.map((b) => b.getAttribute("aria-label"))).toEqual([
      "낡은 탐사로 입장",
      "현자의 탐사로 입장",
    ]);
    fireEvent.click(screen.getByRole("button", { name: "현자의 탐사로 입장" }));
    expect(onEnter).toHaveBeenCalledWith(maps[0]);
  });

  it("서버 시각을 아직 모르면 남은 시간을 적지 않는다", () => {
    render(
      <RareMapEntryButton
        maps={maps}
        clockOffsetMs={null}
        mode="list"
        onEnter={vi.fn()}
        open={false}
        onToggle={vi.fn()}
      />,
    );
    expect(screen.getByRole("button", { name: "희귀 탐사 지도 2개" })).toBeDefined();
  });

  it("승리한 지도만 목록에서 제거하고 패배한 지도는 보존한다", () => {
    // Break caught: a failed expedition disappears from quick entry, or a cleared one remains usable.
    expect(
      heldRareMapsAfterExpedition(maps, "rm-first", true).map((map) => map.iid),
    ).toEqual(["rm-later", "rm-location"]);
    expect(heldRareMapsAfterExpedition(maps, "rm-first", false)).toEqual(maps);
  });
});
