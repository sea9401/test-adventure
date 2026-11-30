import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { savesKv, users } from "@/db/schema";
import { PROFILE_STORAGE_KEY } from "@/lib/storage-keys";

// 닉네임은 두 곳에 있다 — `users.gameName`(신규 유저, 권위)과
// `savesKv[character-profile.v2].name`(레거시 유저). 한쪽이라도 있으면 쓴다.
// 쪽지 보내기와 상점 선물이 받는 사람을 같은 규칙(대소문자 무시)으로 찾는다.
export async function findUserByGameName(
  name: string,
): Promise<{ id: string; name: string } | null> {
  const [u] = await db
    .select({ id: users.id, name: users.gameName })
    .from(users)
    .where(sql`lower(${users.gameName}) = lower(${name})`)
    .limit(1);
  if (u?.name) return { id: u.id, name: u.name };
  const [legacy] = await db
    .select({ userId: savesKv.userId, value: savesKv.value })
    .from(savesKv)
    .where(
      sql`${savesKv.key} = ${PROFILE_STORAGE_KEY} and lower(${savesKv.value}->>'name') = lower(${name})`,
    )
    .limit(1);
  const legacyName = (legacy?.value as { name?: unknown } | undefined)?.name;
  if (legacy && typeof legacyName === "string" && legacyName.length > 0) {
    return { id: legacy.userId, name: legacyName };
  }
  return null;
}

/** 계정의 표시 이름. 없으면 null. */
export async function readUserGameName(userId: string): Promise<string | null> {
  const [u] = await db
    .select({ name: users.gameName })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  if (u?.name) return u.name;
  const [profile] = await db
    .select({ value: savesKv.value })
    .from(savesKv)
    .where(
      and(eq(savesKv.userId, userId), eq(savesKv.key, PROFILE_STORAGE_KEY)),
    )
    .limit(1);
  const legacyName = (profile?.value as { name?: unknown } | undefined)?.name;
  return typeof legacyName === "string" && legacyName.length > 0
    ? legacyName
    : null;
}
