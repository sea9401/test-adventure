// 2026 크리스마스 가짜 산타 토벌. 추석 복주머니(2026-09)와 같은 구조로, 모든 모험가가 같은 체력을
// 깎고 한 번 처치할 때마다 참여자 전원이 산타의 선물 주머니를 받는다. 이벤트가 끝나면 이 파일과
// 서버·화면 코드를 지운다. 주머니 정의(santaGiftSack.ts)는 남긴다.
import { kstDayKey } from "@/lib/kst";
import type { Monster } from "@/adventure/data/monsters/types";
import type { ReplayPayload } from "./replayPayload";

/** chuseok_events 표의 행 번호. 추석 기록("chuseok-2026")과 섞이지 않게 따로 쓴다. */
export const SANTA_RAID_EVENT_ID = "xmas-santa-2026";
export const SANTA_RAID_STARTS_AT = Date.parse("2026-12-22T00:00:00+09:00");
/** 1월 3일 밤까지 공격할 수 있다. */
export const SANTA_RAID_ENDS_AT = Date.parse("2027-01-04T00:00:00+09:00");
export const SANTA_RAID_DAILY_ATTACKS = 3;
/** 한 번 처치할 때마다 참여자 한 사람이 받는 선물 주머니 수. */
export const SANTA_RAID_SACKS_PER_KILL = 1;
export const FAKE_SANTA_IMAGE = "/images/monster/v2/fake-santa.webp";

export type SantaRaidPhase = "pending" | "active" | "ended";

export function santaRaidPhase(now: number): SantaRaidPhase {
  if (now < SANTA_RAID_STARTS_AT) return "pending";
  return now < SANTA_RAID_ENDS_AT ? "active" : "ended";
}

const HP_UNIT = 100_000_000;
// 체력 근거(2026-12-22, scripts/sim-santa-raid-hp.ts): 7일 안에 접속한 191명이 모두 하루 3회 치면
// 지금 착용 그대로 175억, 저장한 프리셋 중 가장 센 구성으로 315억. 프리셋에 없는 토벌 구성을 쓰는
// 상위권을 실제 토벌전 기록으로 보정하면 하루 330억~540억이다. 처음 일정(12-24 저녁 시작, 공격할 수 있는
// 날 11일)의 누적 3,300억~5,500억 가운데 값에서 12번쯤 처치되도록 잡았다(2,500억이면 9번, 8,000억이면 17번).
// 운영자 결정으로 시작을 12-22로 당겨 13일이 됐고, 같은 가정에서 13번쯤이다.
/** 1단계 체력(억). 첫날 저녁에 바로 잡히도록 낮게 둔다. */
export const SANTA_RAID_FIRST_STAGE_HP_EOK = 50;
/** 단계마다 늘어나는 체력(억). */
export const SANTA_RAID_STAGE_STEP_HP_EOK = 50;

/** 단계별 체력. 1단계부터 같은 폭으로 늘어난다. */
export function santaRaidMaxHp(stage: number): number {
  const index = Math.max(1, Math.floor(Number(stage) || 1));
  return (SANTA_RAID_FIRST_STAGE_HP_EOK + (index - 1) * SANTA_RAID_STAGE_STEP_HP_EOK) * HP_UNIT;
}

/** 때려도 아프지 않은 허수아비 보스. 공격 한 번은 전투 시간 상한까지 이어진다. */
export const FAKE_SANTA: Monster = {
  name: "가짜 산타",
  tags: [],
  hp: santaRaidMaxHp(1),
  image: FAKE_SANTA_IMAGE,
  atk: 1,
  def: 10,
  magicDef: 10,
  spd: 1,
  exp: 0,
};

/** 한 번이라도 공격한 사람이 지금까지 받은 주머니 수(참여 전에 처치된 단계 포함). */
export function santaRaidSacksEarned(stage: number, hasAttacked: boolean): number {
  if (!hasAttacked) return 0;
  return Math.max(0, Math.floor(stage) - 1) * SANTA_RAID_SACKS_PER_KILL;
}

export function santaRaidAttacksRemaining(
  dayKey: string,
  dailyAttackCount: number,
  now: number,
): number {
  const used = dayKey === kstDayKey(new Date(now)) ? dailyAttackCount : 0;
  return Math.max(0, SANTA_RAID_DAILY_ATTACKS - used);
}

export type SantaRaidState = {
  ok: true;
  startsAt: number;
  endsAt: number;
  phase: SantaRaidPhase;
  raid: {
    stage: number;
    hp: number;
    maxHp: number;
    myDamage: number;
    attacksRemaining: number;
    participantCount: number;
    /** 내가 지금까지 우편으로 받은 선물 주머니 수. */
    sacksEarned: number;
  };
};

export type SantaRaidAttackResult = {
  ok: true;
  damageDealt: number;
  stagesCleared: number;
  /** 이번 공격으로 내 우편함에 들어온 선물 주머니 수(첫 참여의 지난 단계 몫 포함). */
  sacksGranted: number;
  stage: number;
  hp: number;
  maxHp: number;
  replay: ReplayPayload;
};
