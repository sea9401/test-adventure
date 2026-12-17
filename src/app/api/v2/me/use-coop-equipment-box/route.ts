import { db } from "@/db";
import { ensureUser } from "@/lib/server/ensureUser";
import { enforceUserAndIpRateLimit } from "@/lib/server/userRateLimit";
import { lockSaveForUpdate, readSave, upsertSave } from "@/lib/server/savesKv";
import { EQUIPMENT_V2_KEY } from "@/lib/server/saveKeys";
import {
  coopEquipmentBoxById,
  rollCoopEquipmentBoxDefItem,
} from "@/adventure/data/v2/coopRewards";
import {
  EQUIPMENT_CODEX_KEY,
  parseEquipmentCodex,
} from "@/adventure/data/v2/equipmentCodex";
import { V2_EQUIPMENT, parseEquipmentSave } from "@/adventure/data/v2/v2Equipment";
import { mintRolledEquipInstance } from "@/adventure/data/v2/v2EquipMint";
import { appendEquipInstances } from "@/lib/server/equipGrant";
import { recordCodexMasteryGameplayBatch } from "@/lib/server/codexMasteryGameplay";

type CharSave = { materials?: unknown; [k: string]: unknown };

function parseMaterials(raw: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (raw && typeof raw === "object") {
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      const n = Math.floor(Number(v));
      if (Number.isFinite(n) && n > 0) out[k] = n;
    }
  }
  return out;
}

// POST /api/v2/me/use-coop-equipment-box — 협동 보스 장비 상자 1개 사용 → 정규 장비 1개 획득.
// 1~4T 상자는 도감에 없고 보유하지도 않은 종류를 먼저 준다(건의 #979).
// body { boxId } — character.v2.materials 의 상자 수량 검증/소모 후 equipment.v2 에 인스턴스 추가.
export async function POST(req: Request) {
  const userId = await ensureUser();
  if (!userId) {
    return Response.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }
  const limited = enforceUserAndIpRateLimit(req, {
    userId,
    action: "v2:me:use-coop-equipment-box",
    userLimit: 60,
    ipLimit: 360,
    windowMs: 60_000,
  });
  if (limited) return limited;

  let boxId: unknown;
  try {
    boxId = ((await req.json()) as { boxId?: unknown })?.boxId;
  } catch {
    return Response.json({ ok: false, error: "invalid_json" }, { status: 400 });
  }
  const box = coopEquipmentBoxById(boxId);
  if (!box) {
    return Response.json({ ok: false, error: "bad_box" }, { status: 400 });
  }

  const result = await db.transaction(async (tx) => {
    const charSave = await lockSaveForUpdate<CharSave>(
      tx,
      userId,
      "character.v2",
      {},
    );
    const materials = parseMaterials(charSave.materials);
    const held = materials[box.id] ?? 0;
    if (held <= 0) {
      return { status: 400, body: { ok: false as const, error: "no_box" } };
    }

    // 도감 등록도 equipment 를 먼저 잠그므로, 잠근 뒤 읽은 도감은 보유 목록과 어긋나지 않는다.
    const { owned } = parseEquipmentSave(
      await lockSaveForUpdate<Record<string, unknown>>(
        tx,
        userId,
        EQUIPMENT_V2_KEY,
        {},
      ),
    );
    const { registeredIds } = parseEquipmentCodex(
      await readSave(tx, userId, EQUIPMENT_CODEX_KEY, {}),
    );
    const acquired = new Set<string>([
      ...registeredIds,
      ...owned.map((item) => item.id),
    ]);
    const equipmentId = rollCoopEquipmentBoxDefItem(box, Math.random, acquired);
    if (!equipmentId) {
      return {
        status: 500,
        body: { ok: false as const, error: "empty_box_pool" },
      };
    }

    const nextMaterials = { ...materials };
    if (held - 1 <= 0) delete nextMaterials[box.id];
    else nextMaterials[box.id] = held - 1;

    const item = V2_EQUIPMENT[equipmentId];
    const inst = mintRolledEquipInstance(equipmentId);

    await upsertSave(tx, userId, "character.v2", {
      ...charSave,
      materials: nextMaterials,
    });
    // 잠금 순서 character→equipment 유지 — 둘 다 위에서 잠갔고 append 헬퍼는 같은 행을 다시 잠근다.
    await appendEquipInstances(tx, userId, [inst]);
    await recordCodexMasteryGameplayBatch(
      tx,
      userId,
      [{
        category: "equipment",
        entryId: equipmentId,
        amount: 1,
        source: "equipment.drop",
      }],
      new Date(),
    );

    return {
      status: 200,
      body: {
        ok: true as const,
        boxId: box.id,
        boxName: box.name,
        remaining: nextMaterials[box.id] ?? 0,
        equipment: {
          iid: inst.iid,
          id: equipmentId,
          name: item.name,
          tier: item.tier,
          slot: item.slot,
        },
      },
    };
  });

  return Response.json(result.body, { status: result.status });
}
