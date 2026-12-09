import { sql } from "drizzle-orm";
import { db } from "@/db";
import { readBlockedUserIds } from "@/lib/server/ugcSafety";
import { PROFILE_STORAGE_KEY } from "@/lib/storage-keys";

export type PublicPlayer = {
  userId: string;
  email: string | null;
  displayName: string;
};

/**
 * 공개 프로필의 닉네임 → 사용자. **표시 이름과 같은 규칙으로** 찾는다. game_name 우선, 없으면
 * (빈 문자열 포함) character-profile.v2.name (resolveActor·/api/profile/by-name 과 일치).
 * 채팅·랭킹 등에서 보이는 이름이 game_name 이어도 해석되게 한다(이름은 check-name 이 유니크
 * 보장 · 대소문자 무시). 못 찾거나 보는 사람이 차단한 상대면 null.
 */
export async function resolvePublicPlayer(
  viewerId: string,
  lookupName: string,
): Promise<PublicPlayer | null> {
  const resolved = await db.execute(sql`
    SELECT
      u.id AS user_id,
      u.email,
      COALESCE(NULLIF(btrim(u.game_name), ''), btrim(p.value->>'name')) AS display_name
    FROM users u
    LEFT JOIN saves_kv p
      ON p.user_id = u.id AND p.key = ${PROFILE_STORAGE_KEY}
    WHERE lower(COALESCE(NULLIF(btrim(u.game_name), ''), btrim(p.value->>'name')))
        = lower(${lookupName})
    LIMIT 1
  `);
  const row = resolved.rows[0] as
    | { user_id?: string; email?: string | null; display_name?: string | null }
    | undefined;
  const userId = row?.user_id;
  if (!userId) return null;
  if ((await readBlockedUserIds(viewerId)).includes(userId)) return null;
  return {
    userId,
    email: row.email ?? null,
    displayName: row.display_name ?? "",
  };
}
