import { db } from "@/db";
import {
  QUALITY_REROLL_TICKET_ITEM_ID,
  parseMuseunCashItems,
  removeMuseunCashItem,
} from "@/adventure/data/v2/museunCashItems";
import { rerollEquipQuality } from "@/adventure/data/v2/qualityReroll";
import {
  V2_EQUIPMENT,
  parseEquipmentSave,
} from "@/adventure/data/v2/v2Equipment";
import { recordEconomyEventSoon } from "@/lib/server/economyLog";
import { ensureUser } from "@/lib/server/ensureUser";
import { lockSaveForUpdate, upsertSave } from "@/lib/server/savesKv";
import { enforceUserAndIpRateLimit } from "@/lib/server/userRateLimit";

// POST /api/v2/me/quality-reroll { iid } — 품질 재굴림권 1장으로 장비 하나의 품질을 다시 굴린다.
//
// 지금 품질 이상에서만 굴린다(rerollEquipQuality). 품질을 매길 수 없는 장비와 품질 100%인
// 장비는 권을 쓰지 않고 거절한다. 강화, 잠금, 장착, 마법부여는 건드리지 않는다.
// 잠금 순서: character.v2 → equipment.v2(강화 경로와 같다).

type CharSave = { cashItems?: unknown; [key: string]: unknown };

function bad(error: string, status = 400) {
  return Response.json({ ok: false, error }, { status });
}

export async function POST(req: Request) {
  const userId = await ensureUser();
  if (!userId) return bad("unauthorized", 401);
  const limited = enforceUserAndIpRateLimit(req, {
    userId,
    action: "v2:quality-reroll",
    userLimit: 30,
    ipLimit: 120,
    windowMs: 60_000,
  });
  if (limited) return limited;

  let body: { iid?: unknown };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return bad("invalid_json");
  }
  const iid =
    typeof body.iid === "string" && body.iid.length > 0 && body.iid.length <= 120
      ? body.iid
      : null;
  if (!iid) return bad("invalid_request");

  const result = await db.transaction(async (tx) => {
    const character = await lockSaveForUpdate<CharSave>(
      tx,
      userId,
      "character.v2",
      {},
    );
    const equipRaw = await lockSaveForUpdate<unknown>(
      tx,
      userId,
      "equipment.v2",
      {},
    );
    const { owned, equipped } = parseEquipmentSave(equipRaw);
    const inst = owned.find((entry) => entry.iid === iid);
    if (!inst) return { status: 404, body: { ok: false as const, error: "not_owned" } };
    const item = V2_EQUIPMENT[inst.id];
    if (!item) {
      return { status: 404, body: { ok: false as const, error: "unknown_item" } };
    }
    const held =
      parseMuseunCashItems(character.cashItems)[QUALITY_REROLL_TICKET_ITEM_ID] ?? 0;
    if (held < 1) {
      return { status: 400, body: { ok: false as const, error: "no_ticket" } };
    }
    const rerolled = rerollEquipQuality(item, inst.roll, Math.random);
    if (!rerolled.ok) {
      return { status: 400, body: { ok: false as const, error: rerolled.error } };
    }
    const cashItems = removeMuseunCashItem(
      character.cashItems,
      QUALITY_REROLL_TICKET_ITEM_ID,
      1,
    );
    if (!cashItems) {
      return { status: 400, body: { ok: false as const, error: "no_ticket" } };
    }

    await upsertSave(tx, userId, "equipment.v2", {
      owned: owned.map((entry) =>
        entry.iid === iid ? { ...entry, roll: rerolled.roll } : entry,
      ),
      equipped,
    });
    await upsertSave(tx, userId, "character.v2", { ...character, cashItems });
    return {
      status: 200,
      body: {
        ok: true as const,
        itemId: inst.id,
        before: rerolled.before,
        after: rerolled.after,
        improved: rerolled.after > rerolled.before,
        roll: rerolled.roll,
        tickets: cashItems[QUALITY_REROLL_TICKET_ITEM_ID] ?? 0,
        cashItems,
      },
    };
  });

  if (result.body.ok) {
    recordEconomyEventSoon({
      userId,
      eventType: "sink.quality_reroll",
      itemKind: "equipment",
      itemId: result.body.itemId,
      quantity: 1,
      detail: { before: result.body.before, after: result.body.after },
    });
  }
  return Response.json(result.body, { status: result.status });
}
