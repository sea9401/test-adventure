import { sql, type SQL } from "drizzle-orm";
import { getAdminEmailsList } from "@/lib/server/isAdmin";
import { isStoredAvatarId, type Avatar } from "@/adventure/profile/avatars";

// 관리자 계정을 랭킹에서 제외하는 SQL 필터. ADMIN_EMAILS 가 비어 있으면 빈 fragment.
// 호출처는 stats CTE 의 WHERE 절에 그대로 합성한다.
export function excludeAdminEmails(): SQL {
  const emails = getAdminEmailsList();
  if (emails.length === 0) return sql``;
  const list = sql.join(
    emails.map((e) => sql`${e}`),
    sql`, `,
  );
  return sql`AND LOWER(u.email) NOT IN (${list})`;
}


export type RankRow = {
  userId: string;
  name: string;
  avatar: Avatar;
  level: number;
  /** 총 직업 숙련도 = 모든 직군 cumLevel 합(재전직 후에도 유지). level 탭 정렬·표시. */
  cumLevel: number;
  /** 파라곤 레벨 = 적립 EXP 로 획득한 총 포인트(0~150). 만렙 미만은 0. level 탭 표시·정렬용. */
  paragonLevel: number;
  fame: number;
  /** 캐릭터 화면과 같은 derivePowerScore 합성 전투력. */
  combatPower: number;
  /** 농사·벌목·채광·낚시·요리 레벨 합계(각 100 상한). */
  lifeMastery: number;
  /** lifeMastery 한정 — 거장 등급 합계. 생활 숙련도가 같을 때 순위를 가른다. */
  lifeGrandGrade?: number;
  /** 직업 해금 + 장비 등록 + 어보 발견 수 / 전체 수집 가능 수. */
  codexCollected: number;
  codexTotal: number;
  /** 새 숙련의 탑(mastery-tower.v1) 역대 최고층. */
  masteryTowerFloor: number;
  /** explorationGrade 한정 — 미개척지 탐사 등급. */
  explorationGrade?: number;
  /** stormDeep·sanctuaryDeep 한정 — 그 던전에서 실전으로 완주한 가장 높은 심층 단계. */
  deepStage?: number;
  /** 영구 업적에서 획득한 자동 합산 점수와 달성 개수. */
  achievementScore?: number;
  achievementCompleted?: number;
  /** towerWeek 한정 — 이번 주 최고층. 다른 metric 에서는 0. */
  weekHighest: number;
  /** towerChallenge 한정 — 도전 모드 영구 최고층. 다른 metric 에서는 0. */
  challengeHighest: number;
  rank: number;
};

export const EMPTY_NEW_METRICS = {
  lifeMastery: 0,
  codexCollected: 0,
  codexTotal: 0,
  masteryTowerFloor: 0,
  achievementScore: 0,
  achievementCompleted: 0,
} as const;

export function rankingAvatar(raw: unknown): Avatar {
  if (raw === "male") return "male1";
  if (raw === "female") return "female1";
  return isStoredAvatarId(raw) ? raw : "male1";
}
