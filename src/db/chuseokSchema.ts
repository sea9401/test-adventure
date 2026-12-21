import { bigint, integer, jsonb, pgTable, primaryKey, text, timestamp } from "drizzle-orm/pg-core";
import { users } from "./schema";

// 2026 추석 이벤트("chuseok-2026")는 2026-10-03 종료·제거했다. 참여 기록 보존과 게임 초기화 도구
// (scripts/reset-game-progress-plan.mjs)를 위해 테이블 정의를 남겼고, 2026 크리스마스 가짜 산타 토벌
// ("xmas-santa-2026", src/lib/server/santaRaid.ts)이 같은 표를 행 번호만 달리해 다시 쓴다.
// 공격 결과의 모양은 이벤트마다 달라 표에서는 고정하지 않는다.

export const chuseokEvents = pgTable("chuseok_events", {
  id: text("id").primaryKey(),
  startsAt: timestamp("starts_at").notNull(),
  endsAt: timestamp("ends_at").notNull(),
  stage: integer("stage").notNull().default(1),
  hp: bigint("hp", { mode: "number" }).notNull().default(100_000_000),
  maxHp: bigint("max_hp", { mode: "number" }).notNull().default(100_000_000),
});

export const chuseokParticipants = pgTable("chuseok_participants", {
  eventId: text("event_id").notNull().references(() => chuseokEvents.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  attendanceDays: jsonb("attendance_days").$type<string[]>().notNull().default([]),
  damage: bigint("damage", { mode: "number" }).notNull().default(0),
  attackCount: integer("attack_count").notNull().default(0),
  dayKey: text("day_key").notNull().default(""),
  dailyAttackCount: integer("daily_attack_count").notNull().default(0),
}, (t) => [primaryKey({ columns: [t.eventId, t.userId] })]);

export const chuseokAttacks = pgTable("chuseok_attacks", {
  eventId: text("event_id").notNull().references(() => chuseokEvents.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  requestId: text("request_id").notNull(),
  result: jsonb("result").$type<Record<string, unknown>>().notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.eventId, t.userId, t.requestId] })]);
