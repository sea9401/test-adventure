// 트로피 그림 — 트로피가 속한 묶음마다 상징 하나를 둔다. 등급은 메달 테두리 색이 나타낸다.
//   그림 파일은 `public/images/trophy/<상징>.webp`이고 파일명이 아래 키와 같다.
//   업적은 같은 기록을 쌓는 단계 묶음(`QuestDef.chain`)마다, 도감 숙련은 분류마다 하나씩이다.
//   이 파일은 업적 정의를 불러오지 않는다. 화면 번들에 업적 전체가 딸려 오지 않게 하기 위해서다.

export const TROPHY_SYMBOLS = [
  "battles",
  "species",
  "boss",
  "frontier",
  "job-mastery",
  "rebirth",
  "transcend",
  "unique",
  "equipment-codex",
  "enhance",
  "enchant",
  "arena",
  "promotion",
  "harvest",
  "farming-level",
  "farm-delivery",
  "farm-token",
  "logging",
  "woodcutting-level",
  "mining",
  "mining-level",
  "byproduct",
  "material",
  "processing",
  "great-success",
  "tool-tier",
  "crafting",
  "craft-discovery",
  "furniture",
  "hidden-pattern",
  "pattern-mastery",
  "life-request",
  "field-record",
  "fishing",
  "fishing-level",
  "fish-codex",
  "cooking-level",
  "dishes",
  "dish-delivery",
  "masterpiece",
  "secret-recipe",
  "tower",
  "mastery-equipment",
  "mastery-fish",
  "mastery-monster",
  "mastery-cooking",
  "mastery-life",
  "mastery-job",
  "mastery-overall",
  "research",
] as const;

export type TrophySymbol = (typeof TROPHY_SYMBOLS)[number];

/** 업적 단계 묶음(`QuestDef.chain`) → 상징. 새 묶음에 등급을 붙이면 여기에도 한 줄을 더한다. */
const ACHIEVEMENT_CHAIN_SYMBOL: Readonly<Record<string, TrophySymbol>> = {
  "combat:누적 전투": "battles",
  "combat:서로 다른 몬스터 처치": "species",
  "combat:협동 보스 종류 토벌": "boss",
  "frontier:hunting-stage": "frontier",
  "growth_achievement:총 직업 숙련도": "job-mastery",
  "growth_achievement:전투직 재전직": "rebirth",
  "growth_achievement:tier": "transcend",
  "equipment:유니크 장비 누적 획득": "unique",
  "equipment:장비 도감 등록": "equipment-codex",
  "equipment:장비 최고 강화 +": "enhance",
  "equipment:마법부여에 쓴 골드": "enchant",
  "arena_social:투기장 승리": "arena",
  "promotion:홍보 합류 인원": "promotion",
  "farming:작물 수확": "harvest",
  "farming:농사 레벨": "farming-level",
  "farming:납품 완료": "farm-delivery",
  "farming:농장 증표 획득": "farm-token",
  "woodcutting:벌목 성공": "logging",
  "woodcutting:벌목 레벨": "woodcutting-level",
  "mining:채광 성공": "mining",
  "mining:채광 레벨": "mining-level",
  "mining:부산물 발견": "byproduct",
  "life_processing:가공 재료 발견": "material",
  "life_processing:재료 가공": "processing",
  "life_processing:가공 대성공": "great-success",
  "life_processing:생활 도구 단계": "tool-tier",
  "life_processing:생활 제작": "crafting",
  "life_processing:생활 제작품 발견": "craft-discovery",
  "life_processing:제작 가구 발견": "furniture",
  "life_processing:숨겨진 도안 발견": "hidden-pattern",
  "life_processing:도안 숙련": "pattern-mastery",
  "life_processing:생활 의뢰 납품": "life-request",
  "life_field_records:현장 기록": "field-record",
  "fishing:물고기 낚기": "fishing",
  "fishing:낚시 레벨": "fishing-level",
  "fishing:어종 도감 등록": "fish-codex",
  "cooking:요리 레벨": "cooking-level",
  "cooking:요리 완성": "dishes",
  "cooking:요리 조건 납품 완료": "dish-delivery",
  "cooking:걸작 요리 완성": "masterpiece",
  "cooking:숨은 레시피 연구 성공": "secret-recipe",
  "challenge:숙련의 탑 최고 층": "tower",
};

/** 도감 숙련 트로피 id(`mastery:<분류>`) → 상징. */
const CODEX_TROPHY_SYMBOL: Readonly<Record<string, TrophySymbol>> = {
  "mastery:equipment": "mastery-equipment",
  "mastery:fish": "mastery-fish",
  "mastery:monster": "mastery-monster",
  "mastery:cooking": "mastery-cooking",
  "mastery:life": "mastery-life",
  "mastery:job": "mastery-job",
  "mastery:overall": "mastery-overall",
};

/** 업적 트로피의 상징. 묶음이 없거나 아직 그림을 정하지 않은 묶음이면 null(화면은 기본 컵 아이콘). */
export function trophySymbolForChain(chain: string | null | undefined): TrophySymbol | null {
  return (chain && ACHIEVEMENT_CHAIN_SYMBOL[chain]) || null;
}

/** 도감 숙련·월간 연구 트로피의 상징. 업적 id는 null을 돌려준다. */
export function trophySymbolForCodexTrophy(trophyId: string): TrophySymbol | null {
  if (trophyId.startsWith("research:")) return "research";
  return CODEX_TROPHY_SYMBOL[trophyId] ?? null;
}

export function isTrophySymbol(value: unknown): value is TrophySymbol {
  return typeof value === "string" && (TROPHY_SYMBOLS as readonly string[]).includes(value);
}

export const TROPHY_SYMBOL_CHAINS: readonly string[] = Object.keys(ACHIEVEMENT_CHAIN_SYMBOL);
