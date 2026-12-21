import "server-only";
import { and, count, eq, gt } from "drizzle-orm";
import { db } from "@/db";
import { marketplaceInbox } from "@/db/schema";
import { chuseokAttacks, chuseokEvents, chuseokParticipants } from "@/db/chuseokSchema";
import {
  SANTA_RAID_ENDS_AT,
  SANTA_RAID_EVENT_ID,
  SANTA_RAID_SACKS_PER_KILL,
  SANTA_RAID_STARTS_AT,
  santaRaidAttacksRemaining,
  santaRaidMaxHp,
  santaRaidPhase,
  santaRaidSacksEarned,
  type SantaRaidAttackResult,
  type SantaRaidState,
} from "@/adventure/data/v2/santaRaid";
import { SANTA_GIFT_SACK_ITEM_ID } from "@/adventure/data/v2/santaGiftSack";
import { applyGuildRaidDamage } from "@/adventure/data/v2/guildRaid";
import { isProfileComplete } from "@/adventure/profile/profileValue";
import { kstDayKey } from "@/lib/kst";
import { simulateSantaRaidBattle } from "./guildRaidBattle";
import { inboxValues } from "./inboxPayload";
import { lockSaveForUpdate, readSave, type DbExecutor } from "./savesKv";

// 2026 크리스마스 가짜 산타 토벌. 추석 복주머니가 쓰던 표 세 개(chuseok_events·participants·attacks)를
// 행 번호만 달리해 그대로 쓴다. 일정은 표가 아니라 코드 상수로 판정한다.

type Event = typeof chuseokEvents.$inferSelect;
export type SantaRaidError = {
  ok: false;
  error: "event_pending" | "event_ended" | "no_character" | "daily_limit" | "bad_request_id";
};

const eventWhere = eq(chuseokEvents.id, SANTA_RAID_EVENT_ID);
const participantWhere = (userId: string) =>
  and(eq(chuseokParticipants.eventId, SANTA_RAID_EVENT_ID), eq(chuseokParticipants.userId, userId));
const attackWhere = (userId: string, requestId: string) =>
  and(
    eq(chuseokAttacks.eventId, SANTA_RAID_EVENT_ID),
    eq(chuseokAttacks.userId, userId),
    eq(chuseokAttacks.requestId, requestId),
  );
const attackersWhere = and(
  eq(chuseokParticipants.eventId, SANTA_RAID_EVENT_ID),
  gt(chuseokParticipants.attackCount, 0),
);

export function validSantaRaidRequestId(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9-]{8,64}$/.test(value);
}

function sackMail(userId: string, message: string, sacks: number) {
  return inboxValues({
    userId,
    message,
    payload: {
      kind: "admin_gift",
      gold: 0,
      materials: [],
      items: [],
      staminaPotions: 0,
      museunCoins: 0,
      cashItems: [{ itemId: SANTA_GIFT_SACK_ITEM_ID, count: sacks }],
      adventureSupportDays: 0,
    },
  });
}

function stageRange(from: number, to: number): string {
  return from === to ? `${from}단계` : `${from}~${to}단계`;
}

