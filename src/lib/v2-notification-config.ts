// v2 전용 알림 제약/타입 — 클라(Bell·알림 페이지)/서버 공통.
// 우편함(아이템 첨부)과 분리된 "읽고 끝" 채널 — docs/v2-war-visibility-plan.md PR-5.
// v1 클라 로컬 토스트(src/lib/notifications.ts)와는 별개 — 이쪽은 DB 영속·교차 세션.

import { formatDateTime } from "@/lib/notifications";

// GET /api/v2/notifications 가 돌려주는 최근 항목 수.
export const NOTIF_FETCH_LIMIT = 30;

// 유저당 보존 행 수 — insert 마다 초과분 trim (serverFeed 관례, cron 없음).
export const NOTIF_MAX_PER_USER = 50;

// Bell 미읽음 뱃지 폴링 주기 — 영속 chrome 폴링이라 가볍게(60s).
export const NOTIF_POLL_MS = 60_000;

// 피격(outpost_attacked) 디바운스 — 같은 수신자+거점 기준 이 간격 안엔 한 번만.
// 함락/토벌은 디바운스 없음(즉시).
export const WAR_NOTIF_DEBOUNCE_MS = 6 * 3_600_000;

// 알림 종류 — 개인이 놓치면 손해인 서버 사건. 우편함(첨부/수락 액션)과는 분리한다.
export const V2_NOTIFICATION_TYPES = [
  "outpost_attacked",
  "outpost_lost",
  "ejected",
  "title_unlocked",
  "guild_join_requested",
  "guild_join_accepted",
  "guild_join_declined",
  "guild_kicked",
  "guild_disbanded",
  "coop_defeated",
  "feedback_replied",
  "farm_ready",
  "peddler_arrived",
  "codex_research_trophy",
  "auction_won",
  "auction_unsold",
  "master_product",
  "grand_grade",
  "exploration_grade",
  "support_pass_expiring",
  "support_pass_expired",
] as const;
export type V2NotificationType = (typeof V2_NOTIFICATION_TYPES)[number];

export type AuctionWonNotificationPayload = {
  listingId: number;
  itemName: string;
  quantity: number;
  totalPrice: number;
};

export function auctionWonNotificationText(
  payload: AuctionWonNotificationPayload,
): string {
  return `${payload.itemName} ×${payload.quantity.toLocaleString("ko-KR")}을(를) ${payload.totalPrice.toLocaleString("ko-KR")}골드에 낙찰받았습니다. 물품 지급이 완료되었습니다.`;
}

// auction_unsold — 입찰 없이 끝나 판매자에게 돌아온 경매 매물.
export type AuctionUnsoldNotificationPayload = {
  listingId: number;
  itemName: string;
  quantity: number;
  /** 유찰 시 자동 인하 재등록이 켜져 있어 이 가격으로 다시 올라간 경우. */
  relistedPrice?: number;
};

export function auctionUnsoldNotificationText(
  payload: AuctionUnsoldNotificationPayload,
): string {
  const item = `${payload.itemName} ×${payload.quantity.toLocaleString("ko-KR")}`;
  if (typeof payload.relistedPrice === "number" && payload.relistedPrice > 0) {
    return `거래소에 올린 ${item}이(가) 유찰되어 ${payload.relistedPrice.toLocaleString("ko-KR")}골드로 다시 올렸습니다.`;
  }
  return `거래소에 올린 ${item}이(가) 유찰되어 돌아왔습니다.`;
}

// guild_kicked — 길드에서 추방됨. cooldownUntil = 다른 길드 가입 제한 해제 시각(epoch ms).
export type GuildKickedNotificationPayload = {
  guildId: number;
  guildName: string;
  cooldownUntil: number;
};

export function guildKickedNotificationText(
  payload: GuildKickedNotificationPayload,
): string {
  return `${payload.guildName} 길드에서 추방되었습니다. ${formatDateTime(payload.cooldownUntil)}까지 다른 길드에 가입할 수 없습니다.`;
}

// guild_disbanded — 소속 길드가 해산됨(해산한 마스터 본인 제외). 해산은 가입 제한이 없다.
export type GuildDisbandedNotificationPayload = {
  guildId: number;
  guildName: string;
};

export function guildDisbandedNotificationText(
  payload: GuildDisbandedNotificationPayload,
): string {
  return `${payload.guildName} 길드가 해산되었습니다. 바로 다른 길드에 가입할 수 있습니다.`;
}

// type 별 payload — 거점 이름은 클라에서 OUTPOST_BY_ID 해석, 라벨은 시점 스냅샷.
// master_product — 생활 전공으로 명장 산물 획득. name 은 지급 시점 스냅샷.
//   더는 새로 만들지 않는다(건의 #863: 획득은 각 생활 결과에 표시). 이미 쌓인 알림을 읽기 위해 남긴다.
export type MasterProductNotificationPayload = {
  activity: string;
  materialId: string;
  name: string;
  count: number;
};

export function masterProductNotificationText(
  payload: MasterProductNotificationPayload,
): string {
  return `명장 산물 ${payload.name} ${payload.count.toLocaleString("ko-KR")}개를 얻었습니다.`;
}

