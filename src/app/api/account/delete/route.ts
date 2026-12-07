import { eq, sql } from "drizzle-orm";
import { after } from "next/server";
import { signOut } from "@/auth";
import { normalizeProfileImageUserId } from "@/adventure/profile/avatars";
import { db } from "@/db";
import { cookingFirstDiscoveries } from "@/db/cookingSchema";
import {
  feedbackReports,
  guildMembers,
  guilds,
  storageDeletionQueue,
  ugcReports,
  users,
} from "@/db/schema";
import { ensureOriginalUser } from "@/lib/server/ensureUser";
import { getActiveAdminImpersonation } from "@/lib/server/adminImpersonation";
import { clearAffiliationInTx } from "@/lib/server/guildAffiliation";
import { requireActiveDeviceSession } from "@/lib/server/checkSession";
import { normalizeFeedbackImageObjectKey } from "@/lib/feedbackImage";
import { sendOpsAlert } from "@/lib/server/opsAlert";
import { preserveReferralBeforeUserDeletion } from "@/lib/server/referrals";
import {
  clearMarketplaceHighestBid,
  discardMarketplaceHighestBid,
} from "@/lib/server/marketplaceEscrow";
import {
  lockActiveTradeExposure,
  TradeExposureChangedError,
} from "@/lib/server/tradeSuspensionCleanup";
import type { DbExecutor } from "@/lib/server/savesKv";
import {
  processStorageDeletionQueue,
  type StorageDeletionKind,
} from "@/lib/server/storageDeletionQueue";

// POST /api/account/delete — body { confirm: string }
// 회원 탈퇴. confirm 은 본인 인게임 닉네임(gameName)과 정확히 일치해야 한다 — 오작동/오클릭 방어.
// 닉네임 미설정 상태면 "탈퇴" 로 대체.
//
// users 행을 지우면 이 유저를 참조하는 모든 FK 가 onDelete:"cascade" 라
// 게임 세이브 / 거래소 listing·우편 / 길드 멤버십 / 랭킹 / 협동 보스 기여도·로그 /
// OAuth 계정·세션 / 자동 사냥 상태가 한 번에 정리된다.
//
// 길드 마스터인 경우 길드 자체가 cascade 로 사라지므로, 트랜잭션 안에서 남는 멤버들의
// 소속 표기(character.v2.affiliation)를 먼저 "무소속" 으로 정리한다 (disband 라우트와 동일 패턴).
//
// 프로필 이미지 prefix·문의 첨부·함께 삭제되는 길드 엠블럼은 같은 트랜잭션에서 외부 저장소
// 삭제 큐에 기록한다. 커밋 뒤 즉시 R2 삭제를 시도하고, 실패분은 ops-retention 크론이 재시도한다.
//
// DB 삭제가 성공하면 같은 응답에서 Auth.js 세션 쿠키도 만료한다. 클라이언트의 후속
// signOut() 성공 여부에 계정 삭제의 완결성을 의존하지 않는다.
//
// 이 트랜잭션은 거래 기록에 얽힌 다른 계정의 users 행까지 잠근다. 그래서 오래 걸리면
// 그 계정들의 요청이 전부 멈춘다(2026-12-07: 한 탈퇴가 30초씩 17번 실패하며 44명을 막음).
// 두 가지로 막는다.
//   1. economy_events 는 users 외래 키가 없어 삭제 문장이 건드리지 않는다. user_id 익명화는
//      같은 트랜잭션에서 큐에 남기고, 응답을 보낸 뒤 나눠서 처리한다.
//   2. 트랜잭션의 문장 시간 제한을 짧게 걸어, 그래도 느려지면 잠금을 오래 쥐지 않고 실패한다.
const FALLBACK_PHRASE = "탈퇴";
const MAX_TRADE_EXPOSURE_ATTEMPTS = 3;
// 다른 요청의 query_timeout(15초)보다 짧아야 잠긴 계정의 요청이 오류 없이 이어진다.
const DELETE_STATEMENT_TIMEOUT_MS = 10_000;
const ECONOMY_ANONYMIZATION_KIND: StorageDeletionKind = "economy_events_user";

type StorageDeletionTarget = {
  kind: StorageDeletionKind;
  target: string;
};