export function createSantaRaidService({
  database = db,
  now = Date.now,
  simulate = simulateSantaRaidBattle,
}: {
  database?: typeof db;
  now?: () => number;
  simulate?: typeof simulateSantaRaidBattle;
} = {}) {
  async function ensureEvent(): Promise<Event> {
    const [existing] = await database.select().from(chuseokEvents).where(eventWhere);
    if (existing) return existing;
    await database
      .insert(chuseokEvents)
      .values({
        id: SANTA_RAID_EVENT_ID,
        startsAt: new Date(SANTA_RAID_STARTS_AT),
        endsAt: new Date(SANTA_RAID_ENDS_AT),
        stage: 1,
        hp: santaRaidMaxHp(1),
        maxHp: santaRaidMaxHp(1),
      })
      .onConflictDoNothing();
    const [event] = await database.select().from(chuseokEvents).where(eventWhere);
    if (!event) throw new Error("santa raid event missing");
    return event;
  }

  function gate(): SantaRaidError | null {
    const phase = santaRaidPhase(now());
    if (phase === "active") return null;
    return { ok: false, error: phase === "pending" ? "event_pending" : "event_ended" };
  }

  async function participant(tx: DbExecutor, userId: string) {
    await tx
      .insert(chuseokParticipants)
      .values({ eventId: SANTA_RAID_EVENT_ID, userId })
      .onConflictDoNothing();
    const [row] = await tx.select().from(chuseokParticipants).where(participantWhere(userId)).for("update");
    if (!row) throw new Error("santa raid participant missing");
    return row;
  }

  async function characterExists(tx: DbExecutor, userId: string) {
    // 잠금 순서: 캐릭터 → 이벤트·참여 기록. 같은 사람의 공격을 첫 요청부터 한 줄로 세운다.
    const character = await lockSaveForUpdate(tx, userId, "character.v2", null);
    const profile = await readSave(tx, userId, "character-profile.v2", null);
    return character != null && isProfileComplete(profile);
  }

  async function read(userId: string): Promise<SantaRaidState> {
    const at = now();
    const phase = santaRaidPhase(at);
    // 시작 전에는 행을 만들지 않는다. 열리기 전에 체력표를 고쳐도 옛 값이 남지 않는다.
    const event = phase === "pending" ? null : await ensureEvent();
    const [mine] = event
      ? await database.select().from(chuseokParticipants).where(participantWhere(userId))
      : [];
    const [total] = event
      ? await database.select({ count: count() }).from(chuseokParticipants).where(attackersWhere)
      : [];
    const stage = event?.stage ?? 1;
    return {
      ok: true,
      startsAt: SANTA_RAID_STARTS_AT,
      endsAt: SANTA_RAID_ENDS_AT,
      phase,
      raid: {
        stage,
        hp: event?.hp ?? santaRaidMaxHp(1),
        maxHp: event?.maxHp ?? santaRaidMaxHp(1),
        myDamage: mine?.damage ?? 0,
        attacksRemaining: santaRaidAttacksRemaining(mine?.dayKey ?? "", mine?.dailyAttackCount ?? 0, at),
        participantCount: total?.count ?? 0,
        sacksEarned: santaRaidSacksEarned(stage, (mine?.attackCount ?? 0) > 0),
      },
    };
  }

  async function attack(userId: string, requestId: string): Promise<SantaRaidAttackResult | SantaRaidError> {
    if (!validSantaRaidRequestId(requestId)) return { ok: false, error: "bad_request_id" };
    const early = gate();
    if (early?.error === "event_pending") return early;
    await ensureEvent();
    return database.transaction(async (tx) => {
      if (!(await characterExists(tx, userId))) return { ok: false, error: "no_character" };
      const [existing] = await tx.select().from(chuseokAttacks).where(attackWhere(userId, requestId));
      if (existing) return existing.result as SantaRaidAttackResult;
      const denied = gate();
      if (denied) return denied;
      const mine = await participant(tx, userId);
      if (santaRaidAttacksRemaining(mine.dayKey, mine.dailyAttackCount, now()) <= 0) {
        return { ok: false, error: "daily_limit" };
      }
      const battle = await simulate({ tx, userId });
      if (!battle) return { ok: false, error: "no_character" };
      // 참여 기록 삽입이 이벤트 행에 외래키 KEY SHARE 잠금을 건다. NO KEY UPDATE로 체력 갱신만
      // 한 줄로 세우면 동시에 처음 참여하는 사람들과 교착하지 않는다.
      const [progress] = await tx.select().from(chuseokEvents).where(eventWhere).for("no key update");
      if (!progress) throw new Error("santa raid event missing");
      // 전투 계산과 잠금 대기 사이에 종료 시각이 지났으면 반영하지 않는다.
      const closed = gate();
      if (closed) return closed;
      const committedDay = kstDayKey(new Date(now()));
      const committedUsed = mine.dayKey === committedDay ? mine.dailyAttackCount : 0;
      const applied = applyGuildRaidDamage(progress, battle.damageDealt, santaRaidMaxHp);
      await tx
        .update(chuseokParticipants)
        .set({
          damage: mine.damage + battle.damageDealt,
          attackCount: mine.attackCount + 1,
          dayKey: committedDay,
          dailyAttackCount: committedUsed + 1,
        })
        .where(participantWhere(userId));
      await tx
        .update(chuseokEvents)
        .set({ stage: applied.stage, hp: applied.hp, maxHp: applied.maxHp })
        .where(eventWhere);

      let sacksGranted = 0;
      if (mine.attackCount === 0 && progress.stage > 1) {
        // 처음 참여하면 그전에 처치된 단계 몫을 한꺼번에 준다. 참여 기록·우편·요청 기록이 같이
        // 반영되므로 재시도나 동시 첫 공격으로 두 번 받지 못한다.
        const sacks = (progress.stage - 1) * SANTA_RAID_SACKS_PER_KILL;
        sacksGranted += sacks;
        await tx.insert(marketplaceInbox).values(
          sackMail(
            userId,
            `가짜 산타 ${stageRange(1, progress.stage - 1)} 처치 보상(참여 전 몫): 산타의 선물 주머니 ${sacks}개`,
            sacks,
          ),
        );
      }
      if (applied.stagesCleared > 0) {
        // 받는 사람의 저장은 잠그지 않는다. 우편은 각자 받을 때 반영된다.
        const recipients = await tx
          .select({ userId: chuseokParticipants.userId })
          .from(chuseokParticipants)
          .where(attackersWhere);
        const sacks = applied.stagesCleared * SANTA_RAID_SACKS_PER_KILL;
        sacksGranted += sacks;
        const message = `가짜 산타 ${stageRange(progress.stage, applied.stage - 1)} 처치 보상: 산타의 선물 주머니 ${sacks}개`;
        for (let offset = 0; offset < recipients.length; offset += 500) {
          await tx.insert(marketplaceInbox).values(
            recipients
              .slice(offset, offset + 500)
              .map(({ userId: recipientId }) => sackMail(recipientId, message, sacks)),
          );
        }
      }
      const result: SantaRaidAttackResult = {
        ok: true,
        damageDealt: battle.damageDealt,
        stagesCleared: applied.stagesCleared,
        sacksGranted,
        stage: applied.stage,
        hp: applied.hp,
        maxHp: applied.maxHp,
        replay: battle.replay,
      };
      await tx.insert(chuseokAttacks).values({
        eventId: SANTA_RAID_EVENT_ID,
        userId,
        requestId,
        result: result as unknown as Record<string, unknown>,
      });
      return result;
    });
  }

  return { read, attack };
}

export const santaRaidService = createSantaRaidService();
