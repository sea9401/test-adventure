// 비결: 스킬 하나의 규칙을 바꾸는 파밍 아이템. 종류표와 상수만 둔다.
//   설계 docs/superpowers/specs/2026-12-10-skill-secrets-design.md 3~5절.
//   수치는 시작값이며 측정 단계에서 확정한다. 종류 ID는 저장에 남으므로 바꾸지 않는다.
import type { UnexploredPoolId } from "./unexploredMonsterPools";
import type { V2SkillId } from "./v2Skills";

export const SKILL_SECRET_GRADES = ["low", "mid", "high", "apex"] as const;
export type SkillSecretGrade = (typeof SKILL_SECRET_GRADES)[number];

export const SKILL_SECRET_GRADE_LABEL: Record<SkillSecretGrade, string> = {
  low: "하급",
  mid: "중급",
  high: "상급",
  apex: "극의",
};

export const SKILL_SECRET_SLOT_COUNT = 3;
/** 비결 탐색 노드를 찍은 무리의 특화 몬스터를 이길 때마다 굴리는 확률. */
export const SKILL_SECRET_DROP_CHANCE = 1 / 1500;
export const SKILL_SECRET_GRADE_WEIGHTS: Record<SkillSecretGrade, number> = {
  low: 7600,
  mid: 2000,
  high: 400,
  apex: 3,
};
/** 합성 성공 확률. 키는 재료 등급이다. */
export const SKILL_SECRET_MERGE_SUCCESS: Record<
  Exclude<SkillSecretGrade, "apex">,
  number
> = {
  low: 0.2,
  mid: 0.05,
  high: 0.01,
};
export const SKILL_SECRET_DISMANTLE_FRAGMENTS: Record<SkillSecretGrade, number> = {
  low: 1,
  mid: 5,
  high: 80,
  apex: 400,
};
export const SKILL_SECRET_CRAFT_FRAGMENTS: Record<SkillSecretGrade, number> = {
  low: 40,
  mid: 150,
  high: 220,
  apex: 8000,
};
/** 합성·제작 1회 비용. */
export const SKILL_SECRET_ACTION_GOLD = 1_000_000;
export const SKILL_SECRET_ACTION_MATERIAL = 10;
export const SKILL_SECRET_ITEM_CAP = 500;

export const SKILL_SECRET_KIND_IDS = [
  "gyeolsa",
  "cheolong",
  "ganpa",
  "bungnak",
  "jaerim",
  "heungeum",
  "geobyeom",
  "hwaheun",
  "janbul",
  "yeongnin",
  "sayeon",
  "heobo",
  "ohaeng",
  "ssangtan",
  "eungchuk",
  "gyeolbak",
  "cheonyang",
  "seongno",
  "yeonroe",
  "bangjeon",
  "gwajeon",
  "bunyeong",
  "wolyeong",
  "jamyeong",
  "samchim",
  "baldok",
  "dokryu",
  "yeolsang",
  "tamsik",
  "hyeolhyang",
  "binswae",
  "donggyeol",
  "yeongok",
  "ambyeok",
  "budong",
  "ilseom",
] as const;
export type SkillSecretKindId = (typeof SKILL_SECRET_KIND_IDS)[number];

type Range = readonly [number, number];

export type SkillSecretKind = {
  id: SkillSecretKindId;
  poolId: UnexploredPoolId;
  skillId: V2SkillId;
  name: string;
  /** 정의 = 스킬 값을 바꾼다, 판정 = 전투 중 새로 판정한다. 설명용 구분이다. */
  mode: "definition" | "judgement";
  ranges: Record<SkillSecretGrade, Range>;
  step: 1 | 0.1;
  /** 수치가 낮을수록 좋은 종류(천양). */
  lowerIsBetter?: true;
  effectText: (value: number) => string;
};

function kind(
  id: SkillSecretKindId,
  poolId: UnexploredPoolId,
  skillId: V2SkillId,
  name: string,
  mode: SkillSecretKind["mode"],
  ranges: readonly [Range, Range, Range, Range],
  effectText: (value: string) => string,
  options: { step?: 0.1; lowerIsBetter?: true } = {},
): SkillSecretKind {
  const step = options.step ?? 1;
  return {
    id,
    poolId,
    skillId,
    name,
    mode,
    ranges: { low: ranges[0], mid: ranges[1], high: ranges[2], apex: ranges[3] },
    step,
    ...(options.lowerIsBetter ? { lowerIsBetter: true as const } : {}),
    effectText: (value) => effectText(formatSkillSecretValue(value, step)),
  };
}

