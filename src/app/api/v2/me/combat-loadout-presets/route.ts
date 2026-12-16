import { db } from "@/db";
import { ensureUser } from "@/lib/server/ensureUser";
import {
  lockSaveForUpdate,
  readSave,
  upsertSave,
  type DbExecutor,
} from "@/lib/server/savesKv";
import {
  COMBAT_LOADOUT_PRESET_NAME_MAX,
  combatLoadoutPresetMatches,
  combatLoadoutPresetSlotLimit,
  COMBAT_LOADOUT_PRESET_SLOTS,
  COMBAT_LOADOUT_PRESET_STORED_SLOTS,
  eligiblePresetEquipment,
  eligiblePresetSkills,
  moveCombatLoadoutPreset,
  parseCombatLoadoutPresets,
  type CombatLoadoutPreset,
  type CombatLoadoutPresetSlots,
} from "@/adventure/data/v2/combatLoadoutPresets";
import {
  brokenCombatPresetLinks,
  linkCombatPreset,
  overwriteCombatPresetContent,
  type CombatPresetLinkChoice,
} from "@/adventure/data/v2/combatPresetLinks";
import {
  emptyV2SkillsState,
  parseV2SkillsState,
  type V2SkillsState,
} from "@/adventure/data/v2/v2Skills";
import {
  parseEquipmentSave,
  type EquipmentSave,
} from "@/adventure/data/v2/v2Equipment";
import {
  emptyProficiency,
  type V2ProficiencyState,
} from "@/adventure/data/v2/proficiency";
import { validateLoadout } from "@/adventure/data/v2/v2Loadout";
import { applyPresetSkillSecrets } from "@/adventure/data/v2/skillSecretLoadout";
import { SKILL_SECRETS_SAVE_KEY, parseSkillSecretSave } from "@/adventure/data/v2/skillSecretSave";
import { adventureSupportTier } from "@/adventure/data/v2/adventureSupport";
import {
  currentJobSpBudget,
  sanitizeCombatLoadout,
} from "@/lib/server/v2Skills";
import { readCodexSpBonus } from "@/lib/server/codexSpBonus";
import { readJobUnlockContext } from "@/lib/server/jobUnlockContext";
import { COMBAT_LOADOUT_PRESETS_KEY } from "@/lib/storage-keys";

export { COMBAT_LOADOUT_PRESETS_KEY };

type CurrentCombatLoadout = {
  skills: V2SkillsState["equipped"];
  pattern: NonNullable<V2SkillsState["pattern"]> | null;
  equipment: ReturnType<typeof parseEquipmentSave>["equipped"];
};

// 프리셋 비용은 현재 학습 상태 기준(원소 공명 할인 포함)으로 센다. 배우지 않은 스킬도 비용에 넣어
// 적용하면 빠질 몫까지 보이게 한다.
function spSummary(
  presets: CombatLoadoutPresetSlots,
  skills: V2SkillsState,
  budget: number,
) {
  const used = (equipped: V2SkillsState["equipped"]) =>
    validateLoadout(equipped, skills.learned, budget).spUsed;
  return {
    budget,
    currentUsed: used(skills.equipped),
    presetUsed: presets.map((preset) => (preset ? used(preset.skills) : null)),
  };
}

async function readSpBudget(executor: DbExecutor, userId: string) {
  const [character, proficiencyRaw, codexBonus, jobUnlockCtx] =
    await Promise.all([
      readSave(executor, userId, "character.v2", {}),
      readSave(executor, userId, "proficiency.v2", emptyProficiency()),
      readCodexSpBonus(executor, userId),
      readJobUnlockContext(executor, userId),
    ]);
  return currentJobSpBudget(
    character,
    proficiencyRaw,
    codexBonus.total,
    jobUnlockCtx,
  );
}

// 지금 쓸 수 있는 칸 수. 기본 칸에 지원권(일반·프리미엄) 이용 중에만 열리는 칸을 더한다.
function slotLimitOf(character: unknown): number {
  const support =
    character && typeof character === "object"
      ? (character as Record<string, unknown>).adventureSupport
      : null;
  return combatLoadoutPresetSlotLimit(adventureSupportTier(support));
}

async function readSlotLimit(executor: DbExecutor, userId: string) {
  return slotLimitOf(await readSave(executor, userId, "character.v2", {}));
}

