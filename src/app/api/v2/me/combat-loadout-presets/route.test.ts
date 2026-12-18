import { beforeEach, describe, expect, it, vi } from "vitest";

type StoreTx = { saves: Map<string, unknown> };

const mocks = vi.hoisted(() => ({
  saves: new Map<string, unknown>(),
  userId: "combat-preset-user" as string | null,
  lockOrder: [] as string[],
  failOnWriteKey: null as string | null,
  jobContext: {} as Record<string, unknown>,
}));

vi.mock("@/adventure/data/v2/coreLoopConfig", async (importActual) => {
  const actual =
    await importActual<typeof import("@/adventure/data/v2/coreLoopConfig")>();
  return { ...actual, V2_CORE_LOOP_V2: true };
});

vi.mock("@/db", () => ({
  db: {
    transaction: vi.fn(async (callback: (tx: StoreTx) => unknown) => {
      const tx = { saves: new Map(mocks.saves) };
      const result = await callback(tx);
      mocks.saves.clear();
      for (const [key, value] of tx.saves) mocks.saves.set(key, value);
      return result;
    }),
  },
}));

vi.mock("@/lib/server/ensureUser", () => ({
  ensureUser: vi.fn(async () => mocks.userId),
}));

vi.mock("@/lib/server/savesKv", () => ({
  lockSaveForUpdate: vi.fn(
    async (tx: StoreTx, _userId: string, key: string, fallback: unknown) => {
      mocks.lockOrder.push(key);
      return tx.saves.has(key) ? tx.saves.get(key) : fallback;
    },
  ),
  readSave: vi.fn(
    async (executor: StoreTx | object, _userId: string, key: string, fallback: unknown) => {
      const saves = "saves" in executor ? executor.saves : mocks.saves;
      return saves.has(key) ? saves.get(key) : fallback;
    },
  ),
  upsertSave: vi.fn(
    async (tx: StoreTx, _userId: string, key: string, value: unknown) => {
      tx.saves.set(key, value);
      if (mocks.failOnWriteKey === key) throw new Error("forced write failure");
    },
  ),
}));

vi.mock("@/lib/server/codexSpBonus", () => ({
  readCodexSpBonus: vi.fn(async () => ({ total: 0 })),
}));

vi.mock("@/lib/server/jobUnlockContext", () => ({
  readJobUnlockContext: vi.fn(async () => mocks.jobContext),
}));

import {
  COMBAT_LOADOUT_PRESETS_KEY,
  GET,
  POST,
} from "./route";
import { POST as saveSkillPresets } from "../loadout-presets/route";
import {
  V2_JOB_LIST,
  jobUnlockSpBonus,
} from "@/adventure/data/v2/v2JobCatalog";
import {
  emptyProficiency,
  parseProficiencyForChar,
} from "@/adventure/data/v2/proficiency";
import { calcSpBudget } from "@/adventure/data/v2/coreLoopConfig";
import { V2_SKILLS, spCostOf } from "@/adventure/data/v2/v2Skills";

const STRIKE = "v2c_warrior_strike";
const MIGHT = "v2c_warrior_might";
const weapon = { iid: "weapon-1", id: "v2_iron_sword" } as const;
const REBALANCE_LOADOUT = [
  "v2c_warrior_strike",
  "v2c_warrior_flurry",
  "v2c_warrior_sunder",
  "v2c_warrior_warcry",
  "v2c_martial_combo",
  "v2c_martial_chi",
  "v2c_mage_fireball",
  "v2c_mage_barrage",
  "v2c_mage_shield",
  "v2c_mage_meditate",
  "v2c_rogue_poison",
  "v2c_martial_steelguard",
  "v2c_mage_boltcast",
  "v2c_warrior_might",
  "v2c_martial_fortitude",
  "v2c_mage_acumen",
  "v2c_rogue_finesse",
  "v2c_survivor_firstaid",
  "v2c_survivor_knowledge",
  "v2c_none_toughness",
  "v2c_none_diligence",
  "v2c_shieldman_bash",
  "v2c_squire_cleave",
  "v2c_boxer_combo",
  "v2c_monk_palm",
  "v2c_caster_bolt",
  "v2c_acolyte_smite",
  "v2c_warder_barrier",
  "v2c_assassin_ambush",
  "v2c_archer_volley",
  "v2c_venomist_toxiccloud",
  "v2c_camper_camp",
  "v2c_ironman_brace",
  "v2c_shieldman_vitality",
  "v2c_squire_might",
  "v2c_boxer_fortitude",
  // 골렘 2~6차 추가로 전체 해금 SP가 +3 늘어난 만큼 3 SP를 채워 마지막 스킬 하나만 넘치게 한다.
  "v2c_rockbrawler_unburden",
  // 건의 #928로 마력탄이 4 → 1 SP가 된 만큼 3 SP를 다시 채운다.
  "v2c_ranger_finesse3",
  // 변이자 세 갈래 추가로 전체 해금 SP가 +9 늘어난 만큼 9 SP를 채운다.
  "v2c_twinborn_twinclaw",
  "v2c_twinborn_sharedpulse",
  "v2c_monk_spirit",
] as const;
const REBALANCED_EQUIPPED = [
  ...REBALANCE_LOADOUT.slice(0, 40),
] as const;
const REBALANCED_REMOVED = [
  "v2c_monk_spirit",
] as const;

