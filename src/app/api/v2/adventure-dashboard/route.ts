import {
  canEditUnexploredNodes,
  parseUnexploredSave,
} from "@/adventure/data/v2/unexploredState";
import { LIFE_MAJOR_SAVE_KEY, lifeRenownFromSave } from "@/adventure/v2/lifeMajor";
import { db } from "@/db";
import { ensureUser } from "@/lib/server/ensureUser";
import { readSaves } from "@/lib/server/savesKv";
import { readAdventureFacilityContext } from "@/lib/server/adventureDashboardFacilities";
import {
  activitySummary,
  activityTabDots,
  applyActivityPreferences,
  normalizeAdventureHomePreferences,
  sortAdventureActivities,
} from "@/adventure/v2/adventureDashboard";
import {
  ADVENTURE_ACTIVITY_IDS,
  ADVENTURE_DASHBOARD_SAVE_FALLBACKS,
  ADVENTURE_HOME_SAVE_KEY,
  resolveAdventureActivities,
} from "@/lib/server/adventureDashboard";

// 기능이 꺼져 있으면 메뉴에 개척 노드 자체가 없으므로 여기서는 기능 여부를 따지지 않는다.
function unexploredEditableFromCharacter(raw: unknown): boolean {
  const character =
    raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  return canEditUnexploredNodes(
    Number(character.level) || 1,
    parseUnexploredSave(character.unexplored),
  );
}

export async function GET() {
  const userId = await ensureUser();
  if (!userId) {
    return Response.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }

  const serverNow = Date.now();
  const [saves, facilities] = await Promise.all([
    readSaves(db, userId, ADVENTURE_DASHBOARD_SAVE_FALLBACKS),
    readAdventureFacilityContext(userId),
  ]);
  const preferences = normalizeAdventureHomePreferences(
    saves[ADVENTURE_HOME_SAVE_KEY],
    ADVENTURE_ACTIVITY_IDS,
  );
  const activities = sortAdventureActivities(
    applyActivityPreferences(
      resolveAdventureActivities(saves, serverNow, facilities),
      preferences,
    ),
  );

  return Response.json({
    ok: true,
    serverNow,
    preferences,
    activities,
    summary: activitySummary(activities),
    lifeRenown: lifeRenownFromSave(saves[LIFE_MAJOR_SAVE_KEY]),
    unexploredEditable: unexploredEditableFromCharacter(saves["character.v2"]),
    notifications: activityTabDots(
      activities,
      preferences.activityNotificationsEnabled,
    ),
  });
}