function stateResponse(
  presets: CombatLoadoutPresetSlots,
  skillsRaw: unknown,
  equipmentRaw: unknown,
  spBudget: number,
  slotLimit: number,
) {
  const skills = parseV2SkillsState(skillsRaw);
  const { equipped } = parseEquipmentSave(equipmentRaw);
  const current: CurrentCombatLoadout = {
    skills: skills.equipped,
    pattern: skills.pattern ?? null,
    equipment: equipped,
  };
  const activeIndex = presets.findIndex(
    (preset) => preset != null && combatLoadoutPresetMatches(preset, current),
  );
  return {
    ok: true as const,
    presets,
    // slotLimit 번째부터는 지원권이 끝나 잠긴 칸이다. 저장해 둔 프리셋은 남기되 삭제만 받는다.
    slotLimit,
    baseSlots: COMBAT_LOADOUT_PRESET_SLOTS,
    activeSlot: activeIndex >= 0 ? activeIndex : null,
    current,
    sp: spSummary(presets, skills, spBudget),
    // 연결할 수 있는 스킬·패턴 프리셋. count는 스킬 수와 패턴 블록 수.
    library: {
      skills: (skills.loadoutPresets ?? [])
        .filter((entry) => entry.name)
        .map((entry) => ({ name: entry.name, count: entry.skills.length })),
      patterns: (skills.presets ?? []).map((entry) => ({
        name: entry.name,
        count: entry.pattern.blocks.length,
      })),
    },
    // 지금 세팅으로 덮어쓰면 풀리는 연결. 확인 창에서 미리 알린다.
    linkBreaks: presets.map((preset) =>
      preset?.links ? brokenCombatPresetLinks(preset, current) : null,
    ),
  };
}

async function readCurrent(executor: DbExecutor, userId: string) {
  const [skillsRaw, equipmentRaw] = await Promise.all([
    readSave(executor, userId, "skills.v2", emptyV2SkillsState()),
    readSave(executor, userId, "equipment.v2", {}),
  ]);
  return { skillsRaw, equipmentRaw };
}

export async function GET() {
  const userId = await ensureUser();
  if (!userId) {
    return Response.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }
  const [presetsRaw, current, spBudget, slotLimit] = await Promise.all([
    readSave(db, userId, COMBAT_LOADOUT_PRESETS_KEY, []),
    readCurrent(db, userId),
    readSpBudget(db, userId),
    readSlotLimit(db, userId),
  ]);
  return Response.json(
    stateResponse(
      parseCombatLoadoutPresets(presetsRaw),
      current.skillsRaw,
      current.equipmentRaw,
      spBudget,
      slotLimit,
    ),
  );
}

type MutationBody = {
  action?: unknown;
  slot?: unknown;
  name?: unknown;
  /** move 전용: "up" | "down". */
  direction?: unknown;
  /** link 전용: { skills, pattern }. 값은 프리셋 이름, 직접 저장은 null. */
  links?: unknown;
  /** 화면이 그 칸에서 본 프리셋의 저장 시각. 빈 칸으로 봤으면 null. 예전 화면은 보내지 않는다. */
  savedAt?: unknown;
};

function validSlot(value: unknown): value is number {
  return (
    Number.isInteger(value) &&
    Number(value) >= 0 &&
    Number(value) < COMBAT_LOADOUT_PRESET_STORED_SLOTS
  );
}

function parseLinkChoice(value: unknown): CombatPresetLinkChoice | null {
  if (!value || typeof value !== "object") return null;
  const { skills, pattern } = value as Record<string, unknown>;
  const valid = (name: unknown): name is string | null =>
    name === null || (typeof name === "string" && name !== "");
  return valid(skills) && valid(pattern) ? { skills, pattern } : null;
}

function presetName(
  bodyName: unknown,
  previous: CombatLoadoutPreset | null,
  slot: number,
): string {
  const requested = typeof bodyName === "string" ? bodyName.trim() : "";
  return (requested || previous?.name || `프리셋 ${slot + 1}`).slice(
    0,
    COMBAT_LOADOUT_PRESET_NAME_MAX,
  );
}

