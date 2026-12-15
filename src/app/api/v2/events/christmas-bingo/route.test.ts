import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  userId: "u-bingo" as string | null,
  readChristmasBingo: vi.fn(),
  claimChristmasBingoLines: vi.fn(),
  claimChristmasBingoBoard: vi.fn(),
  claimChristmasBingoMilestone: vi.fn(),
  buyChristmasBingoItem: vi.fn(),
}));

vi.mock("@/lib/server/ensureUser", () => ({
  ensureUser: vi.fn(async () => mocks.userId),
}));
vi.mock("@/lib/server/userRateLimit", () => ({
  enforceUserAndIpRateLimit: vi.fn(() => null),
}));
vi.mock("@/lib/server/christmasBingo", () => ({
  readChristmasBingo: mocks.readChristmasBingo,
  claimChristmasBingoLines: mocks.claimChristmasBingoLines,
  claimChristmasBingoBoard: mocks.claimChristmasBingoBoard,
  claimChristmasBingoMilestone: mocks.claimChristmasBingoMilestone,
  buyChristmasBingoItem: mocks.buyChristmasBingoItem,
}));

import { GET, POST } from "./route";

function post(body: unknown) {
  return POST(
    new Request("http://test.local/api/v2/events/christmas-bingo", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );
}

afterEach(() => {
  mocks.userId = "u-bingo";
  vi.clearAllMocks();
});

describe("크리스마스 빙고 API", () => {
  it("로그인하지 않으면 401이다", async () => {
    mocks.userId = null;
    expect((await GET()).status).toBe(401);
    expect((await post({ action: "claim_lines", board: "christmas" })).status).toBe(401);
  });

  it("조회 결과와 실패 상태를 그대로 전달한다", async () => {
    mocks.readChristmasBingo.mockResolvedValueOnce({ ok: true, coins: 50 });
    const okResponse = await GET();
    expect(okResponse.status).toBe(200);
    expect(await okResponse.json()).toEqual({ ok: true, coins: 50 });

    mocks.readChristmasBingo.mockResolvedValueOnce({ ok: false, error: "event_ended", status: 410 });
    const ended = await GET();
    expect(ended.status).toBe(410);
    expect(await ended.json()).toEqual({ ok: false, error: "event_ended" });
  });

  it("행동마다 맞는 서비스를 부른다", async () => {
    const done = { ok: true };
    mocks.claimChristmasBingoLines.mockResolvedValue(done);
    mocks.claimChristmasBingoBoard.mockResolvedValue(done);
    mocks.claimChristmasBingoMilestone.mockResolvedValue(done);
    mocks.buyChristmasBingoItem.mockResolvedValue(done);

    expect((await post({ action: "claim_lines", board: "christmas" })).status).toBe(200);
    expect(mocks.claimChristmasBingoLines).toHaveBeenCalledWith("u-bingo", "christmas", expect.any(Date));
    expect((await post({ action: "claim_board", board: "newyear" })).status).toBe(200);
    expect(mocks.claimChristmasBingoBoard).toHaveBeenCalledWith("u-bingo", "newyear", expect.any(Date));
    expect((await post({ action: "claim_milestone", lines: 6 })).status).toBe(200);
    expect(mocks.claimChristmasBingoMilestone).toHaveBeenCalledWith("u-bingo", 6, expect.any(Date));
    expect((await post({ action: "buy", itemId: "emblem_box" })).status).toBe(200);
    expect(mocks.buyChristmasBingoItem).toHaveBeenCalledWith("u-bingo", "emblem_box", expect.any(Date), 1);
    expect((await post({ action: "buy", itemId: "emblem_box", quantity: 7 })).status).toBe(200);
    expect(mocks.buyChristmasBingoItem).toHaveBeenLastCalledWith("u-bingo", "emblem_box", expect.any(Date), 7);
  });

  it("모양이 틀린 요청은 400이다", async () => {
    expect((await post("{")).status).toBe(400);
    expect((await post([])).status).toBe(400);
    expect((await post({ action: "claim_lines" })).status).toBe(400);
    expect((await post({ action: "claim_board", board: 3 })).status).toBe(400);
    expect((await post({ action: "claim_milestone", lines: "6" })).status).toBe(400);
    expect((await post({ action: "claim_milestone", lines: 1.5 })).status).toBe(400);
    expect((await post({ action: "buy", itemId: "" })).status).toBe(400);
    for (const quantity of [0, -1, 1.5, "3", null, 1_000]) {
      expect((await post({ action: "buy", itemId: "emblem_box", quantity })).status).toBe(400);
    }
    expect(mocks.buyChristmasBingoItem).not.toHaveBeenCalled();
    expect((await post({ action: "dance" })).status).toBe(400);
    expect(mocks.claimChristmasBingoLines).not.toHaveBeenCalled();
  });

  it("서비스가 던지면 500이다", async () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => undefined);
    mocks.readChristmasBingo.mockRejectedValueOnce(new Error("db"));
    expect((await GET()).status).toBe(500);
    mocks.buyChristmasBingoItem.mockRejectedValueOnce(new Error("db"));
    expect((await post({ action: "buy", itemId: "emblem_box" })).status).toBe(500);
    quiet.mockRestore();
  });
});