export function formatSkillSecretValue(value: number, step: 1 | 0.1 = 1): string {
  return step === 1 ? String(Math.round(value)) : (Math.round(value * 10) / 10).toFixed(1);
}

const one = (value: number): Range => [value, value];

export const SKILL_SECRET_KINDS: readonly SkillSecretKind[] = [
  // 철갑 군단 · 방패와 관통
  kind("gyeolsa", "iron_legion", "v2c_ruinblade_limitstrike", "결사", "definition",
    [one(45), one(50), [55, 58], [63, 66]],
    (n) => `극한일격의 검 두 개를 얻는 체력 기준이 ${n}% 이하가 됩니다.`),
  kind("cheolong", "iron_legion", "v2c_ironknight_guard", "철옹", "definition",
    [[20, 21], [22, 23], [25, 26], [28, 30]],
    (n) => `철벽 태세가 직접 공격을 4번 막고, 막을 때마다 피해를 ${n}% 줄입니다.`),
  kind("ganpa", "iron_legion", "v2c_veteran_armorinsight", "간파", "judgement",
    [one(3), one(4), [5, 6], [7, 8]],
    (n) => `갑주 간파 I이 마법 공격에도 걸려 적 마법 방어를 ${n}% 낮춥니다.`),
  // 마력 방벽체 · 비전과 결계
  kind("bungnak", "mana_barrier", "v2c_archmage_collapse", "붕락", "definition",
    [[13, 14], [15, 16], [17, 18], [20, 22]],
    (n) => `비전 붕괴가 행동 지연을 걸지 않고 관통이 ${n}%가 됩니다.`),
  kind("jaerim", "mana_barrier", "v2c_lawguardian_inviolable", "재림", "judgement",
    [[30, 34], [40, 44], [50, 55], [65, 70]],
    (n) => `만법불침이 전투당 두 번 발동하고, 두 번째 보호막과 피해 저항은 ${n}%입니다.`),
  kind("heungeum", "mana_barrier", "v2c_shaman_omen3", "흉음", "judgement",
    [one(1), one(2), one(3), [4, 5]],
    (n) => `흉조의 마법취약 중첩이 중독·화상·출혈 피해에도 중첩당 ${n}% 걸립니다.`),
  // 재생 군체 · 화염
  kind("geobyeom", "regenerating_swarm", "v2c_firemage_inferno", "겁염", "definition",
    [[65, 70], [75, 80], [85, 90], [100, 110]],
    (n) => `홍련술의 연소가 2중첩까지 쌓이고 중첩당 피해는 ${n}%입니다.`),
  kind("hwaheun", "regenerating_swarm", "v2c_pyromancer_brand", "화흔", "definition",
    [[16, 17], [18, 19], [20, 22], [24, 26]],
    (n) => `홍염의 낙인의 지속 피해 취약이 5행동 동안 ${n}%로 걸립니다.`),
  kind("janbul", "regenerating_swarm", "v2c_infernomancer_collapse", "잔불", "definition",
    [[40, 45], [55, 60], [70, 75], [90, 100]],
    (n) => `겁화 붕괴가 겁화의 심장 없이도 연소를 겁니다. 연소 피해는 ${n}%입니다.`),
  // 붉은 광전대 · 무투
  kind("yeongnin", "red_berserkers", "v2c_celestialdragon_combo", "역린", "definition",
    [one(2), one(3), [6, 7], [13, 15]],
    (n) => `천룡난무가 행동 지연을 걸지 않고 다섯째 타 피해가 ${n}% 늘어납니다.`),
  kind("sayeon", "red_berserkers", "v2c_celestialdragon_breath", "사연", "definition",
    [[24, 25], [26, 28], [29, 31], [34, 36]],
    (n) => `천룡의 호흡이 셋째 적중마다 터지고 폭발 피해는 ${n}%입니다.`),
  kind("heobo", "red_berserkers", "v2c_dragonfist_footwork", "허보", "judgement",
    [[6, 8], [10, 12], [14, 16], [20, 24]],
    (n) => `무극보법을 장착하면 회피에 성공한 뒤 다음 물리 스킬 피해가 ${n}% 늘어납니다.`),
  // 수정 포격대 · 원소와 바람
  kind("ohaeng", "crystal_artillery", "v2c_elementallord_surge", "오행", "definition",
    [[80, 82], [84, 86], [88, 90], [93, 95]],
    (n) => `오원소 폭주의 개벽이 요구 주문 하나가 빠져도 발동하고 개벽 피해는 ${n}%입니다.`),
  kind("ssangtan", "crystal_artillery", "v2c_mage_boltcast", "쌍탄", "definition",
    [[52, 53], [54, 55], [56, 58], [60, 63]],
    (n) => `마력탄을 두 번 쏘고 타마다 피해는 ${n}%입니다.`),
  kind("eungchuk", "crystal_artillery", "v2c_stormbringer_burst", "응축", "definition",
    [[22, 23], one(24), one(25), [26, 27]],
    (n) => `템페스트 버스트가 중첩당 가속을 주지 않고 중첩당 피해가 ${n}%가 됩니다.`),
  // 정밀 사냥단 · 궁술
  kind("gyeolbak", "precision_hunters", "v2c_archer_volley", "결박", "definition",
    [one(14), [15, 16], [17, 18], [20, 21]],
    (n) => `속박 사격의 취약이 5행동 동안 ${n}%로 걸립니다.`),
  kind("cheonyang", "precision_hunters", "v2c_marksman_insight", "천양", "definition",
    [[45, 46], [40, 42], [35, 37], [28, 30]],
    (n) => `명궁의 안목이 적중도 ${n} 초과분을 공격력으로 바꿉니다.`,
    { lowerIsBetter: true }),
  kind("seongno", "precision_hunters", "v2c_heavenlybow_starpath", "성로", "judgement",
    [[8, 9], [10, 11], [12, 13], [15, 16]],
    (n) => `성도 조준의 스킬 치명타 피해 증가 대신 치명타가 아닌 스킬 타격 피해가 ${n}% 늘어납니다.`),
  // 폭주 기계 · 전격
  kind("yeonroe", "runaway_machines", "v2c_lightningmage_thunderbolt", "연뢰", "judgement",
    [[20, 25], [30, 35], [40, 45], [55, 60]],
    (n) => `천뢰격이 맞으면 ${n}% 확률로 피해 30% 낙뢰가 한 번 더 떨어집니다.`),
  kind("bangjeon", "runaway_machines", "v2c_electromancer_capacitor", "방전", "judgement",
    [[5, 6], [7, 8], [9, 10], [12, 13]],
    (n) => `축전을 장착하면 치명타가 아닌 스킬마다 전류를 얻고(최대 3), 다음 스킬 치명타 때 전류마다 치명타 피해가 ${n}% 늘어납니다.`),
  kind("gwajeon", "runaway_machines", "v2c_lightningmage_overcharge", "과전", "judgement",
    [[6, 7], one(8), one(9), [11, 12]],
    (n) => `과충전의 마법 스킬 피해 증가가 MP 50% 이상일 때만 ${n}%로 걸립니다.`),
  // 그림자 추적자 · 암살
  kind("bunyeong", "shadow_stalkers", "v2c_shadow_shadowstep", "분영", "judgement",
    [[40, 45], [50, 55], [62, 68], [80, 85]],
    (n) => `그림자 도약이 전투당 두 번 발동하고, 두 번째는 ${n}% 확률로 회피합니다.`),
  kind("wolyeong", "shadow_stalkers", "v2c_blackmoon_dominion", "월영", "judgement",
    [[6, 8], [10, 12], [14, 16], [20, 24]],
    (n) => `흑월지배를 장착하면 회피한 뒤 다음 스킬이 치명타일 때 치명타 피해가 ${n}% 늘어납니다.`),
  kind("jamyeong", "shadow_stalkers", "v2c_phantom_stealth", "잠영", "judgement",
    [one(2), one(3), one(4), [5, 6]],
    (n) => `은신을 장착하면 회피할 때마다 적 적중도를 ${n} 낮춥니다(최대 3중첩).`),
  // 맹독 군락 · 독
  kind("samchim", "venom_colony", "v2c_rogue_poison", "삼침", "judgement",
    [[25, 30], [40, 48], [60, 70], [90, 100]],
    (n) => `독침이 맞으면 ${n}% 확률로 중독을 1중첩 더 겁니다.`),
  kind("baldok", "venom_colony", "v2c_myriadvenom_mutation", "발독", "judgement",
    [[3, 5], [7, 9], [12, 14], [20, 24]],
    (n) => `만독개화가 맞으면 대상의 중독 피해 1회분을 바로 ${n}% 줍니다.`),
  kind("dokryu", "venom_colony", "v2c_abaddon_abyss", "독류", "judgement",
    [one(1), one(2), one(3), one(4)],
    (n) => `무저갱 개방이 터뜨린 뒤 중독을 ${n}중첩 더합니다.`),
  // 혈흔 망자 · 야수와 포식
  kind("yeolsang", "bloodstained_dead", "v2c_beastwarrior_reopen", "열상", "judgement",
    [[25, 30], [40, 48], [60, 70], [90, 100]],
    (n) => `상처 덧내기가 맞으면 ${n}% 확률로 출혈을 2중첩 겁니다.`),
  kind("tamsik", "bloodstained_dead", "v2c_primalpredator_primalfeast", "탐식", "definition",
    [[100, 102], [104, 106], [108, 110], [112, 116]],
    (n) => `원시 포식의 사냥 효과가 출혈 8중첩부터 걸리고 관통 효과가 ${n}%로 커집니다(가속과 회복은 그대로).`),
  kind("hyeolhyang", "bloodstained_dead", "v2c_beastkin_bloodscent", "혈향", "judgement",
    [one(0.6), one(0.8), [1.0, 1.1], [1.3, 1.5]],
    (n) => `피 냄새가 기본 공격에도 출혈 중첩당 ${n}% 걸립니다.`,
    { step: 0.1 }),
  // 혹한 군단 · 냉기
  kind("binswae", "frozen_legion", "v2c_frostmage_glacier", "빙쇄", "definition",
    [[82, 84], [86, 88], [90, 92], [96, 98]],
    (n) => `빙하진이 한기를 3중첩 걸고 피해는 ${n}%입니다.`),
  kind("donggyeol", "frozen_legion", "v2c_cryomancer_freezingpoint", "동결", "definition",
    [[68, 72], [78, 82], [90, 94], [108, 114]],
    (n) => `빙점 지배의 빙결 지연이 빠지고 빙결 피해가 ${n}%가 됩니다.`),
  kind("yeongok", "frozen_legion", "v2c_frostsovereign_eternalprison", "영옥", "judgement",
    [[5, 6], [8, 10], [12, 13], [18, 20]],
    (n) => `영겁빙옥의 한기 조건이 2중첩이 되고 빙결 중인 적에게 피해가 ${n}% 늘어납니다.`),
  // 파쇄 거수 · 대지와 일격
  kind("ambyeok", "crushing_colossi", "v2c_earthmage_tectonic", "암벽", "definition",
    [one(9), [10, 11], [12, 13], [15, 16]],
    (n) => `지각진이 행동 지연을 걸지 않고 보호막이 ${n}%가 됩니다.`),
  kind("budong", "crushing_colossi", "v2c_tectomancer_ground", "부동", "judgement",
    [[20, 21], [22, 23], one(24), [26, 27]],
    (n) => `불동의 터의 효과가 보호막이 깨진 뒤 1행동 동안 남고 효과는 ${n}%입니다.`),
  kind("ilseom", "crushing_colossi", "v2c_swordsaint_transcendence", "일섬", "judgement",
    [[10, 12], [14, 16], [19, 21], [25, 28]],
    (n) => `일검필살의 피해 증가가 두 번 때리는 물리 스킬에도 ${n}% 걸립니다.`),
];

const kindById = new Map<string, SkillSecretKind>(
  SKILL_SECRET_KINDS.map((entry) => [entry.id, entry]),
);

export function isSkillSecretKindId(value: unknown): value is SkillSecretKindId {
  return typeof value === "string" && kindById.has(value);
}

export function skillSecretKind(id: string): SkillSecretKind | undefined {
  return kindById.get(id);
}

export function skillSecretKindsForPool(poolId: UnexploredPoolId): readonly SkillSecretKind[] {
  return SKILL_SECRET_KINDS.filter((entry) => entry.poolId === poolId);
}

export function isSkillSecretGrade(value: unknown): value is SkillSecretGrade {
  return typeof value === "string" && (SKILL_SECRET_GRADES as readonly string[]).includes(value);
}

/** `삼침 비결`, 등급을 주면 `삼침 비결(극의)`. 모르는 종류는 ID를 그대로 쓴다. */
export function skillSecretDisplayName(kindId: string, grade?: SkillSecretGrade): string {
  const base = `${skillSecretKind(kindId)?.name ?? kindId} 비결`;
  return grade ? `${base}(${SKILL_SECRET_GRADE_LABEL[grade]})` : base;
}