async function processQueuedStorageSafely(ids: number[]) {
  if (ids.length === 0) return;
  try {
    const result = await processStorageDeletionQueue({ ids });
    if (result.failed > 0) {
      await sendOpsAlert("[ops] 회원 탈퇴 외부 파일 삭제 재시도 대기", {
        alertType: "privacy.storage_deletion_retry_pending",
        eventType: "privacy.storage_deletion.retry_pending",
        failed: result.failed,
        queueIds: ids,
      });
    }
  } catch (error) {
    console.error("account storage cleanup processing failed", error);
    await sendOpsAlert("[ops] 회원 탈퇴 외부 파일 삭제 큐 처리 실패", {
      alertType: "privacy.storage_deletion_queue_failed",
      eventType: "privacy.storage_deletion.queue_failed",
      queueIds: ids,
      error: error instanceof Error ? error.message : "unknown_error",
    });
  }
}

// 수십만 행을 고쳐 쓸 수 있어 응답을 기다리게 하지 않는다. 여기서 끝내지 못해도 큐에
// 남아 있으므로 ops-retention 크론이 이어서 처리한다.
async function anonymizeQueuedEconomyEventsSafely(ids: number[]) {
  if (ids.length === 0) return;
  try {
    const result = await processStorageDeletionQueue({ ids });
    if (result.failed > 0) {
      await sendOpsAlert("[ops] 회원 탈퇴 경제 기록 익명화 재시도 대기", {
        alertType: "privacy.economy_anonymization_retry_pending",
        eventType: "privacy.economy_anonymization.retry_pending",
        failed: result.failed,
        queueIds: ids,
      });
    }
  } catch (error) {
    console.error("account economy anonymization processing failed", error);
    await sendOpsAlert("[ops] 회원 탈퇴 경제 기록 익명화 큐 처리 실패", {
      alertType: "privacy.economy_anonymization_queue_failed",
      eventType: "privacy.economy_anonymization.queue_failed",
      queueIds: ids,
      error: error instanceof Error ? error.message : "unknown_error",
    });
  }
}

async function transactionWithBoundedExposureRetry<T>(
  callback: (tx: DbExecutor) => Promise<T>,
): Promise<T> {
  for (let attempt = 1; attempt <= MAX_TRADE_EXPOSURE_ATTEMPTS; attempt += 1) {
    try {
      return await db.transaction((tx) => callback(tx));
    } catch (error) {
      if (
        !(error instanceof TradeExposureChangedError) ||
        attempt === MAX_TRADE_EXPOSURE_ATTEMPTS
      ) {
        throw error;
      }
    }
  }
  throw new TradeExposureChangedError();
}

export async function POST(req: Request) {
  if (await getActiveAdminImpersonation()) {
    return Response.json(
      { error: "impersonation_active" },
      { status: 409 },
    );
  }
  const userId = await ensureOriginalUser();
  if (!userId) return new Response("unauthorized", { status: 401 });
  const sessionFail = await requireActiveDeviceSession(userId, req);
  if (sessionFail) return sessionFail;

  let body: { confirm?: unknown };
  try {
    body = (await req.json()) as { confirm?: unknown };
  } catch {
    return new Response("invalid json", { status: 400 });
  }
  if (typeof body.confirm !== "string") {
    return new Response("confirmation mismatch", { status: 400 });
  }

  const [user] = await db
    .select({ gameName: users.gameName })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  const expected = user?.gameName?.trim() || FALLBACK_PHRASE;
  if (body.confirm.trim() !== expected) {
    return new Response("confirmation mismatch", { status: 400 });
  }

  let queued: Array<{ id: number; kind: string }>;
  try {
    queued = await deleteAccountInTransaction(userId);
  } catch (error) {
    // 탈퇴 요청이 처리되지 못한 채 남는 일을 운영자가 모르고 지나가지 않게 한다.
    await sendOpsAlert("[ops] 회원 탈퇴 처리 실패", {
      alertType: "privacy.account_deletion_failed",
      eventType: "privacy.account_deletion.failed",
      userId,
      error: error instanceof Error ? error.message : "unknown_error",
      // drizzle 은 실패한 쿼리로 감싸서 던진다. 시간 초과 같은 실제 원인은 cause 에 있다.
      cause:
        error instanceof Error && error.cause instanceof Error
          ? error.cause.message
          : undefined,
    });
    throw error;
  }

  await processQueuedStorageSafely(
    queued
      .filter((row) => row.kind !== ECONOMY_ANONYMIZATION_KIND)
      .map((row) => row.id),
  );
  const economyQueueIds = queued
    .filter((row) => row.kind === ECONOMY_ANONYMIZATION_KIND)
    .map((row) => row.id);
  if (economyQueueIds.length > 0) {
    after(() => anonymizeQueuedEconomyEventsSafely(economyQueueIds));
  }
  await signOut({ redirect: false });

  return Response.json({ ok: true });
}