export async function POST(req: Request) {
  const userId = await ensureUser();
  if (!userId) {
    return Response.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }

  let body: MutationBody;
  try {
    body = (await req.json()) as MutationBody;
  } catch {
    return Response.json({ ok: false, error: "invalid_json" }, { status: 400 });
  }
  if (!validSlot(body.slot)) {
    return Response.json({ ok: false, error: "bad_slot" }, { status: 400 });
  }
  if (!new Set(["save", "apply", "delete", "rename", "move", "link"]).has(String(body.action))) {
    return Response.json({ ok: false, error: "bad_action" }, { status: 400 });
  }
  const slot = body.slot;
  const renameTo =
    typeof body.name === "string"
      ? body.name.trim().slice(0, COMBAT_LOADOUT_PRESET_NAME_MAX)
      : "";
  if (body.action === "rename" && !renameTo) {
    return Response.json({ ok: false, error: "bad_name" }, { status: 400 });
  }
  const moveDirection =
    body.action === "move" &&
    (body.direction === "up" || body.direction === "down")
      ? body.direction
      : null;
  if (body.action === "move" && !moveDirection) {
    return Response.json({ ok: false, error: "bad_direction" }, { status: 400 });
  }
  const linkChoice = body.action === "link" ? parseLinkChoice(body.links) : null;
  if (body.action === "link" && !linkChoice) {
    return Response.json({ ok: false, error: "bad_links" }, { status: 400 });
  }

  const result = await db.transaction(async (tx) => {
    const presets = parseCombatLoadoutPresets(
      await lockSaveForUpdate(
        tx,
        userId,
        COMBAT_LOADOUT_PRESETS_KEY,
        [],
      ),
    );
    const slotLimit = await readSlotLimit(tx, userId);
    // 지원권이 끝나 잠긴 칸은 비우는 것만 받는다. 저장·적용·이름 변경은 지원권을 다시 써야 열린다.
    if (slot >= slotLimit && body.action !== "delete") {
      return {
        status: 403,
        body: { ok: false as const, error: "slot_locked" as const },
      };
    }
    // 순서를 바꾸면 같은 칸 번호에 다른 프리셋이 온다. 다른 탭이나 기기에서 바뀐 뒤의 옛 목록으로
    // 엉뚱한 프리셋을 덮어쓰거나 지우지 않도록, 화면이 본 프리셋과 다르면 바꾸지 않는다.
    if (
      body.savedAt !== undefined &&
      body.savedAt !== (presets[slot]?.savedAt ?? null)
    ) {
      return {
        status: 409,
        body: { ok: false as const, error: "preset_changed" as const },
      };
    }

    if (body.action === "save") {
      const equipmentRaw = await lockSaveForUpdate<EquipmentSave>(
        tx,
        userId,
        "equipment.v2",
        {},
      );
      const skillsRaw = await lockSaveForUpdate<V2SkillsState>(
        tx,
        userId,
        "skills.v2",
        emptyV2SkillsState(),
      );
      const skills = parseV2SkillsState(skillsRaw);
      const { equipped } = parseEquipmentSave(equipmentRaw);
      const secrets = parseSkillSecretSave(
        await readSave<unknown>(tx, userId, SKILL_SECRETS_SAVE_KEY, {}),
      );
      const next = [...presets];
      next[slot] = {
        name: presetName(body.name, presets[slot], slot),
        savedAt: new Date().toISOString(),
        ...overwriteCombatPresetContent(presets[slot], {
          skills: skills.equipped,
          pattern: skills.pattern ?? null,
        }),
        equipment: equipped,
        skillSecrets: [...secrets.slots],
      };
      const parsedNext = parseCombatLoadoutPresets(next);
      await upsertSave(tx, userId, COMBAT_LOADOUT_PRESETS_KEY, parsedNext);
      return {
        status: 200,
        body: stateResponse(
          parsedNext,
          skills,
          equipmentRaw,
          await readSpBudget(tx, userId),
          slotLimit,
        ),
      };
    }

    if (body.action === "delete") {
      const next = [...presets];
      next[slot] = null;
      await upsertSave(tx, userId, COMBAT_LOADOUT_PRESETS_KEY, next);
      const current = await readCurrent(tx, userId);
      return {
        status: 200,
        body: stateResponse(
          next,
          current.skillsRaw,
          current.equipmentRaw,
          await readSpBudget(tx, userId),
          slotLimit,
        ),
      };
    }

    const preset = presets[slot];
    if (!preset) {
      return {
        status: 404,
        body: { ok: false as const, error: "empty_slot" as const },
      };
    }

    // 이름이나 순서만 바꾸므로 저장된 구성·저장 시각은 그대로 두고 프리셋 키 하나만 잠근다.
    if (body.action === "rename" || moveDirection) {
      const next = moveDirection
        ? moveCombatLoadoutPreset(presets, slot, moveDirection, slotLimit)
        : presets.map((entry, index) =>
            index === slot ? { ...preset, name: renameTo } : entry,
          );
      await upsertSave(tx, userId, COMBAT_LOADOUT_PRESETS_KEY, next);
      const current = await readCurrent(tx, userId);
      return {
        status: 200,
        body: stateResponse(
          next,
          current.skillsRaw,
          current.equipmentRaw,
          await readSpBudget(tx, userId),
          slotLimit,
        ),
      };
    }

    // 프리셋 키를 잠근 동안에는 스킬·패턴 프리셋도 바뀌지 않는다(savePresetLibrary가 같은 키를 먼저 잠근다).
    if (linkChoice) {
      const current = await readCurrent(tx, userId);
      const linked = linkCombatPreset(
        preset,
        linkChoice,
        parseV2SkillsState(current.skillsRaw),
      );
      if (!linked) {
        return {
          status: 409,
          body: { ok: false as const, error: "link_missing" as const },
        };
      }
      const next = presets.map((entry, index) => (index === slot ? linked : entry));
      await upsertSave(tx, userId, COMBAT_LOADOUT_PRESETS_KEY, next);
      return {
        status: 200,
        body: stateResponse(
          next,
          current.skillsRaw,
          current.equipmentRaw,
          await readSpBudget(tx, userId),
          slotLimit,
        ),
      };
    }

    const character = await lockSaveForUpdate<Record<string, unknown>>(
      tx,
      userId,
      "character.v2",
      {},
    );
    const equipmentRaw = await lockSaveForUpdate<EquipmentSave>(
      tx,
      userId,
      "equipment.v2",
      {},
    );
    const skillsRaw = await lockSaveForUpdate<V2SkillsState>(
      tx,
      userId,
      "skills.v2",
      emptyV2SkillsState(),
    );
    const proficiencyRaw = await lockSaveForUpdate<V2ProficiencyState>(
      tx,
      userId,
      "proficiency.v2",
      emptyProficiency(),
    );
    const skills = parseV2SkillsState(skillsRaw);
    const equipmentSave = parseEquipmentSave(equipmentRaw);
    const eligibleSkills = eligiblePresetSkills(preset, skills.learned);
    const codexSpBonus = (await readCodexSpBonus(tx, userId)).total;
    const jobUnlockCtx = await readJobUnlockContext(tx, userId);
    const sanitized = sanitizeCombatLoadout(
      { ...skills, equipped: eligibleSkills.skills },
      character,
      proficiencyRaw,
      codexSpBonus,
      jobUnlockCtx,
      "strict",
    );
    const finalSkillSet = new Set(sanitized.equipped);
    const excludedSkillIds = [
      ...eligibleSkills.unavailableSkillIds,
      ...eligibleSkills.skills.filter((skillId) => !finalSkillSet.has(skillId)),
    ];
    const eligibleEquipment = eligiblePresetEquipment(
      preset,
      equipmentSave.owned,
    );
    const nextSkills: V2SkillsState = {
      ...sanitized,
      pattern: preset.pattern ?? undefined,
    };
    const nextEquipment: EquipmentSave = {
      owned: equipmentSave.owned,
      equipped: eligibleEquipment.equipment,
    };
    await upsertSave(tx, userId, "equipment.v2", nextEquipment);
    await upsertSave(tx, userId, "skills.v2", nextSkills);

    const nextCharacter = { ...character };
    let characterChanged = false;
    if (
      sanitized.equipped.length > 0 &&
      character.hasEditedSkillLoadout !== true
    ) {
      nextCharacter.hasEditedSkillLoadout = true;
      characterChanged = true;
    }
    if (
      Object.keys(eligibleEquipment.equipment).length > 0 &&
      character.hasManuallyEquippedGear !== true
    ) {
      nextCharacter.hasManuallyEquippedGear = true;
      characterChanged = true;
    }
    if (characterChanged) {
      await upsertSave(tx, userId, "character.v2", nextCharacter);
    }

    // 룬 칸은 프리셋에 저장돼 있을 때만 바꾼다. 잠금 순서는 character.v2 다음(룬 API·사냥과 같음).
    let excludedSkillSecretIids: string[] | null = null;
    if (preset.skillSecrets) {
      const secrets = parseSkillSecretSave(
        await lockSaveForUpdate<unknown>(tx, userId, SKILL_SECRETS_SAVE_KEY, {}),
      );
      const appliedSecrets = applyPresetSkillSecrets(secrets, preset.skillSecrets);
      excludedSkillSecretIids = preset.skillSecrets.filter(
        (iid): iid is string => iid !== null && !appliedSecrets.slots.includes(iid),
      );
      await upsertSave(tx, userId, SKILL_SECRETS_SAVE_KEY, appliedSecrets);
    }

    return {
      status: 200,
      body: {
        ...stateResponse(
          presets,
          nextSkills,
          nextEquipment,
          currentJobSpBudget(
            character,
            proficiencyRaw,
            codexSpBonus,
            jobUnlockCtx,
          ),
          slotLimit,
        ),
        excluded: {
          skillIds: [...new Set(excludedSkillIds)],
          equipmentIids: eligibleEquipment.unavailableEquipmentIids,
          ...(excludedSkillSecretIids ? { skillSecretIids: excludedSkillSecretIids } : {}),
        },
      },
    };
  });

  return Response.json(result.body, { status: result.status });
}
