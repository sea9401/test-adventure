import "server-only";

import { createHmac } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import type { db } from "@/db";
import {
  accounts,
  passwordCredentials,
  referralRewardIdentities,
} from "@/db/schema";

type DbExecutor =
  | typeof db
  | Parameters<Parameters<typeof db.transaction>[0]>[0];

type ReferralLoginIdentity =
  | {
      kind: "oauth";
      provider: string;
      providerAccountId: string;
    }
  | {
      kind: "credentials";
      normalizedLoginId: string;
    };

function referralIdentitySecret(): string {
  const secret = process.env.REFERRAL_IDENTITY_SECRET?.trim();
  if (!secret) {
    throw new Error("REFERRAL_IDENTITY_SECRET is required");
  }
  return secret;
}

export function hashReferralLoginIdentity(identity: ReferralLoginIdentity): string {
  const message =
    identity.kind === "oauth"
      ? `oauth\0${identity.provider}\0${identity.providerAccountId}`
      : `credentials\0${identity.normalizedLoginId}`;
  return createHmac("sha256", referralIdentitySecret())
    .update(message, "utf8")
    .digest("hex");
}

async function referralIdentityHashesForUser(
  tx: DbExecutor,
  userId: string,
): Promise<string[]> {
  const [oauthRows, credentialRows] = await Promise.all([
    tx
      .select({
        provider: accounts.provider,
        providerAccountId: accounts.providerAccountId,
      })
      .from(accounts)
      .where(eq(accounts.userId, userId)),
    tx
      .select({ normalizedLoginId: passwordCredentials.normalizedLoginId })
      .from(passwordCredentials)
      .where(eq(passwordCredentials.userId, userId)),
  ]);

  const hashes = [
    ...oauthRows.map((row) =>
      hashReferralLoginIdentity({
        kind: "oauth" as const,
        provider: row.provider,
        providerAccountId: row.providerAccountId,
      }),
    ),
    ...credentialRows.map((row) =>
      hashReferralLoginIdentity({
        kind: "credentials" as const,
        normalizedLoginId: row.normalizedLoginId,
      }),
    ),
  ];
  return [...new Set(hashes)].sort();
}

export async function reserveReferralIdentityClaims(
  tx: DbExecutor,
  userId: string,
): Promise<boolean> {
  const identityHashes = await referralIdentityHashesForUser(tx, userId);
  if (identityHashes.length === 0) return false;

  const inserted = await tx
    .insert(referralRewardIdentities)
    .values(identityHashes.map((identityHash) => ({ identityHash })))
    .onConflictDoNothing()
    .returning({ identityHash: referralRewardIdentities.identityHash });
  if (inserted.length === identityHashes.length) return true;

  if (inserted.length > 0) {
    await tx.delete(referralRewardIdentities).where(
      inArray(
        referralRewardIdentities.identityHash,
        inserted.map((row) => row.identityHash),
      ),
    );
  }
  return false;
}

// 화면 안내용 조회. 추천 기록(referral_conversions)은 없는데 원장에는 남은 계정
// (탈퇴 후 재가입, 또는 예전에 추천인 탈퇴로 기록이 함께 지워진 계정)은 등록이 항상
// 거절되므로, 등록 폼 대신 안내를 보여 주기 위해 쓴다. 비밀키가 없는 개발 환경에서는
// 원장을 대조할 수 없어 선점되지 않은 것으로 본다(실제 등록은 여전히 실패 폐쇄).
export async function hasReferralIdentityClaim(
  tx: DbExecutor,
  userId: string,
): Promise<boolean> {
  if (!process.env.REFERRAL_IDENTITY_SECRET?.trim()) return false;
  const identityHashes = await referralIdentityHashesForUser(tx, userId);
  if (identityHashes.length === 0) return false;
  const claimed = await tx
    .select({ identityHash: referralRewardIdentities.identityHash })
    .from(referralRewardIdentities)
    .where(inArray(referralRewardIdentities.identityHash, identityHashes));
  return claimed.length > 0;
}

export async function backfillReferralIdentityClaims(
  tx: DbExecutor,
  userId: string,
): Promise<void> {
  const identityHashes = await referralIdentityHashesForUser(tx, userId);
  if (identityHashes.length === 0) return;
  await tx
    .insert(referralRewardIdentities)
    .values(identityHashes.map((identityHash) => ({ identityHash })))
    .onConflictDoNothing()
    .returning({ identityHash: referralRewardIdentities.identityHash });
}