function request(body: unknown): Request {
  return new Request("http://localhost/api/v2/me/combat-loadout-presets", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

function seedCurrent() {
  mocks.saves.set("character.v2", {
    class: "warrior",
    level: 100,
    spFruitUsed: 0,
  });
  mocks.saves.set("proficiency.v2", {
    current: { group: "warrior" },
    groups: { warrior: { tier: 1, cumLevel: 100 } },
  });
  mocks.saves.set("skills.v2", {
    learned: [STRIKE],
    equipped: [STRIKE],
    pattern: {
      blocks: [
        {
          condition: { kind: "always" },
          action: { kind: "skill", skillId: STRIKE },
        },
      ],
    },
    loadoutPresets: [{ name: "기존 스킬", skills: [STRIKE] }],
    presets: [{ name: "기존 패턴", pattern: { blocks: [] } }],
  });
  mocks.saves.set("equipment.v2", {
    owned: [weapon],
    equipped: { weapon: weapon.iid },
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.saves.clear();
  mocks.userId = "combat-preset-user";
  mocks.lockOrder.length = 0;
  mocks.failOnWriteKey = null;
  mocks.jobContext = {};
  seedCurrent();
});

describe("통합 전투 프리셋 API", () => {
  it("인증되지 않은 조회와 변경을 거부한다", async () => {
    mocks.userId = null;

    expect((await GET()).status).toBe(401);
    expect((await POST(request({ action: "save", slot: 0 }))).status).toBe(401);
    expect(mocks.saves.has(COMBAT_LOADOUT_PRESETS_KEY)).toBe(false);
  });

  it("잘못된 슬롯과 빈 슬롯 적용을 거부한다", async () => {
    expect((await POST(request({ action: "save", slot: 20 }))).status).toBe(400);
    expect((await POST(request({ action: "save", slot: -1 }))).status).toBe(400);
    expect((await POST(request({ action: "save", slot: 9 }))).status).toBe(200);

    const empty = await POST(request({ action: "apply", slot: 0 }));
    expect(empty.status).toBe(404);
    expect(await empty.json()).toMatchObject({
      ok: false,
      error: "empty_slot",
    });
  });

  describe("지원권 추가 칸", () => {
    const DAY_MS = 24 * 60 * 60 * 1_000;
    const extraPreset = {
      name: "추가 칸",
      savedAt: "2026-11-30T00:00:00.000Z",
      skills: [STRIKE],
      pattern: null,
      equipment: { weapon: weapon.iid },
    };

    function setSupport(state: Record<string, number> | null) {
      const character = mocks.saves.get("character.v2") as Record<string, unknown>;
      mocks.saves.set("character.v2", {
        ...character,
        ...(state ? { adventureSupport: state } : {}),
      });
    }
    function seedExtraPreset() {
      const slots: unknown[] = Array.from({ length: 20 }, () => null);
      // 기본 칸은 현재 구성과 다르게 둬서, 적용 중 표시가 추가 칸을 가리키는지 볼 수 있게 한다.
      slots[0] = { ...extraPreset, name: "기본 칸", equipment: {} };
      slots[14] = extraPreset;
      mocks.saves.set(COMBAT_LOADOUT_PRESETS_KEY, slots);
    }

    it("지원권이 없으면 열 칸, 일반·프리미엄 이용 중에는 스무 칸을 알려 준다", async () => {
      expect(await (await GET()).json()).toMatchObject({
        slotLimit: 10,
        baseSlots: 10,
      });

      setSupport({ activatedAt: 1, activeUntil: Date.now() + DAY_MS });
      expect(await (await GET()).json()).toMatchObject({
        slotLimit: 20,
        baseSlots: 10,
      });

      setSupport({
        activatedAt: 1,
        activeUntil: Date.now() + DAY_MS,
        premiumUntil: Date.now() + DAY_MS,
      });
      expect((await (await GET()).json()).slotLimit).toBe(20);

      setSupport({ activatedAt: 1, activeUntil: Date.now() - 1 });
      expect((await (await GET()).json()).slotLimit).toBe(10);
    });

    it("지원권이 없으면 열한 번째 칸부터 저장을 거부한다", async () => {
      const response = await POST(request({ action: "save", slot: 10 }));

      expect(response.status).toBe(403);
      expect(await response.json()).toEqual({ ok: false, error: "slot_locked" });
      expect(mocks.saves.has(COMBAT_LOADOUT_PRESETS_KEY)).toBe(false);
    });

    it("지원권 이용 중에는 스무 번째 칸까지 저장하고 적용한다", async () => {
      setSupport({ activatedAt: 1, activeUntil: Date.now() + DAY_MS });

      const savedResponse = await POST(
        request({ action: "save", slot: 19, name: "스무 번째" }),
      );
      const savedJson = await savedResponse.json();
      expect(savedResponse.status).toBe(200);
      expect(savedJson.presets).toHaveLength(20);
      expect(savedJson.presets[19]).toMatchObject({ name: "스무 번째" });
      expect(savedJson.activeSlot).toBe(19);

      const applied = await POST(request({ action: "apply", slot: 19 }));
      expect(applied.status).toBe(200);
    });

    it("지원권이 끝나도 추가 칸의 프리셋은 남고, 기본 칸을 고쳐도 지워지지 않는다", async () => {
      seedExtraPreset();

      const listed = await (await GET()).json();
      expect(listed.slotLimit).toBe(10);
      expect(listed.presets[14]).toEqual(extraPreset);

      const overwritten = await POST(
        request({ action: "save", slot: 0, name: "기본 칸" }),
      );
      expect(overwritten.status).toBe(200);
      const renamed = await POST(
        request({ action: "rename", slot: 0, name: "새 이름" }),
      );
      expect(renamed.status).toBe(200);
      const removed = await POST(request({ action: "delete", slot: 0 }));
      expect(removed.status).toBe(200);

      expect(
        (mocks.saves.get(COMBAT_LOADOUT_PRESETS_KEY) as unknown[])[14],
      ).toEqual(extraPreset);
    });

    it("지원권이 끝난 추가 칸은 적용·덮어쓰기·이름 변경을 거부하고 삭제만 받는다", async () => {
      seedExtraPreset();
      const before = structuredClone(mocks.saves.get("skills.v2"));

      for (const action of ["apply", "save", "rename"] as const) {
        const response = await POST(
          request({ action, slot: 14, name: "바꾼 이름" }),
        );
        expect(response.status).toBe(403);
        expect(await response.json()).toEqual({
          ok: false,
          error: "slot_locked",
        });
      }
      expect(
        (mocks.saves.get(COMBAT_LOADOUT_PRESETS_KEY) as unknown[])[14],
      ).toEqual(extraPreset);
      expect(mocks.saves.get("skills.v2")).toEqual(before);

      const removed = await POST(request({ action: "delete", slot: 14 }));
      expect(removed.status).toBe(200);
      expect(
        (mocks.saves.get(COMBAT_LOADOUT_PRESETS_KEY) as unknown[])[14],
      ).toBeNull();
    });

    it("지원권을 다시 쓰면 잠겼던 추가 칸을 그대로 적용한다", async () => {
      seedExtraPreset();
      setSupport({ activatedAt: 1, activeUntil: Date.now() + DAY_MS });

      const response = await POST(request({ action: "apply", slot: 14 }));

      expect(response.status).toBe(200);
      expect((await response.json()).activeSlot).toBe(14);
    });
  });

  it("현재 스킬·패턴·장비를 지정 슬롯 하나에 함께 저장하고 활성 슬롯을 찾는다", async () => {
    const response = await POST(
      request({ action: "save", slot: 2, name: " 사냥 " }),
    );
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json.presets).toHaveLength(20);
    expect(json.presets[2]).toMatchObject({
      name: "사냥",
      skills: [STRIKE],
      equipment: { weapon: weapon.iid },
    });
    expect(json.activeSlot).toBe(2);
    expect(mocks.lockOrder).toEqual([
      COMBAT_LOADOUT_PRESETS_KEY,
      "equipment.v2",
      "skills.v2",
    ]);

    const loaded = await GET();
    expect(loaded.status).toBe(200);
    expect((await loaded.json()).activeSlot).toBe(2);
  });

  it("최대 SP와 현재·프리셋별 사용 SP를 함께 돌려준다", async () => {
    mocks.saves.set(COMBAT_LOADOUT_PRESETS_KEY, [
      null,
      {
        name: "두 스킬",
        savedAt: "2026-08-12T00:00:00.000Z",
        skills: [STRIKE, MIGHT],
        pattern: null,
        equipment: {},
      },
    ]);
    const proficiency = parseProficiencyForChar(
      mocks.saves.get("proficiency.v2"),
      mocks.saves.get("character.v2") as { class?: unknown; level?: unknown },
    );
    const expectedBudget = calcSpBudget(
      proficiency.groups,
      0,
      0,
      jobUnlockSpBonus(proficiency, {}),
    );

    const json = await (await GET()).json();

    expect(json.sp.budget).toBe(expectedBudget);
    expect(json.sp.budget).toBeGreaterThan(0);
    expect(json.sp.currentUsed).toBe(spCostOf(V2_SKILLS[STRIKE]));
    expect(json.sp.presetUsed).toHaveLength(20);
    expect(json.sp.presetUsed[0]).toBeNull();
    expect(json.sp.presetUsed[1]).toBe(
      spCostOf(V2_SKILLS[STRIKE]) + spCostOf(V2_SKILLS[MIGHT]),
    );

    const saved = await (
      await POST(request({ action: "save", slot: 0, name: "현재" }))
    ).json();
    expect(saved.sp.presetUsed[0]).toBe(spCostOf(V2_SKILLS[STRIKE]));
  });

  it("덮어쓰기와 삭제는 지정 슬롯만 바꾸고 슬롯 위치를 보존한다", async () => {
    await POST(request({ action: "save", slot: 0, name: "첫째" }));
    await POST(request({ action: "save", slot: 2, name: "셋째" }));

    mocks.saves.set("equipment.v2", { owned: [weapon], equipped: {} });
    const overwritten = await POST(
      request({ action: "save", slot: 2, name: "셋째 수정" }),
    );
    expect((await overwritten.json()).presets[2]).toMatchObject({
      name: "셋째 수정",
      equipment: {},
    });

    const deleted = await POST(request({ action: "delete", slot: 2 }));
    const deletedJson = await deleted.json();
    expect(deletedJson.presets).toHaveLength(20);
    expect(deletedJson.presets[0]?.name).toBe("첫째");
    expect(deletedJson.presets[2]).toBeNull();
  });

  it("이름 변경은 저장된 구성과 저장 시각을 그대로 두고 이름만 바꾼다", async () => {
    const preset = {
      name: "옛 이름",
      savedAt: "2026-08-12T00:00:00.000Z",
      skills: [STRIKE, MIGHT],
      pattern: null,
      equipment: { weapon: "old-weapon" },
    };
    mocks.saves.set(COMBAT_LOADOUT_PRESETS_KEY, [null, preset]);

    const response = await POST(
      request({ action: "rename", slot: 1, name: "  보스용  " }),
    );
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json.presets[1]).toEqual({ ...preset, name: "보스용" });
    expect(json.presets[0]).toBeNull();
    expect(mocks.lockOrder).toEqual([COMBAT_LOADOUT_PRESETS_KEY]);
    expect(
      (mocks.saves.get(COMBAT_LOADOUT_PRESETS_KEY) as unknown[])[1],
    ).toEqual({ ...preset, name: "보스용" });
  });

  it("이름 변경은 길이를 자르고 빈 이름과 빈 칸을 거부한다", async () => {
    mocks.saves.set(COMBAT_LOADOUT_PRESETS_KEY, [
      {
        name: "옛 이름",
        savedAt: "2026-08-12T00:00:00.000Z",
        skills: [STRIKE],
        pattern: null,
        equipment: {},
      },
    ]);

    const blank = await POST(request({ action: "rename", slot: 0, name: "   " }));
    expect(blank.status).toBe(400);
    expect(await blank.json()).toMatchObject({ ok: false, error: "bad_name" });

    const empty = await POST(request({ action: "rename", slot: 3, name: "새 이름" }));
    expect(empty.status).toBe(404);
    expect(await empty.json()).toMatchObject({ ok: false, error: "empty_slot" });

    const long = await POST(
      request({ action: "rename", slot: 0, name: "가".repeat(40) }),
    );
    expect((await long.json()).presets[0].name).toBe("가".repeat(24));
  });

  describe("순서 바꾸기와 어긋난 목록", () => {
    const stored = (name: string, savedAt: string) => ({
      name,
      savedAt,
      skills: [STRIKE],
      pattern: null,
      equipment: {},
    });
    const first = stored("첫째", "2026-12-01T00:00:00.000Z");
    const second = stored("둘째", "2026-12-02T00:00:00.000Z");
    const savedNames = () =>
      (mocks.saves.get(COMBAT_LOADOUT_PRESETS_KEY) as ({ name: string } | null)[])
        .map((preset) => preset?.name ?? null)
        .slice(0, 3);

    it("프리셋 키 하나만 잠그고 구성은 그대로 둔 채 순서만 바꾼다", async () => {
      mocks.saves.set(COMBAT_LOADOUT_PRESETS_KEY, [first, null, second]);
      const skillsBefore = structuredClone(mocks.saves.get("skills.v2"));

      const response = await POST(
        request({ action: "move", slot: 2, direction: "up", savedAt: second.savedAt }),
      );
      const json = await response.json();

      expect(response.status).toBe(200);
      expect(json.presets.slice(0, 3)).toEqual([second, first, null]);
      expect(json.presets).toHaveLength(20);
      expect(savedNames()).toEqual(["둘째", "첫째", null]);
      expect(mocks.lockOrder).toEqual([COMBAT_LOADOUT_PRESETS_KEY]);
      expect(mocks.saves.get("skills.v2")).toEqual(skillsBefore);
    });

    it("방향이 없거나 빈 칸·잠긴 칸이면 거부한다", async () => {
      const slots: unknown[] = Array.from({ length: 20 }, () => null);
      slots[0] = first;
      slots[14] = second;
      mocks.saves.set(COMBAT_LOADOUT_PRESETS_KEY, slots);

      const noDirection = await POST(request({ action: "move", slot: 0 }));
      expect(noDirection.status).toBe(400);
      expect(await noDirection.json()).toEqual({ ok: false, error: "bad_direction" });

      const empty = await POST(request({ action: "move", slot: 3, direction: "up" }));
      expect(empty.status).toBe(404);

      const locked = await POST(request({ action: "move", slot: 14, direction: "up" }));
      expect(locked.status).toBe(403);
      expect(mocks.saves.get(COMBAT_LOADOUT_PRESETS_KEY)).toEqual(slots);
    });

    it("방향 값이 섞여 와도 다른 요청은 순서를 바꾸지 않는다", async () => {
      mocks.saves.set(COMBAT_LOADOUT_PRESETS_KEY, [first, second]);

      const response = await POST(
        request({ action: "rename", slot: 0, name: "새 이름", direction: "down" }),
      );

      expect(response.status).toBe(200);
      expect(savedNames()).toEqual(["새 이름", "둘째", null]);
    });

    it("화면이 본 프리셋과 그 칸의 프리셋이 다르면 어떤 변경도 하지 않는다", async () => {
      mocks.saves.set(COMBAT_LOADOUT_PRESETS_KEY, [first, second]);

      for (const body of [
        { action: "save" },
        { action: "apply" },
        { action: "delete" },
        { action: "rename", name: "새 이름" },
        { action: "move", direction: "down" },
      ]) {
        const response = await POST(
          request({ ...body, slot: 0, savedAt: second.savedAt }),
        );
        expect(response.status).toBe(409);
        expect(await response.json()).toEqual({ ok: false, error: "preset_changed" });
      }
      // 화면에는 빈 칸이었는데 그사이 채워진 칸에 새로 저장하는 경우.
      const filled = await POST(request({ action: "save", slot: 1, savedAt: null }));
      expect(filled.status).toBe(409);
      expect(mocks.saves.get(COMBAT_LOADOUT_PRESETS_KEY)).toEqual([first, second]);
    });

    it("저장 시각을 보내지 않는 예전 화면의 요청은 그대로 받는다", async () => {
      mocks.saves.set(COMBAT_LOADOUT_PRESETS_KEY, [first, second]);

      const response = await POST(request({ action: "delete", slot: 0 }));

      expect(response.status).toBe(200);
      expect(savedNames()).toEqual([null, "둘째", null]);
    });
  });

  it("프리셋을 현재 보유 상태에 맞춰 스킬·패턴·장비에 한 번에 적용한다", async () => {
    const originalSkills = mocks.saves.get("skills.v2") as Record<string, unknown>;
    mocks.saves.set(COMBAT_LOADOUT_PRESETS_KEY, [
      {
        name: "사냥",
        savedAt: "2026-08-12T00:00:00.000Z",
        skills: [STRIKE, MIGHT],
        pattern: { blocks: [] },
        equipment: { weapon: weapon.iid, ring: "missing-ring" },
      },
      null,
      null,
      null,
      null,
    ]);
    mocks.saves.set("skills.v2", {
      ...originalSkills,
      equipped: [],
      pattern: null,
    });

    const response = await POST(request({ action: "apply", slot: 0 }));
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json.excluded).toEqual({
      skillIds: [MIGHT],
      equipmentIids: ["missing-ring"],
    });
    expect(mocks.saves.get("skills.v2")).toMatchObject({
      equipped: [STRIKE],
      pattern: { blocks: [] },
      loadoutPresets: originalSkills.loadoutPresets,
      presets: originalSkills.presets,
    });
    expect(mocks.saves.get("equipment.v2")).toMatchObject({
      owned: [weapon],
      equipped: { weapon: weapon.iid },
    });
    expect(mocks.lockOrder).toEqual([
      COMBAT_LOADOUT_PRESETS_KEY,
      "character.v2",
      "equipment.v2",
      "skills.v2",
      "proficiency.v2",
    ]);
  });

  it("유예 중에도 프리셋 적용은 신규 직업 SP 한도로 정리한다", async () => {
    const proficiency = emptyProficiency();
    const completedQuestIds = new Set<string>();
    const killCounts: Record<string, number> = {};
    for (const job of V2_JOB_LIST) {
      proficiency.groups[job.id] = {
        cultivations: 0,
        tier: 1,
        cumLevel: 1_000_000,
      };
      proficiency.jobCumLevel ??= {};
      proficiency.jobCumLevel[job.id] = 1_000_000;
      for (const condition of job.unlock.extraConditions ?? []) {
        if (condition.type === "questCompleted") {
          completedQuestIds.add(condition.questId);
        }
        if (condition.type === "monsterKilled") {
          killCounts[condition.monsterId] = condition.minCount;
        }
        if (condition.type === "statThreshold") {
          proficiency.caps[condition.stat] = condition.min;
        }
      }
    }
    mocks.jobContext = {
      completedQuestIds,
      killCounts,
      farmingLevel: 1_000,
      cookingLevel: 1_000,
      woodcuttingLevel: 1_000,
      miningLevel: 1_000,
      jobSpRebalance: {
        startedAt: 1,
        endsAt: 24 * 60 * 60 * 1_000 + 1,
        active: true,
      },
    };
    mocks.saves.set("proficiency.v2", proficiency);
    mocks.saves.set("skills.v2", {
      learned: [...REBALANCE_LOADOUT],
      equipped: [],
    });
    mocks.saves.set(COMBAT_LOADOUT_PRESETS_KEY, [
      {
        name: "기존 고SP 프리셋",
        savedAt: "2026-08-17T00:00:00.000Z",
        skills: [...REBALANCE_LOADOUT],
        pattern: null,
        equipment: {},
      },
      null,
      null,
      null,
      null,
    ]);

    const response = await POST(request({ action: "apply", slot: 0 }));
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(
      (mocks.saves.get("skills.v2") as { equipped: string[] }).equipped,
    ).toEqual(REBALANCED_EQUIPPED);
    expect(json.excluded.skillIds).toEqual(REBALANCED_REMOVED);
  });

  it("적용 도중 저장이 실패하면 스킬과 장비 모두 원래 상태로 롤백한다", async () => {
    await POST(request({ action: "save", slot: 0, name: "원본" }));
    const beforeSkills = structuredClone(mocks.saves.get("skills.v2"));
    mocks.saves.set("skills.v2", {
      ...(beforeSkills as Record<string, unknown>),
      equipped: [],
    });
    mocks.saves.set("equipment.v2", { owned: [weapon], equipped: {} });
    const currentSkills = structuredClone(mocks.saves.get("skills.v2"));
    const currentEquipment = structuredClone(mocks.saves.get("equipment.v2"));
    mocks.failOnWriteKey = "skills.v2";

    await expect(POST(request({ action: "apply", slot: 0 }))).rejects.toThrow(
      "forced write failure",
    );
    expect(mocks.saves.get("skills.v2")).toEqual(currentSkills);
    expect(mocks.saves.get("equipment.v2")).toEqual(currentEquipment);
  });

  describe("스킬·패턴 프리셋 연결", () => {
    const base = {
      name: "보스",
      savedAt: "2026-12-16T00:00:00.000Z",
      skills: [],
      pattern: null,
      equipment: { weapon: weapon.iid },
    };
    const saved = (slot = 0) =>
      (mocks.saves.get(COMBAT_LOADOUT_PRESETS_KEY) as Array<Record<string, unknown>>)[slot];
    const link = (links: unknown, slot = 0) =>
      POST(request({ action: "link", slot, savedAt: base.savedAt, links }));

    beforeEach(() => mocks.saves.set(COMBAT_LOADOUT_PRESETS_KEY, [base]));

    it("고른 프리셋의 내용으로 바꾸고 장비와 지금 장착한 세팅은 그대로 둔다", async () => {
      const before = structuredClone(mocks.saves.get("skills.v2"));
      const response = await link({ skills: "기존 스킬", pattern: "기존 패턴" });

      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({
        library: {
          skills: [{ name: "기존 스킬", count: 1 }],
          patterns: [{ name: "기존 패턴", count: 0 }],
        },
        // 지금 패턴은 '기존 패턴'과 달라 덮어쓰면 패턴 연결만 풀린다.
        linkBreaks: [{ skills: false, pattern: true }, ...Array(19).fill(null)],
      });
      expect(saved()).toEqual({
        ...base,
        skills: [STRIKE],
        pattern: { blocks: [] },
        links: { skills: "기존 스킬", pattern: "기존 패턴" },
      });
      expect(mocks.saves.get("skills.v2")).toEqual(before);
    });

    it("없는 프리셋, 잘못된 값, 빈 칸, 잠긴 칸은 바꾸지 않는다", async () => {
      const missing = await link({ skills: "지운 프리셋", pattern: null });
      expect(missing.status).toBe(409);
      expect(await missing.json()).toEqual({ ok: false, error: "link_missing" });
      for (const bad of [undefined, null, "기존 스킬", {}, { skills: "", pattern: null }, { skills: 1, pattern: null }]) {
        expect((await link(bad)).status).toBe(400);
      }
      expect((await POST(request({ action: "link", slot: 3, links: { skills: null, pattern: null } }))).status).toBe(404);
      expect((await POST(request({ action: "link", slot: 12, links: { skills: null, pattern: null } }))).status).toBe(403);
      expect(mocks.saves.get(COMBAT_LOADOUT_PRESETS_KEY)).toEqual([base]);
    });

    it("덮어쓰면 지금 세팅과 같은 연결은 유지하고 다른 연결은 푼다", async () => {
      await link({ skills: "기존 스킬", pattern: "기존 패턴" });
      await POST(request({ action: "save", slot: 0, name: "보스" }));

      expect(saved()).toMatchObject({ skills: [STRIKE], links: { skills: "기존 스킬" } });
      expect(saved().links).not.toHaveProperty("pattern");
      expect(saved().pattern).toEqual(
        (mocks.saves.get("skills.v2") as { pattern: unknown }).pattern,
      );
    });

    it("연결한 스킬 프리셋을 덮어쓴 뒤 전투 프리셋을 다시 저장하지 않고 적용해도 새 스킬을 장착한다", async () => {
      mocks.saves.set("skills.v2", {
        ...(mocks.saves.get("skills.v2") as object),
        learned: [STRIKE, MIGHT],
      });
      await link({ skills: "기존 스킬", pattern: null });
      const overwritten = await saveSkillPresets(
        request({ action: "save", presets: [{ name: "기존 스킬", skills: [MIGHT, STRIKE] }] }),
      );
      expect((await overwritten.json()).linked).toEqual({ updated: ["보스"], unlinked: [] });

      const response = await POST(request({ action: "apply", slot: 0 }));

      expect(mocks.saves.get("skills.v2")).toMatchObject({ equipped: [MIGHT, STRIKE] });
      expect(await response.json()).toMatchObject({
        activeSlot: 0,
        linkBreaks: [{ skills: false, pattern: false }, ...Array(19).fill(null)],
      });
    });

    it("적용하면 연결한 프리셋의 내용을 장착하고 연결은 남는다", async () => {
      await link({ skills: "기존 스킬", pattern: "기존 패턴" });
      const response = await POST(request({ action: "apply", slot: 0 }));

      expect(response.status).toBe(200);
      expect(mocks.saves.get("skills.v2")).toMatchObject({
        equipped: [STRIKE],
        pattern: { blocks: [] },
        loadoutPresets: [{ name: "기존 스킬", skills: [STRIKE] }],
      });
      expect((await response.json()).activeSlot).toBe(0);
      expect(saved()).toHaveProperty("links");
    });
  });

  it("저장할 때 지금 낀 룬 칸을 함께 넣는다", async () => {
    mocks.saves.set("skill-secrets.v1", {
      items: [secretItem("s1")],
      slots: [null, "s1", null],
    });
    const response = await POST(request({ action: "save", slot: 1, name: "룬" }));
    expect(response.status).toBe(200);
    const stored = mocks.saves.get(COMBAT_LOADOUT_PRESETS_KEY) as Array<Record<string, unknown> | null>;
    expect(stored[1]?.skillSecrets).toEqual([null, "s1", null]);
  });

  it("불러올 때 없어진 룬 칸만 비우고 나머지는 끼운다", async () => {
    mocks.saves.set("skill-secrets.v1", {
      items: [secretItem("s1"), secretItem("s2", "gyeolsa")],
      slots: [null, null, null],
    });
    mocks.saves.set(COMBAT_LOADOUT_PRESETS_KEY, [
      {
        name: "룬",
        savedAt: "2026-12-10T00:00:00.000Z",
        skills: [STRIKE],
        pattern: null,
        equipment: { weapon: weapon.iid },
        skillSecrets: ["gone", "s1", "s2"],
      },
    ]);
    const response = await POST(request({ action: "apply", slot: 0 }));
    const json = await response.json();
    expect(response.status).toBe(200);
    expect(json.excluded.skillSecretIids).toEqual(["gone"]);
    expect(mocks.saves.get("skill-secrets.v1")).toMatchObject({
      slots: [null, "s1", "s2"],
      items: [{ iid: "s1", bound: true }, { iid: "s2", bound: true }],
    });
    expect(mocks.lockOrder.at(-1)).toBe("skill-secrets.v1");
  });
});

function secretItem(iid: string, kindId = "samchim") {
  return {
    iid,
    kindId,
    grade: "low",
    value: kindId === "samchim" ? 27 : 45,
    bound: false,
    locked: false,
    obtainedAt: "2026-12-10T00:00:00.000Z",
    seen: true,
  };
}
