// @vitest-environment jsdom

import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ActivePresetStatus } from "@/adventure/data/v2/activePreset";
import {
  ACTIVE_PRESET_URL,
  notifyLoadoutChanged,
  useActivePresetRefresh,
} from "./useActivePresetRefresh";

// 공급자처럼 마지막으로 받은 값을 들고 있는다.
function useActivePresetStatus(pathname: string, debounceMs: number) {
  const [status, setStatus] = useState<ActivePresetStatus | null>(null);
  useActivePresetRefresh(pathname, setStatus, debounceMs);
  return status;
}

const reply = (name: string | null, hasPresets = true) =>
  new Response(JSON.stringify({ ok: true, activePreset: { name, hasPresets } }), {
    status: 200,
    headers: { "content-type": "application/json" },
  });

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

// 건의 #984: 상단 바의 프리셋 이름은 세팅을 바꾼 직후와 화면을 옮길 때 다시 맞춘다.
describe("상단 바 프리셋 상태 갱신", () => {
  it("처음 열 때 지금 프리셋을 불러온다", async () => {
    const fetchMock = vi.fn(async (_url: string) => reply("독왕 양면"));
    vi.stubGlobal("fetch", fetchMock);
    const { result } = renderHook(() => useActivePresetStatus("/", 10));
    await waitFor(() => expect(result.current).toEqual({ name: "독왕 양면", hasPresets: true }));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[0]).toBe(ACTIVE_PRESET_URL);
  });

  it("세팅을 바꿨다는 신호가 몰려 오면 한 번만 다시 불러온다", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(reply("독왕 양면"))
      .mockResolvedValueOnce(reply("토벌전"));
    vi.stubGlobal("fetch", fetchMock);
    const { result } = renderHook(() => useActivePresetStatus("/", 10));
    await waitFor(() => expect(result.current?.name).toBe("독왕 양면"));
    act(() => {
      notifyLoadoutChanged();
      notifyLoadoutChanged();
    });
    await waitFor(() => expect(result.current?.name).toBe("토벌전"));
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("화면을 옮기면 다시 불러온다", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(reply("독왕 양면"))
      .mockResolvedValueOnce(reply(null));
    vi.stubGlobal("fetch", fetchMock);
    const { result, rerender } = renderHook(({ path }) => useActivePresetStatus(path, 10), {
      initialProps: { path: "/character/presets" },
    });
    await waitFor(() => expect(result.current?.name).toBe("독왕 양면"));
    rerender({ path: "/battle/sanctuary" });
    await waitFor(() => expect(result.current).toEqual({ name: null, hasPresets: true }));
  });

  it("먼저 보낸 조회가 늦게 도착하면 버린다", async () => {
    let resolveFirst: (response: Response) => void = () => {};
    const fetchMock = vi.fn()
      .mockImplementationOnce(() => new Promise<Response>((resolve) => { resolveFirst = resolve; }))
      .mockResolvedValueOnce(reply("토벌전"));
    vi.stubGlobal("fetch", fetchMock);
    const { result, rerender } = renderHook(({ path }) => useActivePresetStatus(path, 10), {
      initialProps: { path: "/" },
    });
    rerender({ path: "/battle/sanctuary" });
    await waitFor(() => expect(result.current?.name).toBe("토벌전"));
    await act(async () => {
      resolveFirst(reply("독왕 양면"));
    });
    expect(result.current?.name).toBe("토벌전");
  });

  it("조회에 실패하면 마지막으로 알던 값을 그대로 둔다", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(reply("독왕 양면"))
      .mockResolvedValueOnce(new Response("{}", { status: 500 }));
    vi.stubGlobal("fetch", fetchMock);
    const { result } = renderHook(() => useActivePresetStatus("/", 10));
    await waitFor(() => expect(result.current?.name).toBe("독왕 양면"));
    act(() => notifyLoadoutChanged());
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(result.current).toEqual({ name: "독왕 양면", hasPresets: true });
  });
});
