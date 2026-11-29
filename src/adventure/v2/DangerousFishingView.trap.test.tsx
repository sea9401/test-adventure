// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DANGEROUS_BAITS,
  DANGEROUS_DEPTHS,
  DANGEROUS_FISH,
  DANGEROUS_LINES,
  DANGEROUS_REELS,
  DANGEROUS_RODS,
  DANGEROUS_ZONES,
} from "@/adventure/data/v2/dangerousFishing";
import { emptyDangerousFishingState } from "./dangerousFishingState";
import {
  DangerousFishingView,
  dangerousFishingErrorMessage,
} from "./DangerousFishingView";
import type { DangerousFishingBossViewModel } from "./DangerousFishingBossPanel";
import type { DangerousFishingViewModel } from "./useDangerousFishing";

// 통발이 놓여 있는 동안의 위험 해역 화면: 새로 시작하는 버튼은 꺼지고, 왜 꺼졌는지와 어디서 푸는지를 알린다.

const NOW = 1_800_000_000_000;

function model(overrides: Partial<DangerousFishingViewModel> = {}): DangerousFishingViewModel {
  return {
    ok: true,
    now: NOW,
    state: { ...emptyDangerousFishingState(), voyage: null, bossAttempt: null },
    heritage: {
      unlocked: true,
      fishingLevel: 15,
      levelAssistPct: 0,
      highestFishingJobId: "fisher",
      lineage: {
        telegraphSteps: 1,
        targetReadingPct: 0,
        staminaBonusPct: 0,
        cargoProtectionPct: 0,
        deepTraceBonusPct: 0,
      },
      passives: {
        traceBonusPct: 0,
        targetReadingPct: 0,
        staminaBonusPct: 0,
        cargoProtectionPct: 0,
        sizeBonusPct: 0,
        deepTraceBonusPct: 0,
      },
    },
    fishingCoins: 1_000,
    activeAutoActivity: null,
    trapPlaced: true,
    catalogs: {
      zones: DANGEROUS_ZONES,
      depths: DANGEROUS_DEPTHS,
      fish: DANGEROUS_FISH,
      rods: DANGEROUS_RODS,
      reels: DANGEROUS_REELS,
      lines: DANGEROUS_LINES,
      baits: DANGEROUS_BAITS,
    },
    riskPreview: { risk: 0, accidentChance: 0, maxLossFraction: 0 },
    ...overrides,
  };
}

function voyageModel(): DangerousFishingViewModel {
  return model({
    state: {
      ...emptyDangerousFishingState(),
      bossAttempt: null,
      voyage: {
        id: "voyage-1",
        zoneId: "shattered_reef",
        depthId: "surface",
        risk: 1,
        startedAt: NOW - 60_000,
        encounter: null,
        cargo: [],
      },
    },
  });
}

function bossModel(): DangerousFishingBossViewModel {
  return {
    ok: true,
    now: NOW,
    event: {
      id: "event-1",
      bossId: "tidal_colossus",
      name: "해일의 거신",
      stamina: 18_000,
      maxStamina: 18_000,
      status: "active",
      spawnedAt: NOW - 60_000,
      expiresAt: NOW + 3_600_000,
      defeatedAt: null,
      isDiscoverer: false,
      isLastHaul: false,
    },
    contribution: null,
    attempt: null,
    realtimeAttempt: null,
    eligible: false,
    claimed: false,
    rewardPreview: null,
    pendingReward: null,
  };
}

function view(
  props: Partial<Parameters<typeof DangerousFishingView>[0]> = {},
) {
  const handlers = {
    onOpenFishing: vi.fn(),
    onStartVoyage: vi.fn(async () => true),
    onReturnVoyage: vi.fn(async () => true),
    onStartEncounter: vi.fn(async () => true),
    onAction: vi.fn(async () => true),
    onStartBossAttempt: vi.fn(async () => true),
    onBossAction: vi.fn(async () => true),
    onClaimBossReward: vi.fn(async () => true),
    readJson: (response: Response) => response.json(),
    onRealtimeFinish: vi.fn(),
  };
  render(
    <DangerousFishingView
      model={model()}
      boss={null}
      loading={false}
      busy={null}
      error={null}
      {...handlers}
      {...props}
    />,
  );
  return handlers;
}

afterEach(() => {
  cleanup();
});

describe("통발이 놓여 있는 동안의 위험 해역 화면", () => {
  it("출항 버튼을 끄고 이유를 알리며 낚시터로 가는 길을 준다", () => {
    // Break caught: 통발을 놓아 둔 채 출항해 두 가지를 같이 돌린다. 또는 버튼이 왜 꺼졌는지 알 수 없다.
    const handlers = view();

    const notice = screen.getByRole("status");
    expect(notice.textContent).toContain(
      "통발이 놓여 있는 동안에는 위험 해역 낚시를 할 수 없습니다",
    );
    // 나간 항해가 없으면 귀환 이야기는 하지 않는다.
    expect(notice.textContent).not.toContain("귀환");
    const start = screen.getByRole("button", { name: "통발을 걷으면 출항할 수 있습니다" });
    expect((start as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryByRole("button", { name: "출항하기" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "낚시터에서 통발 걷기" }));
    expect(handlers.onOpenFishing).toHaveBeenCalledTimes(1);
    expect(handlers.onStartVoyage).not.toHaveBeenCalled();
  });

  it("이미 나간 항해에서는 다음 낚시 준비만 끄고 귀환은 그대로 둔다", () => {
    // Break caught: 항해 중에 통발을 놓은 모험가가 화물을 들고 돌아오지 못한다.
    view({ model: voyageModel() });

    expect(screen.getByRole("status").textContent).toContain(
      "귀환과 화물 확정은 할 수 있습니다",
    );
    expect(
      (screen.getByRole("button", { name: "낚시 준비" }) as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(
      (screen.getByRole("button", { name: "안전 귀환" }) as HTMLButtonElement).disabled,
    ).toBe(false);
  });

  it("거대어 개인 시도 준비를 끄고 통발을 걷으라고 알린다", () => {
    view({ boss: bossModel() });
    fireEvent.click(screen.getByRole("button", { name: /^거대어(,|$)/ }));

    expect(
      (screen.getByRole("button", { name: "개인 시도 준비" }) as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(screen.getByText("통발을 걷은 뒤 개인 시도를 시작할 수 있습니다.")).toBeDefined();
  });

  it("통발이 없으면 안내 없이 출항할 수 있다", () => {
    view({ model: model({ trapPlaced: false }) });

    expect(screen.queryByRole("status")).toBeNull();
    expect(
      (screen.getByRole("button", { name: "출항하기" }) as HTMLButtonElement).disabled,
    ).toBe(false);
  });

  it("서버가 통발 때문에 거절하면 통발을 걷으라는 문장으로 알린다", () => {
    // Break caught: 다른 탭에서 통발을 놓은 뒤 출항을 누르면 "요청을 처리하지 못했습니다"만 뜬다.
    expect(dangerousFishingErrorMessage("trap_active")).toBe(
      "통발이 놓여 있는 동안에는 위험 해역 낚시를 할 수 없습니다. 낚시터에서 통발을 걷은 뒤 다시 시도해 주세요.",
    );
  });
});