// grand_grade — 생활 전공의 거장 등급 상승. name 은 생활 이름 스냅샷.
export type GrandGradeNotificationPayload = {
  activity: string;
  name: string;
  grade: number;
};

export function grandGradeNotificationText(payload: GrandGradeNotificationPayload): string {
  return `${payload.name} 거장 ${payload.grade.toLocaleString("ko-KR")}등급에 올랐습니다.`;
}

// exploration_grade — 미개척지 탐사 등급 상승. pointsGained 는 이번에 함께 받은 탐사 포인트 수.
export type ExplorationGradeNotificationPayload = {
  grade: number;
  pointsGained: number;
};

export function explorationGradeNotificationText(
  payload: ExplorationGradeNotificationPayload,
): string {
  const grade = `미개척지 탐사 ${Number(payload.grade).toLocaleString("ko-KR")}등급에 올랐습니다.`;
  return Number(payload.pointsGained) > 0
    ? `${grade} 탐사 포인트 ${Number(payload.pointsGained).toLocaleString("ko-KR")}개를 받았습니다.`
    : grade;
}

// peddler_arrived — 도착했고 아직 확인하지 않은 행상 수레를 한 건으로 묶은 동적 알림.
export type PeddlerArrivedNotificationPayload = {
  arrivedCount: number;
};

export function peddlerArrivedNotificationText(
  payload: PeddlerArrivedNotificationPayload,
): string {
  return `행상 수레 ${payload.arrivedCount.toLocaleString("ko-KR")}대가 돌아왔습니다.`;
}

export type V2NotificationPayload =
  // support_pass_expiring · support_pass_expired — 월간 모험 지원권이 곧 끝나거나 끝났음.
  | import("@/adventure/v2/supportPassNotice").SupportPassNotificationPayload
  | AuctionWonNotificationPayload
  | AuctionUnsoldNotificationPayload
  | MasterProductNotificationPayload
  | GrandGradeNotificationPayload
  | ExplorationGradeNotificationPayload
  | PeddlerArrivedNotificationPayload
  | GuildKickedNotificationPayload
  | GuildDisbandedNotificationPayload
  // outpost_attacked — 내(길드) 거점 성벽 피격. fortHp = 타격 후 잔량.
  | {
      outpostId: string;
      fortHp: number;
      fortMaxHp: number;
      attackerLabel?: string | null;
    }
  // outpost_lost — 함락(attackerLabel) 또는 NPC 정기공격에 점령 풀림(byNpc).
  | { outpostId: string; byNpc?: boolean; attackerLabel?: string | null }
  // ejected — 침입 중이던 거점에서 토벌당함. gold = 총 압류 골드(보유 전액+은행 일부),
  //   exiledTo = 추방된 중립 자유도시 id(클라에서 OUTPOST_BY_ID 해석).
  | {
      outpostId: string;
      byName: string;
      gold?: number;
      heldGold?: number;
      bankGold?: number;
      exiledTo?: string;
    }
  // title_unlocked — 칭호 획득. titleName 은 지급 시점 스냅샷(히든 칭호도 알림에 표시).
  | {
      titleId: string;
      titleName: string;
      hidden?: boolean;
    }
  // guild_join_requested — 가입 신청 도착. 길드 관리자에게 발송.
  | {
      guildId: number;
      guildName: string;
      requestId: number;
      applicantUserId: string;
      applicantName: string;
    }
  // guild_join_accepted / guild_join_declined — 내 가입 신청 처리 결과.
  | {
      guildId: number;
      guildName: string;
    }
  // coop_defeated — 내가 기여한 협동 보스가 처치되어 보상 수령 가능.
  | {
      sessionId: string;
      kindId: string;
      bossName: string;
    }
  // feedback_replied — 내 건의에 관리자 답변이 새로 등록되거나 변경됨.
  | {
      feedbackId: number;
    }
  // farm_ready — 현재 수확할 수 있고 아직 확인하지 않은 밭을 한 건으로 묶은 동적 알림.
  | {
      readyCount: number;
    }
  | {
      seasonId: string;
      themeName: string;
      tier: import("@/adventure/data/v2/codexMasteryTrophies").CodexMasteryTrophyTier;
      finalRank: number;
      score: number;
    };

// 클라/서버가 주고받는 한 항목.
export type V2NotificationEntry = {
  id: number;
  type: V2NotificationType;
  payload: V2NotificationPayload;
  readAt: number | null; // epoch ms, null = 미읽음
  createdAt: number; // epoch ms
};

/** 상단 종의 미리보기는 아직 확인하지 않은 항목만 보여준다. */
export function unreadV2Notifications(
  entries: readonly V2NotificationEntry[],
): V2NotificationEntry[] {
  return entries.filter((entry) => entry.readAt === null);
}

/** 알림 센터가 읽은 알림을 남겨 두는 시간. */
export const READ_NOTIFICATION_KEEP_MS = 24 * 60 * 60 * 1000;

/** 알림 센터의 목록. 하나를 처리하고 돌아와도 나머지가 보이도록 방금 읽은 알림도 남긴다. */
export function listedV2Notifications(
  entries: readonly V2NotificationEntry[],
  now: number,
): V2NotificationEntry[] {
  return entries.filter(
    (entry) => entry.readAt === null || now - entry.readAt < READ_NOTIFICATION_KEEP_MS,
  );
}
