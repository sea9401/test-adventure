// 주간 콘텐츠(길드 토벌전, 아레나, 숙련의 탑, 생활 축제)의 모험 주화.
// 콘텐츠마다 참여 보상 두 단계(최소 기준 200, 꾸준히 하면 250)와 순위 보너스가 있고 둘은 따로 더해진다.
// 주차는 모두 월요일 0시(한국 시간)에 바뀐다.

export const WEEKLY_COIN_CONTENTS = ["raid", "arena", "tower", "festival"] as const;
export type WeeklyCoinContent = (typeof WEEKLY_COIN_CONTENTS)[number];

/** 참여 보상 기준. 첫 값을 넘으면 200, 둘째 값을 넘으면 250이다. */
export const WEEKLY_PARTICIPATION_GOALS: Record<
  WeeklyCoinContent,
  readonly [number, number]
> = {
  /** 이번 주 공격 횟수. */
  raid: [1, 5],
  /** 이번 주 랭크전 판수. */
  arena: [5, 20],
  /** 이번 주 최고층. */
  tower: [10, 50],
  /** 이번 주 납품 횟수. */
  festival: [1, 10],
};

export const WEEKLY_PARTICIPATION_COINS = [200, 250] as const;
export const WEEKLY_PARTICIPATION_MAX =
  WEEKLY_COIN_CONTENTS.length * WEEKLY_PARTICIPATION_COINS[1];

export function weeklyParticipationCoins(
  content: WeeklyCoinContent,
  value: number,
): 0 | 200 | 250 {
  const [first, second] = WEEKLY_PARTICIPATION_GOALS[content];
  if (value >= second) return 250;
  return value >= first ? 200 : 0;
}

type RankTier = { maxRank: number; coins: number };

const INDIVIDUAL_RANK_BONUS: readonly RankTier[] = [
  { maxRank: 1, coins: 250 },
  { maxRank: 3, coins: 150 },
  { maxRank: 10, coins: 100 },
];

/** 순위 구간은 각 콘텐츠가 이미 쓰는 구간을 따른다. 토벌전은 길드 순위이고 참여한 길드원 각자가 받는다. */
export const WEEKLY_RANK_BONUS: Record<WeeklyCoinContent, readonly RankTier[]> = {
  raid: [
    { maxRank: 1, coins: 150 },
    { maxRank: 3, coins: 100 },
    { maxRank: 10, coins: 50 },
  ],
  arena: INDIVIDUAL_RANK_BONUS,
  tower: INDIVIDUAL_RANK_BONUS,
  festival: [...INDIVIDUAL_RANK_BONUS, { maxRank: 30, coins: 50 }],
};

export function weeklyRankBonus(
  content: WeeklyCoinContent,
  rank: number | null,
): number {
  if (rank === null || !Number.isFinite(rank) || rank < 1) return 0;
  return (
    WEEKLY_RANK_BONUS[content].find((tier) => rank <= tier.maxRank)?.coins ?? 0
  );
}

/**
 * 이번 주 진행. value 는 콘텐츠별 참여 기준의 값, rank 는 지금 순위(없으면 null).
 * ticks 는 숙련의 탑만 쓴다: 그 주 최고층을 깬 가장 짧은 전투 시간(없으면 null).
 */
export type WeeklyCoinProgress = Record<
  WeeklyCoinContent,
  { value: number; rank: number | null; ticks?: number | null }
>;

export const EMPTY_WEEKLY_COIN_PROGRESS: WeeklyCoinProgress = {
  raid: { value: 0, rank: null },
  arena: { value: 0, rank: null },
  tower: { value: 0, rank: null },
  festival: { value: 0, rank: null },
};

export type WeeklyParticipationGrant = {
  content: WeeklyCoinContent;
  tier: 1 | 2;
  coins: number;
};

/** 장부 사건 키에 쓰는 단계 이름. `${content}:p${tier}`. */
export function weeklyParticipationKey(
  content: WeeklyCoinContent,
  tier: 1 | 2,
): string {
  return `${content}:p${tier}`;
}

