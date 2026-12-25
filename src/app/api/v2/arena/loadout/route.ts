import { db } from "@/db";
import { ensureUser } from "@/lib/server/ensureUser";
import {
  lockSaveForUpdate,
  readSave,
  readSaves,
  upsertSave,
} from "@/lib/server/savesKv";
import { arenaCombatBodySummary } from "@/adventure/data/v2/arenaCombatBody";
import { ARENA_LOADOUTS_KEY, CHARACTER_STATE_KEY } from "@/lib/storage-keys";
import {
  ARENA_LOADOUT_NAME_MAX,
  ARENA_LOADOUT_TEMPLATE_ID,
  arenaLoadoutIssueSummary,
  arenaPatternActionSummary,
  arenaRuneSummary,
  loadoutSkillsForApply,
  parseActiveArenaLoadout,
  serializeActiveArenaLoadout,
  type ArenaLoadout,
} from "@/adventure/data/v2/arenaLoadout";
import {
  parseSkillSecretSave,
  SKILL_SECRETS_SAVE_KEY,
} from "@/adventure/data/v2/skillSecretSave";
import {
  parseEquipmentSave,
  V2_EQUIPMENT,
  type EquipmentSave,
  type V2EquipInstance,
  type V2EquipSlot,
} from "@/adventure/data/v2/v2Equipment";
import {
  emptyV2SkillsState,
  parseV2SkillsState,
  V2_SKILLS,
} from "@/adventure/data/v2/v2Skills";

const SLOT_LABEL: Record<V2EquipSlot, string> = {
  weapon: "무기",
  armor: "방어구",
  gloves: "장갑",
  boots: "신발",
  ring: "장신구",
  necklace: "목걸이",
};

const EQUIP_SLOTS: readonly V2EquipSlot[] = [
  "weapon",
  "armor",
  "gloves",
  "boots",
  "ring",
  "necklace",
];

type PresentedArenaLoadout = ArenaLoadout & {
  summary: {
    skills: { id: string; name: string; passive: boolean }[];
    equipment: {
      slot: V2EquipSlot;
      slotLabel: string;
      iid: string | null;
      name: string | null;
      inst: V2EquipInstance | null;
    }[];
    patternActions: { key: string; name: string; condition: string }[];
    runes: ReturnType<typeof arenaRuneSummary>;
    issues: ReturnType<typeof arenaLoadoutIssueSummary>;
  };
};

function presentLoadout(
  loadout: ArenaLoadout | null,
  saves: { equipmentRaw: unknown; skillsRaw: unknown; skillSecretsRaw: unknown },
): PresentedArenaLoadout | null {
  if (!loadout) return null;
  const { owned } = parseEquipmentSave(saves.equipmentRaw);
  const ownedByIid = new Map(owned.map((item) => [item.iid, item]));
  const equipment: PresentedArenaLoadout["summary"]["equipment"] = [];
  for (const slot of EQUIP_SLOTS) {
    const iid = loadout.equipment[slot] ?? null;
    const inst = iid ? (ownedByIid.get(iid) ?? null) : null;
    equipment.push({
      slot,
      slotLabel: SLOT_LABEL[slot],
      iid,
      name: inst ? (V2_EQUIPMENT[inst.id]?.name ?? inst.id) : null,
      inst,
    });
  }
  return {
    ...loadout,
    summary: {
      skills: loadout.skills.map((id) => ({
        id,
        name: V2_SKILLS[id]?.name ?? id,
        passive: Boolean(V2_SKILLS[id]?.passive),
      })),
      equipment,
      patternActions: arenaPatternActionSummary(loadout),
      runes: arenaRuneSummary(
        loadout,
        saves.skillSecretsRaw,
        loadoutSkillsForApply(loadout, parseV2SkillsState(saves.skillsRaw).learned),
      ),
      issues: arenaLoadoutIssueSummary(loadout, new Set(ownedByIid.keys())),
    },
  };
}

// 아레나 설정 — 활성 템플릿 1개.
// GET  → 현재 저장된 아레나 템플릿.
// POST { action: "save", name? } → 현재 장착 스킬·전투 패턴·장비·룬을 아레나 템플릿으로 저장.
//      { action: "delete" } → 저장된 템플릿 삭제.
//
// 저장된 템플릿은 캐릭터의 현재 장착을 바꾸지 않는다. /arena/match 가 공격/수비 양쪽 전투 입력에
// 오버레이해서 사용한다.

export async function GET() {
  const userId = await ensureUser();
  if (!userId) {
    return Response.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }
  const saves = await readSaves(db, userId, {
    [ARENA_LOADOUTS_KEY]: null as unknown,
    [CHARACTER_STATE_KEY]: null as unknown,
    "equipment.v2": null as unknown,
    "skills.v2": null as unknown,
    [SKILL_SECRETS_SAVE_KEY]: null as unknown,
  });
  const loadout = parseActiveArenaLoadout(saves[ARENA_LOADOUTS_KEY]);
  return Response.json({
    ok: true,
    loadout: presentLoadout(loadout, {
      equipmentRaw: saves["equipment.v2"],
      skillsRaw: saves["skills.v2"],
      skillSecretsRaw: saves[SKILL_SECRETS_SAVE_KEY],
    }),
    loadouts: loadout ? [loadout] : [],
    combatBody: arenaCombatBodySummary(saves[CHARACTER_STATE_KEY]),
  });
}

export async function POST(req: Request) {
  const userId = await ensureUser();
  if (!userId) {
    return Response.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }
  let body: { action?: unknown; name?: unknown };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return Response.json({ ok: false, error: "invalid_json" }, { status: 400 });
  }

  const result = await db.transaction(async (tx) => {
    await lockSaveForUpdate<unknown>(tx, userId, ARENA_LOADOUTS_KEY, []);

    if (body.action === "save") {
      const name =
        typeof body.name === "string" && body.name.trim().length > 0
          ? body.name.trim().slice(0, ARENA_LOADOUT_NAME_MAX)
          : "아레나 템플릿";
      const skillsRaw = await readSave(tx, userId, "skills.v2", emptyV2SkillsState());
      const skills = parseV2SkillsState(skillsRaw);
      const equipmentRaw = await readSave<EquipmentSave>(
        tx,
        userId,
        "equipment.v2",
        {},
      );
      const { equipped } = parseEquipmentSave(equipmentRaw);
      const skillSecretsRaw = await readSave<unknown>(tx, userId, SKILL_SECRETS_SAVE_KEY, {});
      const loadout: ArenaLoadout = {
        id: ARENA_LOADOUT_TEMPLATE_ID,
        name,
        savedAt: new Date().toISOString(),
        skills: skills.equipped,
        pattern: skills.pattern ?? null,
        equipment: equipped,
        skillSecrets: [...parseSkillSecretSave(skillSecretsRaw).slots],
      };
      await upsertSave(
        tx,
        userId,
        ARENA_LOADOUTS_KEY,
        serializeActiveArenaLoadout(loadout),
      );
      return {
        status: 200,
        body: {
          ok: true as const,
          loadout: presentLoadout(loadout, { equipmentRaw, skillsRaw, skillSecretsRaw }),
          loadouts: [loadout],
        },
      };
    }

    if (body.action === "delete") {
      await upsertSave(tx, userId, ARENA_LOADOUTS_KEY, []);
      return {
        status: 200,
        body: { ok: true as const, loadout: null, loadouts: [] },
      };
    }

    return {
      status: 400,
      body: { ok: false as const, error: "bad_action" as const },
    };
  });

  return Response.json(result.body, { status: result.status });
}
