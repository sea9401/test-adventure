import { beforeEach, describe, expect, it, vi } from "vitest";
import { FISHING_TRAP_KEY } from "@/adventure/v2/fishingTrap";

// 통발이 놓여 있는 동안에는 위험 해역의 새 시작(출항, 낚시 시작, 거대어 시도)을 막는다.
// 이미 시작한 조우를 마치는 요청과 귀환, 보상 수령은 막지 않는다.

const service = vi.hoisted(() => ({
  startVoyageInTx: vi.fn(async () => ({ ok: true as const, status: 200 })),
  returnVoyageInTx: vi.fn(async () => ({ ok: true as const, status: 200 })),
  startEncounterInTx: vi.fn(async () => ({ ok: true as const, status: 200 })),
  actOnEncounterInTx: vi.fn(async () => ({ ok: true as const, status: 200 })),
  startRealtimeEncounterInTx: vi.fn(async () => ({ ok: true as const, status: 200 })),
  checkpointRealtimeEncounterInTx: vi.fn(async () => ({ ok: true as const, status: 200 })),
  finishRealtimeEncounterInTx: vi.fn(async () => ({ ok: true as const, status: 200 })),
  startBossAttemptInTx: vi.fn(async () => ({ ok: true as const })),
  startRealtimeBossAttemptInTx: vi.fn(async () => ({ ok: true as const })),
  finishRealtimeBossAttemptInTx: vi.fn(async () => ({ ok: true as const })),
  claimBossRewardInTx: vi.fn(async () => ({ ok: true as const })),
}));

vi.mock("@/db", () => ({
  db: {
    transaction: vi.fn(async (callback: (tx: object) => unknown) => callback({})),
  },
}));
vi.mock("@/lib/server/ensureUser", () => ({
  ensureUser: vi.fn(async () => "angler-1"),
}));
vi.mock("@/lib/server/userRateLimit", () => ({
  enforceUserAndIpRateLimit: vi.fn(() => null),
}));
vi.mock("@/lib/server/savesKv", () => ({
  readSave: vi.fn(),
}));
vi.mock("@/lib/server/activityGuardServer", () => ({
  activityVerificationGateResponse: vi.fn(() => null),
}));
vi.mock("@/lib/server/dangerousFishingService", () => ({
  startVoyageInTx: service.startVoyageInTx,
  returnVoyageInTx: service.returnVoyageInTx,
  startEncounterInTx: service.startEncounterInTx,
  actOnEncounterInTx: service.actOnEncounterInTx,
  withDangerousFishingTransaction: vi.fn(async (run: (tx: object) => unknown) => run({})),
}));
vi.mock("@/lib/server/dangerousFishingRealtimeService", () => ({
  startRealtimeEncounterInTx: service.startRealtimeEncounterInTx,
  checkpointRealtimeEncounterInTx: service.checkpointRealtimeEncounterInTx,
  finishRealtimeEncounterInTx: service.finishRealtimeEncounterInTx,
}));
vi.mock("@/lib/server/dangerousFishingBoss", () => ({
  applyBossActionInTx: vi.fn(),
  claimBossRewardInTx: service.claimBossRewardInTx,
  drizzleDangerousFishingBossStore: vi.fn(() => ({})),
  readDangerousFishingBossView: vi.fn(),
  startBossAttemptInTx: service.startBossAttemptInTx,
}));
vi.mock("@/lib/server/dangerousFishingRealtimeBoss", () => ({
  checkpointRealtimeBossAttemptInTx: vi.fn(),
  finishRealtimeBossAttemptInTx: service.finishRealtimeBossAttemptInTx,
  startRealtimeBossAttemptInTx: service.startRealtimeBossAttemptInTx,
}));

import { readSave } from "@/lib/server/savesKv";
import { POST as bossPost } from "./boss/route";
import { POST as encounterPost } from "./encounter/route";
import { POST as voyagePost } from "./voyage/route";

const saves = new Map<string, unknown>();

