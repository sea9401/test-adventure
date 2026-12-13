import { beforeEach, describe, expect, it, vi } from "vitest";
import { startSeasonPass } from "@/adventure/data/v2/seasonPass";

const mocks = vi.hoisted(() => ({
  sync: vi.fn(),
  claim: vi.fn(),
  balance: vi.fn(),
  economy: vi.fn(),
}));

vi.mock("@/db", () => ({ db: {} }));
vi.mock("@/lib/server/ensureUser", () => ({
  ensureUser: vi.fn(async () => "u1"),
}));
vi.mock("@/lib/server/userRateLimit", () => ({
  enforceUserAndIpRateLimit: vi.fn(() => null),
}));
vi.mock("@/lib/server/adventureCoinAccount", () => ({
  getAdventureCoinBalance: mocks.balance,
}));
vi.mock("@/lib/server/seasonPass", () => ({
  syncSeasonPass: mocks.sync,
  claimSeasonPassRewards: mocks.claim,
}));
vi.mock("@/lib/server/economyLog", () => ({
  recordEconomyEventSoon: mocks.economy,
}));

import { ensureUser } from "@/lib/server/ensureUser";
import { POST } from "./claim/route";
import { GET } from "./route";

const NOW = Date.parse("2027-01-05T12:00:00+09:00");
const post = () =>
  POST(new Request("http://localhost/api/v2/season-pass/claim", { method: "POST" }));

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  vi.clearAllMocks();
  vi.mocked(ensureUser).mockResolvedValue("u1");
  mocks.balance.mockResolvedValue(700);
});

describe("시즌 패스 조회", () => {
  it("로그인하지 않으면 401", async () => {
    vi.mocked(ensureUser).mockResolvedValue(null);
    expect((await GET()).status).toBe(401);
    expect((await post()).status).toBe(401);
  });

  it("맞춘 저장으로 단계와 받을 수 있는 수, 보유 주화를 돌려준다", async () => {
    const started = startSeasonPass({ seasons: [] }, NOW, true);
    mocks.sync.mockResolvedValue({
      seasons: [{ ...started.seasons[0], xp: 340 }],
    });

    const body = await (await GET()).json();

    expect(mocks.sync).toHaveBeenCalledWith("u1", NOW);
    expect(body).toMatchObject({
      ok: true,
      coins: 700,
      season: { id: "s1", number: 1 },
      current: { level: 3, xpIntoLevel: 40, newbie: true, claimable: 6 },
    });
  });

  it("첫 시즌 전에는 시작 시각만 돌려준다", async () => {
    vi.setSystemTime(Date.parse("2026-12-13T12:00:00+09:00"));
    mocks.sync.mockResolvedValue({ seasons: [] });

    const body = await (await GET()).json();

    expect(body).toMatchObject({ ok: true, season: null, current: null });
    expect(body.nextStartsAt).toBe(Date.parse("2026-12-14T00:00:00+09:00"));
  });
});

describe("시즌 패스 보상 받기", () => {
  const view = { season: null, nextStartsAt: null, current: null, past: [] };

  it("받은 주화와 아이템, 남은 주화를 돌려주고 기록을 남긴다", async () => {
    const granted = {
      coins: 250,
      items: [{ kind: "bound_stamina_potion", count: 3 }],
    };
    mocks.claim.mockResolvedValue({ ok: true, coins: 950, granted, view });

    const res = await post();

    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, coins: 950, granted, past: [] });
    expect(mocks.claim).toHaveBeenCalledWith("u1", NOW);
    expect(mocks.economy).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: "u1",
        eventType: "reward.season_pass",
        quantity: 250,
      }),
    );
  });

  it("받을 것이 없으면 400", async () => {
    mocks.claim.mockResolvedValue({ ok: false, error: "nothing_to_claim", view });

    const res = await post();

    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ ok: false, error: "nothing_to_claim" });
    expect(mocks.economy).not.toHaveBeenCalled();
  });
});
