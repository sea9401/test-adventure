import { randomUUID } from "node:crypto";
import { db } from "@/db";
import { secretBranchProgress, skillSecretSaveForClient } from "@/adventure/data/v2/skillSecretBranch";
import { skillSecretSlotStatus } from "@/adventure/data/v2/skillSecretLoadout";
import {
  SKILL_SECRETS_SAVE_KEY,
  parseSkillSecretSave,
  type SkillSecretSave,
} from "@/adventure/data/v2/skillSecretSave";
import { UNEXPLORED_MONSTER_POOLS } from "@/adventure/data/v2/unexploredMonsterPools";
import { isUnexploredPresetIndex } from "@/adventure/data/v2/unexploredState";
import { emptyV2SkillsState, parseV2SkillsState } from "@/adventure/data/v2/v2Skills";
import { recordEconomyEventSoon } from "@/lib/server/economyLog";
import { ensureUser } from "@/lib/server/ensureUser";
import { readSave, type DbExecutor } from "@/lib/server/savesKv";
import { insertFeedEntry } from "@/lib/server/serverFeed";
import {
  parseSkillSecretActionBody,
  runSkillSecretAction,
  type SkillSecretActionError,
} from "@/lib/server/skillSecretActions";
import { UNEXPLORED_REFUND_GOLD_COST } from "@/lib/server/unexploredService";
import { enforceUserAndIpRateLimit } from "@/lib/server/userRateLimit";

// GET  /api/v2/skill-secrets — 룬 저장, 칸 효과 여부, 합성·제작 비용을 낼 골드와 특화 재료.
// POST /api/v2/skill-secrets — 끼기·빼기·잠금·읽음·분해·합성·제작, 가지 찍기·되돌리기·표적 지정.
//   처리는 skillSecretActions.
// 잠금 순서: character.v2 → skill-secrets.v1 (미개척지 사냥 드롭과 같은 순서).

type CharacterSave = { gold?: unknown; bankedGold?: unknown; materials?: unknown; unexplored?: { activePresetIndex?: unknown } };

const ERROR_STATUS: Record<SkillSecretActionError, number> = {
  not_found: 404,
  locked: 409,
  equipped: 409,
  listed: 409,
  mismatch: 400,
  need_three: 400,
  max_grade: 400,
  cap: 409,
  fragments: 409,
  slot: 400,
  same_target: 409,
  gold: 409,
  material: 409,
  unknown: 404,
  no_points: 409,
  needs_search: 409,
  already: 409,
  not_allocated: 409,
  has_children: 409,
  no_target_node: 409,
  wrong_pool: 400,
};

async function view(executor: DbExecutor, userId: string, save: SkillSecretSave) {
  const [skillsRaw, character] = await Promise.all([
    readSave(executor, userId, "skills.v2", emptyV2SkillsState()),
    readSave<CharacterSave>(executor, userId, "character.v2", {}),
  ]);
  const equippedSkillIds = parseV2SkillsState(skillsRaw).equipped;
  const materials = (
    character.materials && typeof character.materials === "object" ? character.materials : {}
  ) as Record<string, unknown>;
  // 가지는 탐사망 프리셋마다 따로다. 남은 포인트는 지금 켜진 프리셋 기준이다.
  const activePreset = isUnexploredPresetIndex(character.unexplored?.activePresetIndex)
    ? character.unexplored.activePresetIndex
    : 0;
  return {
    save: skillSecretSaveForClient(save, activePreset),
    branch: { ...secretBranchProgress(save, activePreset), refundGoldCost: UNEXPLORED_REFUND_GOLD_COST },
    slotStatus: skillSecretSlotStatus(save, equippedSkillIds),
    equippedSkillIds,
    wallet: {
      gold: Math.max(0, Math.floor(Number(character.gold) || 0)),
      bankedGold: Math.max(0, Math.floor(Number(character.bankedGold) || 0)),
    },
    poolMaterials: Object.fromEntries(
      UNEXPLORED_MONSTER_POOLS.map((pool) => [
        pool.id,
        Math.max(0, Math.floor(Number(materials[pool.materialId]) || 0)),
      ]),
    ),
  };
}

export async function GET() {
  const userId = await ensureUser();
  if (!userId) return Response.json({ ok: false, error: "unauthorized" }, { status: 401 });
  const save = parseSkillSecretSave(await readSave<unknown>(db, userId, SKILL_SECRETS_SAVE_KEY, {}));
  return Response.json({ ok: true, ...(await view(db, userId, save)) });
}

export async function POST(req: Request) {
  const userId = await ensureUser();
  if (!userId) return Response.json({ ok: false, error: "unauthorized" }, { status: 401 });
  const limited = enforceUserAndIpRateLimit(req, {
    userId,
    action: "v2:skill-secrets",
    userLimit: 120,
    ipLimit: 600,
    windowMs: 60_000,
  });
  if (limited) return limited;
  const body = parseSkillSecretActionBody(await req.json().catch(() => null));
  if (!body) return Response.json({ ok: false, error: "bad_request" }, { status: 400 });

  const outcome = await db.transaction((tx) =>
    runSkillSecretAction(tx, userId, body, {
      rng: Math.random,
      now: new Date(),
      newIid: randomUUID,
    }),
  );
  if (!outcome.ok) {
    return Response.json(outcome, { status: ERROR_STATUS[outcome.error] });
  }
  const { economy, apexKindId } = outcome.effects;
  if (economy) recordEconomyEventSoon({ userId, ...economy });
  if (apexKindId) await insertFeedEntry(userId, "skill_secret_apex", { kindId: apexKindId });
  return Response.json({
    ok: true,
    ...(outcome.result ? { result: outcome.result } : {}),
    ...(await view(db, userId, outcome.save)),
  });
}
