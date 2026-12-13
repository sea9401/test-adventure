import { db } from "@/db";
import { ensureUser } from "@/lib/server/ensureUser";
import { lockSaveForUpdate, upsertSave } from "@/lib/server/savesKv";
import { resolveHpGrowthStages } from "@/lib/server/hpGrowthStages";
import { HP_GROWTH_SAVE_KEY, hpGrowthStageRows, type HpGrowthStageRow } from "@/adventure/data/v2/hpGrowthStages";

// GET /api/v2/me/hp-growth — HP 성장 단계를 다시 계산해 돌려준다(캐릭터 성장 화면이 열릴 때 부른다).
//   newlyUnlocked는 아직 화면에 알리지 않은 단계다. 한 번 돌려준 뒤에는 알린 것으로 적어 다시 뜨지 않는다.
//   락 순서는 전 라우트 공통 character.v2 우선.
export type HpGrowthResponse = {
  ok: true;
  count: number;
  rows: HpGrowthStageRow[];
  newlyUnlocked: string[];
};

export async function GET() {
  const userId = await ensureUser();
  if (!userId) {
    return Response.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }
  const body = await db.transaction(async (tx): Promise<HpGrowthResponse> => {
    const charSave = await lockSaveForUpdate<Record<string, unknown>>(tx, userId, "character.v2", {});
    const resolved = await resolveHpGrowthStages(tx, userId, charSave, Date.now());
    const newlyUnlocked = resolved.save.unlocked.filter((id) => !resolved.save.notified.includes(id));
    if (newlyUnlocked.length > 0) {
      await upsertSave(tx, userId, HP_GROWTH_SAVE_KEY, { ...resolved.save, notified: resolved.save.unlocked });
    }
    return { ok: true, count: resolved.count, rows: hpGrowthStageRows(resolved.save, resolved.progress), newlyUnlocked };
  });
  return Response.json(body);
}