/** 채운 참여 단계 가운데 아직 받지 않은 것. granted 는 이미 받은 단계의 키다. */
export function pendingWeeklyParticipation(
  progress: WeeklyCoinProgress,
  granted: ReadonlySet<string>,
): WeeklyParticipationGrant[] {
  const pending: WeeklyParticipationGrant[] = [];
  for (const content of WEEKLY_COIN_CONTENTS) {
    const coins = weeklyParticipationCoins(content, progress[content].value);
    if (coins >= 200 && !granted.has(weeklyParticipationKey(content, 1))) {
      pending.push({ content, tier: 1, coins: WEEKLY_PARTICIPATION_COINS[0] });
    }
    if (coins >= 250 && !granted.has(weeklyParticipationKey(content, 2))) {
      pending.push({
        content,
        tier: 2,
        coins: WEEKLY_PARTICIPATION_COINS[1] - WEEKLY_PARTICIPATION_COINS[0],
      });
    }
  }
  return pending;
}

const CONTENT_TEXT: Record<
  WeeklyCoinContent,
  {
    title: string;
    /** 진행 문구. */
    status: (value: number) => string;
    /** 순위 문구. */
    rank: (rank: number) => string;
    /** 기준 단위("회", "판", "층"). */
    unit: string;
    /** 첫 단계를 채운 뒤 둘째 단계까지 남은 양의 문구. */
    more: (left: number, goal: number) => string;
  }
> = {
  raid: {
    title: "길드 토벌전",
    status: (value) => `공격 ${value}회`,
    rank: (rank) => `길드 ${rank}위`,
    unit: "회",
    more: (left) => `${left}회 더 공격하면 +50`,
  },
  arena: {
    title: "아레나",
    status: (value) => `랭크전 ${value}판`,
    rank: (rank) => `${rank}위`,
    unit: "판",
    more: (left) => `${left}판 더 하면 +50`,
  },
  tower: {
    title: "숙련의 탑",
    status: (value) => `이번 주 최고 ${value}층`,
    rank: (rank) => `${rank}위`,
    unit: "층",
    more: (_left, goal) => `${goal}층에 오르면 +50`,
  },
  festival: {
    title: "생활 축제",
    status: (value) => `납품 ${value}회`,
    rank: (rank) => `${rank}위`,
    unit: "회",
    more: (left) => `${left}회 더 납품하면 +50`,
  },
};

export type WeeklyCoinEarnRow = {
  id: WeeklyCoinContent;
  title: string;
  /** 이번 주 진행과 지금 순위. */
  status: string;
  /** 지금까지 채운 참여 보상(0, 200, 250). */
  coins: 0 | 200 | 250;
  /** 다음에 할 일. */
  state: string;
  done: boolean;
};

/** 주화 얻는 곳 탭의 콘텐츠 줄. */
export function weeklyCoinEarnRows(progress: WeeklyCoinProgress): WeeklyCoinEarnRow[] {
  return WEEKLY_COIN_CONTENTS.map((content) => {
    const text = CONTENT_TEXT[content];
    const { value, rank, ticks } = progress[content];
    const [first, second] = WEEKLY_PARTICIPATION_GOALS[content];
    const coins = weeklyParticipationCoins(content, value);
    const state =
      coins === 250
        ? "참여 보상 다 채움"
        : coins === 200
          ? text.more(second - value, second)
          : `${first}${text.unit}에 200, ${second}${text.unit}에 250`;
    return {
      id: content,
      title: text.title,
      status: [
        text.status(value),
        ...(rank !== null && rank > 0 ? [text.rank(rank)] : []),
        ...(content === "tower" && ticks != null
          ? [`전투 ${ticks.toLocaleString("ko-KR")}틱`]
          : []),
      ].join(" · "),
      coins,
      state,
      done: coins === 250,
    };
  });
}

/** 주화 얻는 곳 탭의 자료(서버가 만든다). */
export type WeeklyCoinEarnView = {
  weekId: string;
  /** 이번 주에 게임 안에서 번 주화(참여 보상, 순위 보너스, 패스). */
  earnedThisWeek: number;
  /** 이번 주에 채운 참여 보상의 합(최대 1,000). */
  participation: number;
  /** 이번 주에 패스 단계 보상으로 받은 주화. */
  passCoinsThisWeek: number;
  /** 이번 주 월요일 정산으로 들어온 지난주 순위 보너스. */
  lastWeekRankBonus: number;
  rows: WeeklyCoinEarnRow[];
};
