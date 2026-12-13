import { afterEach, describe, expect, it, vi } from "vitest";
import { loadHomeQuestSnapshot } from "./homeQuestSnapshot";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("홈 퀘스트 조회", () => {
  it("같은 때 들어온 요청은 한 번만 보내고, 끝난 뒤에는 새로 보낸다", async () => {
    const fetchMock = vi.fn(async () => ({ json: async () => ({ ok: true, quests: [] }) }));
    vi.stubGlobal("fetch", fetchMock);

    const [first, second] = await Promise.all([
      loadHomeQuestSnapshot(),
      loadHomeQuestSnapshot(),
    ]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith("/api/v2/me/quests");
    expect(first).toBe(second);

    await loadHomeQuestSnapshot();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("실패하거나 거절된 응답은 null로 돌려주고 다음 요청을 막지 않는다", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("offline"); }));
    expect(await loadHomeQuestSnapshot()).toBeNull();

    vi.stubGlobal("fetch", vi.fn(async () => ({ json: async () => ({ ok: false }) })));
    expect(await loadHomeQuestSnapshot()).toBeNull();

    vi.stubGlobal("fetch", vi.fn(async () => ({ json: async () => ({ ok: true }) })));
    expect(await loadHomeQuestSnapshot()).toEqual({ ok: true });
  });
});