function request(path: string, body: unknown) {
  return new Request(`http://localhost/api/v2/dangerous-fishing/${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

function placeTrap() {
  saves.set(FISHING_TRAP_KEY, { trap: { spotId: "mist_lake", placedAt: 1 } });
}

beforeEach(() => {
  vi.clearAllMocks();
  saves.clear();
  vi.mocked(readSave).mockImplementation(
    async (_tx: unknown, _userId: string, key: string, fallback: unknown) =>
      (saves.get(key) ?? fallback) as never,
  );
});

describe("통발이 놓여 있는 동안의 위험 해역", () => {
  it("출항을 거절하고, 이미 나간 항해의 귀환은 받는다", async () => {
    // Break caught: 통발을 놓아 둔 채 위험 해역까지 돌려 전보다 많이 얻는다.
    placeTrap();
    const start = await voyagePost(
      request("voyage", { action: "start", zoneId: "shattered_reef", depthId: "surface" }),
    );
    expect(start.status).toBe(409);
    expect(await start.json()).toEqual({ ok: false, error: "trap_active" });
    expect(service.startVoyageInTx).not.toHaveBeenCalled();

    const back = await voyagePost(request("voyage", { action: "return" }));
    expect(back.status).toBe(200);
    expect(service.returnVoyageInTx).toHaveBeenCalledTimes(1);
  });

  it("낚시 시작을 거절하고, 이미 시작한 조우를 마치는 요청은 받는다", async () => {
    placeTrap();
    for (const action of ["start", "start_realtime"]) {
      const response = await encounterPost(
        request("encounter", { action, baitId: "basic_bait" }),
      );
      expect(response.status).toBe(409);
      expect(await response.json()).toEqual({ ok: false, error: "trap_active" });
    }
    expect(service.startEncounterInTx).not.toHaveBeenCalled();
    expect(service.startRealtimeEncounterInTx).not.toHaveBeenCalled();

    const finish = await encounterPost(
      request("encounter", { action: "finish", encounterId: "e1", revision: 1 }),
    );
    expect(finish.status).toBe(200);
    expect(service.finishRealtimeEncounterInTx).toHaveBeenCalledTimes(1);
  });

  it("거대어 개인 시도를 거절하고, 시도 마무리와 보상 수령은 받는다", async () => {
    placeTrap();
    for (const action of ["start", "start_realtime"]) {
      const response = await bossPost(
        request("boss", { action, eventId: "event-1", baitId: "basic_bait" }),
      );
      expect(response.status).toBe(409);
      expect(await response.json()).toEqual({ ok: false, error: "trap_active" });
    }
    expect(service.startBossAttemptInTx).not.toHaveBeenCalled();
    expect(service.startRealtimeBossAttemptInTx).not.toHaveBeenCalled();

    const finish = await bossPost(
      request("boss", { action: "finish", eventId: "event-1", encounterId: "e1", revision: 1 }),
    );
    expect(finish.status).toBe(200);
    const claim = await bossPost(request("boss", { action: "claim", eventId: "event-1" }));
    expect(claim.status).toBe(200);
    expect(service.claimBossRewardInTx).toHaveBeenCalledTimes(1);
  });

  it("통발이 없으면 출항, 낚시 시작, 거대어 시도를 그대로 받는다", async () => {
    expect(
      (await voyagePost(
        request("voyage", { action: "start", zoneId: "shattered_reef", depthId: "surface" }),
      )).status,
    ).toBe(200);
    expect(
      (await encounterPost(request("encounter", { action: "start_realtime", baitId: "basic_bait" })))
        .status,
    ).toBe(200);
    expect(
      (await bossPost(
        request("boss", { action: "start_realtime", eventId: "event-1", baitId: "basic_bait" }),
      )).status,
    ).toBe(200);
    expect(service.startVoyageInTx).toHaveBeenCalledTimes(1);
    expect(service.startRealtimeEncounterInTx).toHaveBeenCalledTimes(1);
    expect(service.startRealtimeBossAttemptInTx).toHaveBeenCalledTimes(1);
  });
});