function deleteAccountInTransaction(
  userId: string,
): Promise<Array<{ id: number; kind: string }>> {
  return transactionWithBoundedExposureRetry(async (tx) => {
    await tx.execute(
      sql.raw(`set local statement_timeout = ${DELETE_STATEMENT_TIMEOUT_MS}`),
    );
    const now = new Date();
    // Account deletion is an allowed escape path. It acquires the same full
    // participant/user and asset lock set as sanctions, but never treats a
    // suspension status as a reason to reject deletion.
    const exposure = await lockActiveTradeExposure(tx, userId, now, {
      // Closed listings still hold seller/bidder/buyer FKs. Include them in
      // the same users-before-listings lock set so ON DELETE actions cannot
      // form cross-account listing cycles or break the highest-bid pair.
      includeHistoricalReferences: true,
    });
    for (const listing of exposure.listings) {
      if (listing.status === "active" && listing.sellerId === userId) {
        await clearMarketplaceHighestBid(
          tx,
          listing,
          now,
          "account_delete",
        );
      } else if (listing.highestBidderId === userId) {
        await discardMarketplaceHighestBid(tx, listing);
      }
    }

    const [membership] = await tx
      .select({ guildId: guildMembers.guildId, role: guildMembers.role })
      .from(guildMembers)
      .where(eq(guildMembers.userId, userId))
      .limit(1);
    if (membership?.role === "master") {
      const members = await tx
        .select({ userId: guildMembers.userId })
        .from(guildMembers)
        .where(eq(guildMembers.guildId, membership.guildId));
      for (const m of members) {
        if (m.userId !== userId) await clearAffiliationInTx(tx, m.userId);
      }
    }

    const deletionTargets: StorageDeletionTarget[] = [];
    const profileUserId = normalizeProfileImageUserId(userId);
    if (profileUserId) {
      deletionTargets.push({ kind: "profile_user", target: profileUserId });
    }
    // membership role 이 어긋났거나 이미 해산 툼스톤 상태여도 master_id cascade 로
    // 사라지는 길드는 빠짐없이 prefix 삭제 대상으로 잡는다.
    const ownedGuilds = await tx
      .select({ id: guilds.id })
      .from(guilds)
      .where(eq(guilds.masterId, userId));
    for (const guild of ownedGuilds) {
      deletionTargets.push({ kind: "guild", target: String(guild.id) });
    }
    const feedbackImages = await tx
      .select({ imageKey: feedbackReports.imageKey })
      .from(feedbackReports)
      .where(eq(feedbackReports.userId, userId));
    for (const row of feedbackImages) {
      const imageKey = normalizeFeedbackImageObjectKey(row.imageKey);
      if (imageKey) {
        deletionTargets.push({ kind: "feedback_image", target: imageKey });
      }
    }

    deletionTargets.push({ kind: ECONOMY_ANONYMIZATION_KIND, target: userId });
    const queued = await tx
      .insert(storageDeletionQueue)
      .values(deletionTargets)
      .onConflictDoNothing()
      .returning({
        id: storageDeletionQueue.id,
        kind: storageDeletionQueue.kind,
      });
    // 안전 신고는 운영 감사 기간 동안 보존하되 탈퇴자 식별값과 표시 이름은 익명화한다.
    await tx
      .update(ugcReports)
      .set({ reporterName: "탈퇴한 사용자", updatedAt: new Date() })
      .where(eq(ugcReports.reporterUserId, userId));
    await tx
      .update(ugcReports)
      .set({ targetName: "탈퇴한 사용자", updatedAt: new Date() })
      .where(eq(ugcReports.targetUserId, userId));
    // 최초 발견 기록은 남겨 재판정을 막고, 공개 목록의 발견자 이름만 익명화한다.
    await tx
      .update(cookingFirstDiscoveries)
      .set({ actorName: "탈퇴한 사용자" })
      .where(eq(cookingFirstDiscoveries.userId, userId));
    await preserveReferralBeforeUserDeletion(tx, userId);
    await tx.delete(users).where(eq(users.id, userId));
    return queued;
  });
}
