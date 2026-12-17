import type { V2SkillDefinition, V2SkillEffect } from "./v2Skills";

// 변이자 신규 세 갈래 1~6차 스킬 39종.
// 설계: docs/superpowers/specs/2026-12-18-mutant-three-lines-design.md
// 피해 계수는 차수 보정 전 원시값이다. 규칙 수치는 mutantLine 선언 하나에만 적는다.

export type MutantLineSkillId =
  | "v2c_alraune_sporesow" | "v2c_alraune_petalblade" | "v2c_alraune_photosynthesis"
  | "v2c_vinemancer_vinewhip" | "v2c_vinemancer_deeproot"
  | "v2c_thornmancer_thornshower" | "v2c_thornmancer_piercingthorn"
  | "v2c_bloommancer_earlybloom" | "v2c_bloommancer_springbreeze"
  | "v2c_flowerlord_petalrain" | "v2c_flowerlord_fragrance"
  | "v2c_sacredtree_millenniumbloom" | "v2c_sacredtree_heartwood"
  | "v2c_insectkin_mandible" | "v2c_insectkin_shedhusk" | "v2c_insectkin_hardhusk"
  | "v2c_beetlewarrior_shellrush" | "v2c_beetlewarrior_thickshell"
  | "v2c_molter_tenderslash" | "v2c_molter_keenflesh"
  | "v2c_mantisblade_scythearm" | "v2c_mantisblade_compoundeye"
  | "v2c_insectking_kingstrike" | "v2c_insectking_regrowth"
  | "v2c_imago_emergence" | "v2c_imago_ascension"
  | "v2c_symbiote_pincer" | "v2c_symbiote_awaken" | "v2c_symbiote_instinct"
  | "v2c_twinborn_twinclaw" | "v2c_twinborn_sharedpulse"
  | "v2c_aberranthunter_grasp" | "v2c_aberranthunter_hungrymate"
  | "v2c_fusionwarrior_fusionblow" | "v2c_fusionwarrior_quickpulse"
  | "v2c_abysshost_embrace" | "v2c_abysshost_layeredlife"
  | "v2c_perfectsymbiote_union" | "v2c_perfectsymbiote_onebody";

type LineStat = "spi" | "dex" | "luk";
const hit = (scaling: LineStat, statCoef: number, baseFlat: number): V2SkillEffect => ({
  kind: "damage", statCoef, baseFlat, scaling,
});

type Active = Pick<V2SkillDefinition, "name" | "description" | "mpCost" | "effects" | "detail"> &
  Partial<V2SkillDefinition>;
type Passive = Pick<V2SkillDefinition, "name" | "description" | "passive" | "detail"> &
  Partial<V2SkillDefinition>;

const active = (
  id: MutantLineSkillId, stat: LineStat, tier: 1 | 2 | 3, def: Active,
): V2SkillDefinition => ({
  id, stat: stat === "spi" ? "int" : stat, tier, category: "attack", cooldown: 0, procChance: tier === 1 ? 40 : 35, ...def,
});
const passive = (
  id: MutantLineSkillId, stat: LineStat | "vit", tier: 1 | 2 | 3, def: Passive,
): V2SkillDefinition => ({
  id, stat: stat === "spi" ? "int" : stat, tier, category: "passive", mpCost: 0, cooldown: 0, effects: [], ...def,
});

type LinePattern = NonNullable<V2SkillDefinition["defaultPattern"]>;
const atLeast = (resource: "spores" | "molt" | "bond", value: number): LinePattern => ({
  priority: 500, condition: { kind: "self_resource", resource, op: "atLeast", value },
});
const atMost = (resource: "spores" | "molt", value: number): LinePattern => ({
  priority: 450, condition: { kind: "self_resource", resource, op: "atMost", value },
});

export const MUTANT_LINE_SKILLS: Record<MutantLineSkillId, V2SkillDefinition> = {
  // ═══ 알라우네 계보: 홀씨를 심고 한꺼번에 터뜨린다 ═══
  v2c_alraune_sporesow: active("v2c_alraune_sporesow", "spi", 1, {
    name: "홀씨 뿌리기", description: "꽃가루에 홀씨를 섞어 적의 몸에 심는다.", mpCost: 28, tempo: "control",
    effects: [hit("spi", 0.35, 70)],
    mutantLine: { plantSpores: 2 },
    defaultPattern: atMost("spores", 4),
    detail: {
      mechanics: ["명중하면 적에게 홀씨 2개를 심는다. 처음 심은 뒤 내가 세 번 더 행동하면 모두 한꺼번에 터진다. 이 폭발을 만개라고 한다."],
      synergies: ["만개 피해는 홀씨 위력을 모두 더한 뒤 마법 방어력을 한 번만 빼므로 방어가 높은 적에게 강하다."],
      limitations: ["이미 홀씨가 있으면 더 심어도 만개까지 남은 행동은 그대로다."],
    },
  }),
  v2c_alraune_petalblade: active("v2c_alraune_petalblade", "spi", 1, {
    name: "꽃잎 칼날", description: "날 선 꽃잎을 흩날려 홀씨가 붙은 자리를 벤다.", mpCost: 32,
    effects: [hit("spi", 0.55, 95)],
    mutantLine: { damagePctPerSpore: 6 },
    detail: {
      mechanics: ["시전하기 전에 적에게 붙어 있던 홀씨 1개당 이 공격의 피해가 6% 늘어난다. 홀씨는 사라지지 않는다."],
    },
  }),
  v2c_alraune_photosynthesis: passive("v2c_alraune_photosynthesis", "spi", 1, {
    name: "광합성", description: "터진 홀씨가 남긴 빛을 빨아들여 몸을 회복한다.", passive: {},
    mutantLine: { bloomHealMaxHpPctPerSpore: 2 },
    detail: { mechanics: ["만개할 때 터진 홀씨 1개당 최대 HP의 2%를 회복한다. 즉시 만개에도 적용된다."] },
  }),
  v2c_vinemancer_vinewhip: active("v2c_vinemancer_vinewhip", "spi", 2, {
    name: "덩굴 채찍", description: "덩굴로 적을 후려쳐 손발을 묶고 홀씨를 옮긴다.", mpCost: 34, tempo: "control",
    effects: [hit("spi", 0.5, 110), { kind: "enemyDamageDown", pct: 8, turns: 2 }],
    mutantLine: { plantSpores: 2 },
    defaultPattern: atMost("spores", 4),
    detail: {
      mechanics: ["명중하면 홀씨 2개를 심고, 적이 두 번 행동하는 동안 주는 피해를 8% 줄인다."],
      synergies: ["홀씨 뿌리기와 번갈아 쓰면 한 번의 만개에 더 많은 홀씨를 모을 수 있다."],
    },
  }),
  v2c_vinemancer_deeproot: passive("v2c_vinemancer_deeproot", "spi", 2, {
    name: "깊은 뿌리", description: "깊이 내린 뿌리가 더 많은 홀씨를 붙들어 둔다.", passive: { statPct: { spi: 12 } },
    mutantLine: { sporeCapBonus: 2 },
    detail: {
      mechanics: ["정신이 12% 증가하고, 적에게 붙일 수 있는 홀씨 최대치가 2 늘어난다."],
    },
  }),
  v2c_thornmancer_thornshower: active("v2c_thornmancer_thornshower", "spi", 3, {
    name: "가시 세례", description: "홀씨마다 가시를 돋워 적을 안팎에서 찌른다.", mpCost: 46,
    effects: [hit("spi", 0.85, 170)],
    mutantLine: { damagePctPerSpore: 7 },
    detail: {
      mechanics: ["시전하기 전에 적에게 붙어 있던 홀씨 1개당 이 공격의 피해가 7% 늘어난다. 홀씨는 사라지지 않는다."],
      synergies: ["홀씨가 많이 쌓인 만개 직전에 가장 강하다."],
    },
  }),
  v2c_thornmancer_piercingthorn: passive("v2c_thornmancer_piercingthorn", "spi", 3, {
    name: "파고드는 가시", description: "터지는 홀씨에 가시를 섞어 보호막 안쪽까지 파고든다.", passive: { statPct: { spi: 12 } },
    mutantLine: { bloomMagicDefPiercePct: 20 },
    detail: { mechanics: ["정신이 12% 증가하고, 만개가 대상 마법 방어력의 20%를 무시한다."] },
  }),
  v2c_bloommancer_earlybloom: active("v2c_bloommancer_earlybloom", "spi", 3, {
    name: "때 이른 만개", description: "아직 여물지 않은 홀씨까지 한 번에 꽃피운다.", mpCost: 50, tempo: "payoff",
    effects: [hit("spi", 0.7, 140)],
    mutantLine: { detonate: { bloomDamagePct: 50 } },
    defaultPattern: atLeast("spores", 4),
    detail: {
      mechanics: ["명중하면 남은 행동을 기다리지 않고 홀씨를 모두 터뜨리며, 그 만개의 피해가 50% 늘어난다."],
      synergies: ["기본 전투 패턴은 홀씨가 4개 이상일 때 이 스킬을 먼저 사용한다."],
      limitations: ["홀씨가 없으면 직접 피해만 준다."],
    },
  }),
  v2c_bloommancer_springbreeze: passive("v2c_bloommancer_springbreeze", "spi", 3, {
    name: "봄바람", description: "꽃이 활짝 피어나는 순간의 바람을 타고 움직인다.", passive: { statPct: { int: 12 } },
    mutantLine: { bloomHaste: { minSpores: 4, pct: 20 } },
    detail: { mechanics: ["지능이 12% 증가하고, 홀씨가 4개 이상 터진 만개 뒤에는 다음 행동이 20% 빨라진다."] },
  }),
  v2c_flowerlord_petalrain: active("v2c_flowerlord_petalrain", "spi", 3, {
    name: "꽃비", description: "하늘 가득 꽃잎을 내려 적을 홀씨로 뒤덮는다.", mpCost: 54, tempo: "control",
    effects: [hit("spi", 1.0, 190)],
    mutantLine: { plantSpores: 3 },
    defaultPattern: atMost("spores", 4),
    detail: {
      mechanics: ["명중하면 홀씨 3개를 심는다."],
      synergies: ["깊은 뿌리로 홀씨 최대치를 올려 두면 한 번의 만개가 훨씬 커진다."],
    },
  }),
  v2c_flowerlord_fragrance: passive("v2c_flowerlord_fragrance", "spi", 3, {
    name: "군주의 향기", description: "꽃이 진 자리에도 향기가 남아 다음 꽃을 부른다.",
    passive: { statPct: { spi: 12 }, maxHpPct: 12 },
    mutantLine: { sporesRetained: 2 },
    detail: {
      mechanics: ["정신과 최대 HP가 12% 증가한다. 만개한 뒤에도 홀씨 2개가 남아 곧바로 다음 만개를 준비한다."],
      limitations: ["남는 홀씨는 터진 홀씨 수를 넘지 않는다."],
    },
  }),
  v2c_sacredtree_millenniumbloom: active("v2c_sacredtree_millenniumbloom", "spi", 3, {
    name: "천년의 개화", description: "천 년을 기다린 나무가 단 한 번 꽃을 피운다.", mpCost: 60, tempo: "payoff",
    effects: [hit("spi", 1.3, 260)],
    mutantLine: { detonate: { bloomDamagePct: 80, healMaxHpPctPerSpore: 2 } },
    defaultPattern: atLeast("spores", 5),
    detail: {
      mechanics: ["명중하면 홀씨를 모두 즉시 터뜨리고 그 만개의 피해가 80% 늘어난다. 터진 홀씨 1개당 최대 HP의 2%를 회복한다."],
      synergies: ["기본 전투 패턴은 홀씨가 5개 이상일 때 이 스킬을 먼저 사용한다."],
      limitations: ["홀씨가 없으면 직접 피해만 준다."],
    },
  }),
  v2c_sacredtree_heartwood: passive("v2c_sacredtree_heartwood", "spi", 3, {
    name: "신목의 심장", description: "나무의 심장이 뛰며 모든 꽃에 생기를 불어넣는다.",
    passive: { statPct: { spi: 24, int: 18 }, maxHpPct: 16 },
    mutantLine: { bloomDamagePct: 30 },
    detail: { mechanics: ["정신이 24%, 지능이 18%, 최대 HP가 16% 증가하고 만개 피해가 30% 늘어난다."] },
  }),

  // ═══ 충인 계보: 허물을 벗을수록 빨라지고 날카로워진다 ═══
  v2c_insectkin_mandible: active("v2c_insectkin_mandible", "dex", 1, {
    name: "턱 물기", description: "단단한 턱으로 재빠르게 물어뜯는다.", mpCost: 28,
    effects: [hit("dex", 0.5, 110)],
    detail: { mechanics: ["민첩에 비례해 피해를 준다."] },
  }),
  v2c_insectkin_shedhusk: active("v2c_insectkin_shedhusk", "dex", 1, {
    name: "허물 벗기", description: "묵은 허물을 찢고 튀어나오며 적을 할퀸다.", mpCost: 34,
    effects: [hit("dex", 0.4, 95)],
    mutantLine: { shed: { damagePct: 30, hastePct: 15 } },
    defaultPattern: atMost("molt", 2),
    detail: {
      mechanics: ["남은 허물이 있으면 피해가 30% 늘고 다음 행동이 15% 빨라진다. 명중하면 허물 1겹을 벗어 탈피가 1 오른다."],
      synergies: ["맞기를 기다리지 않고 탈피를 앞당길 수 있다."],
      limitations: ["단단한 허물을 장착해야 허물이 생긴다. 허물이 없으면 기본 피해만 준다."],
    },
  }),
  v2c_insectkin_hardhusk: passive("v2c_insectkin_hardhusk", "dex", 1, {
    name: "단단한 허물", description: "온몸을 감싼 세 겹의 허물이 공격을 대신 받아 낸다.", passive: {},
    mutantLine: { husk: true, huskReductionPctPerLayer: 4, moltSpeedPct: 2 },
    detail: {
      mechanics: [
        "허물 3겹을 두르고 전투를 시작한다. 허물 1겹마다 받는 직접 피해가 4% 줄어든다.",
        "적의 직접 공격에 맞을 때마다 허물 1겹이 벗겨지고 탈피가 1 오른다. 탈피 1회마다 속도가 2% 오른다(최대 3회).",
      ],
      limitations: ["완전히 피한 공격은 허물을 벗기지 않는다."],
    },
  }),
  v2c_beetlewarrior_shellrush: active("v2c_beetlewarrior_shellrush", "dex", 2, {
    name: "갑각 들이받기", description: "겹겹의 갑각을 앞세워 온몸으로 들이받는다.", mpCost: 34,
    effects: [hit("dex", 0.9, 200)],
    mutantLine: { damagePctPerHusk: 15 },
    detail: {
      mechanics: ["시전하기 전에 남아 있던 허물 1겹당 피해가 15% 늘어난다. 허물은 벗겨지지 않는다."],
      synergies: ["허물이 온전한 전투 초반에 가장 강하다."],
    },
  }),
  v2c_beetlewarrior_thickshell: passive("v2c_beetlewarrior_thickshell", "vit", 2, {
    name: "두꺼운 갑각", description: "허물이 갑각처럼 두꺼워져 충격을 흘려 낸다.", passive: { statPct: { vit: 12 } },
    mutantLine: { huskReductionPctPerLayer: 3 },
    detail: {
      mechanics: ["활력이 12% 증가하고, 허물 1겹마다 줄어드는 받는 직접 피해가 3% 더 커진다."],
      limitations: ["단단한 허물을 함께 장착해야 허물이 생긴다."],
    },
  }),
  v2c_molter_tenderslash: active("v2c_molter_tenderslash", "dex", 3, {
    name: "속살 베기", description: "새로 돋은 가벼운 몸으로 파고들어 벤다.", mpCost: 46,
    effects: [hit("dex", 0.85, 190)],
    mutantLine: { damagePctPerMolt: 8 },
    detail: {
      mechanics: ["탈피 1회당 피해가 8% 늘어난다."],
      synergies: ["허물을 모두 벗은 뒤에는 피해가 24% 늘어난 상태로 계속 쓸 수 있다."],
    },
  }),
  v2c_molter_keenflesh: passive("v2c_molter_keenflesh", "dex", 3, {
    name: "날 선 속살", description: "허물 아래 숨겨 둔 날이 드러난다.", passive: { statPct: { dex: 12 } },
    mutantLine: { moltPhysicalSkillPct: 2 },
    detail: {
      mechanics: ["민첩이 12% 증가하고, 탈피 1회마다 직접 물리 스킬 피해가 2% 늘어난다."],
      limitations: ["단단한 허물을 함께 장착해야 탈피가 쌓인다."],
    },
  }),
  v2c_mantisblade_scythearm: active("v2c_mantisblade_scythearm", "dex", 3, {
    name: "낫 앞발", description: "접어 둔 앞발을 펼쳐 낫처럼 두 번 벤다.", mpCost: 50,
    effects: [hit("dex", 0.45, 100), hit("dex", 0.45, 100)],
    mutantLine: { fullMolt: { piercePct: 10 } },
    detail: {
      mechanics: ["두 번 공격한다. 탈피가 3이면 방어 관통이 10%p 증가한다."],
      limitations: ["관통은 시전하기 전의 탈피로 정해진다."],
    },
  }),
  v2c_mantisblade_compoundeye: passive("v2c_mantisblade_compoundeye", "dex", 3, {
    name: "겹눈", description: "수천 개의 눈으로 움직임을 앞서 읽는다.", passive: { statPct: { dex: 12 } },
    mutantLine: { moltSpeedPct: 2 },
    detail: {
      mechanics: ["민첩이 12% 증가하고, 탈피 1회마다 오르는 속도가 2% 더 커진다."],
      limitations: ["단단한 허물을 함께 장착해야 탈피가 쌓인다."],
    },
  }),
  v2c_insectking_kingstrike: active("v2c_insectking_kingstrike", "dex", 3, {
    name: "충왕의 일격", description: "무리를 거느린 왕의 위엄으로 적을 꿰뚫고 생기를 빼앗는다.", mpCost: 54,
    effects: [hit("dex", 1.3, 260)],
    mutantLine: { shed: { damagePct: 25 }, fullMolt: { actualDamageHealPct: 3 } },
    detail: {
      mechanics: ["남은 허물이 있으면 피해가 25% 늘고, 명중하면 허물 1겹을 벗는다. 탈피가 3이면 실제로 준 피해의 3%만큼 HP를 회복한다."],
      synergies: ["되살아나는 허물로 자란 허물을 바로 피해로 바꿀 수 있다."],
    },
  }),
  v2c_insectking_regrowth: passive("v2c_insectking_regrowth", "vit", 3, {
    name: "되살아나는 허물", description: "벗겨진 자리마다 새 허물이 자라난다.",
    passive: { statPct: { vit: 12 }, maxHpPct: 12 },
    mutantLine: { huskRegenActions: 5 },
    detail: {
      mechanics: ["활력과 최대 HP가 12% 증가한다. 내가 다섯 번 행동할 때마다 허물 1겹이 다시 자란다."],
      synergies: ["다시 자란 허물은 쌓아 둔 탈피를 줄이지 않으므로 방어와 속도를 함께 가질 수 있다."],
      limitations: ["허물은 3겹을 넘지 않으며 단단한 허물을 함께 장착해야 한다."],
    },
  }),
  v2c_imago_emergence: active("v2c_imago_emergence", "dex", 3, {
    name: "우화", description: "마지막 허물을 벗고 날개를 펼쳐 적을 가른다.", mpCost: 60, tempo: "payoff",
    effects: [hit("dex", 1.25, 260)],
    mutantLine: { damagePctPerMolt: 8, fullMolt: { piercePct: 10, hastePct: 12 } },
    defaultPattern: atLeast("molt", 3),
    detail: {
      mechanics: ["탈피 1회당 피해가 8% 늘어난다. 탈피가 3이면 방어 관통이 10%p 증가하고 시전 뒤 다음 행동이 12% 빨라진다."],
      synergies: ["기본 전투 패턴은 탈피가 3일 때 이 스킬을 먼저 사용한다."],
    },
  }),
  v2c_imago_ascension: passive("v2c_imago_ascension", "dex", 3, {
    name: "우화등선", description: "벌레의 몸을 벗어던지고 하늘에 오른다.",
    passive: { statPct: { dex: 24, vit: 18 }, maxHpPct: 16 },
    mutantLine: { fullMoltPhysicalSkillPct: 8, fullMoltDamageReductionPct: 8 },
    detail: {
      mechanics: ["민첩이 24%, 활력이 18%, 최대 HP가 16% 증가한다. 탈피가 3이면 직접 물리 스킬 피해가 8% 늘고 받는 직접 피해가 8% 줄어든다."],
      limitations: ["단단한 허물을 함께 장착해야 탈피가 쌓인다."],
    },
  }),

  // ═══ 공생자 계보: 공생체가 자기 박자로 함께 싸운다 ═══
  v2c_symbiote_pincer: active("v2c_symbiote_pincer", "luk", 1, {
    name: "협공", description: "공생체와 양쪽에서 동시에 파고든다.", mpCost: 28, tempo: "control",
    effects: [hit("luk", 0.5, 105)],
    mutantLine: { bondGain: 1 },
    detail: {
      mechanics: ["명중하면 교감을 1 얻는다(최대 3). 공생체가 다음에 공격할 때 교감을 모두 쓰고 1당 피해가 20% 늘어난다."],
      limitations: ["공생 본능을 장착해야 교감이 쌓인다."],
    },
  }),
  v2c_symbiote_awaken: active("v2c_symbiote_awaken", "luk", 1, {
    name: "촉수 깨우기", description: "몸속의 촉수를 깨워 함께 휘두른다.", mpCost: 34,
    effects: [hit("luk", 0.45, 95)],
    mutantLine: { strikePct: 60 },
    detail: {
      mechanics: ["명중하면 공생체가 60% 위력으로 즉시 한 번 공격한다. 공생체의 다음 박자는 바뀌지 않는다."],
      limitations: ["공생 본능을 장착하지 않으면 공생체가 공격하지 않는다."],
    },
  }),
  v2c_symbiote_instinct: passive("v2c_symbiote_instinct", "luk", 1, {
    name: "공생 본능", description: "몸에 깃든 공생체가 눈을 뜨고 스스로 사냥한다.", passive: {},
    mutantLine: { symbiont: true },
    detail: {
      mechanics: [
        "공생체가 내 차례와 상관없이 자기 속도로 적을 공격한다. 속도와 피해는 내 행운이 높을수록 커진다.",
        "내 속도가 느려지거나 행동이 막혀도 공생체는 계속 공격한다.",
      ],
      limitations: ["공생체의 공격은 내 행동으로 치지 않으며 흡혈, 적중 시 장비 효과, 상대의 반격과 반사를 일으키지 않는다."],
    },
  }),
  v2c_twinborn_twinclaw: active("v2c_twinborn_twinclaw", "luk", 2, {
    name: "쌍둥이 손톱", description: "나와 공생체의 손톱이 한 몸처럼 번갈아 긋는다.", mpCost: 34, tempo: "control",
    effects: [hit("luk", 0.4, 90), hit("luk", 0.4, 90)],
    mutantLine: { bondGain: 2 },
    detail: {
      mechanics: ["두 번 공격하고, 명중하면 교감을 2 얻는다."],
      synergies: ["공생체가 다음에 공격할 때 교감 1당 피해가 20% 늘어난다."],
    },
  }),
  v2c_twinborn_sharedpulse: passive("v2c_twinborn_sharedpulse", "luk", 2, {
    name: "맥박 나누기", description: "공생체의 맥박이 내 몸을 재촉한다.", passive: { statPct: { luk: 12 } },
    mutantLine: { strikeHastePct: 4 },
    detail: {
      mechanics: ["행운이 12% 증가하고, 공생체가 제 박자로 공격할 때마다 내 다음 행동이 4% 앞당겨진다."],
      limitations: ["스킬로 부른 즉시 공격에는 적용되지 않는다."],
    },
  }),
  v2c_aberranthunter_grasp: active("v2c_aberranthunter_grasp", "luk", 3, {
    name: "이형의 손아귀", description: "등에서 솟은 팔로 적을 붙잡고 함께 내리친다.", mpCost: 46,
    effects: [hit("luk", 0.95, 210)],
    mutantLine: { strikePct: 100 },
    detail: {
      mechanics: ["명중하면 공생체가 온전한 위력으로 즉시 한 번 공격한다."],
      synergies: ["교감을 쌓은 뒤 사용하면 즉시 공격도 교감만큼 강해진다."],
    },
  }),
  v2c_aberranthunter_hungrymate: passive("v2c_aberranthunter_hungrymate", "luk", 3, {
    name: "굶주린 반려", description: "공생체가 뜯어 온 생기를 나누어 받는다.", passive: { statPct: { luk: 12 } },
    mutantLine: { strikeActualDamageHealPct: 5 },
    detail: { mechanics: ["행운이 12% 증가하고, 공생체가 실제로 준 피해의 5%만큼 HP를 회복한다."] },
  }),
  v2c_fusionwarrior_fusionblow: active("v2c_fusionwarrior_fusionblow", "luk", 3, {
    name: "융합 강타", description: "공생체와 완전히 겹쳐져 한 번에 힘을 쏟아 낸다.", mpCost: 50, tempo: "payoff",
    effects: [hit("luk", 1.2, 260)],
    mutantLine: { bondSpend: { damagePctPerBond: 15, fullPiercePct: 12 } },
    defaultPattern: atLeast("bond", 2),
    detail: {
      mechanics: ["교감을 모두 써서 1당 피해가 15% 늘어난다. 교감 3을 쓰면 방어 관통이 12%p 증가한다."],
      synergies: ["기본 전투 패턴은 교감이 3일 때 이 스킬을 먼저 사용한다."],
      limitations: ["쓴 교감은 공생체의 다음 공격에 적용되지 않는다."],
    },
  }),
  v2c_fusionwarrior_quickpulse: passive("v2c_fusionwarrior_quickpulse", "vit", 3, {
    name: "빨라진 박동", description: "공생체의 심장이 더 빠르게 뛴다.", passive: { statPct: { vit: 12 } },
    mutantLine: { symbiontSpeedPct: 25 },
    detail: { mechanics: ["활력이 12%, 공생체의 속도가 25% 증가한다."] },
  }),
  v2c_abysshost_embrace: active("v2c_abysshost_embrace", "luk", 3, {
    name: "심연 포옹", description: "깊은 곳에서 온 공생체가 적을 끌어안고 생기를 삼킨다.", mpCost: 54, tempo: "control",
    effects: [hit("luk", 1.35, 280), { kind: "healFromDamage", pct: 5 }],
    mutantLine: { bondGain: 2 },
    detail: { mechanics: ["준 피해의 5%만큼 HP를 회복하고, 명중하면 교감을 2 얻는다."] },
  }),
  v2c_abysshost_layeredlife: passive("v2c_abysshost_layeredlife", "luk", 3, {
    name: "겹쳐진 목숨", description: "두 목숨이 겹쳐져 공생체가 한층 사나워진다.",
    passive: { statPct: { luk: 12 }, maxHpPct: 12 },
    mutantLine: { symbiontDamagePct: 30 },
    detail: { mechanics: ["행운과 최대 HP가 12%, 공생체 피해가 30% 증가한다."] },
  }),
  v2c_perfectsymbiote_union: active("v2c_perfectsymbiote_union", "luk", 3, {
    name: "완전 공생", description: "경계가 사라진 두 몸이 하나의 움직임으로 적을 무너뜨린다.", mpCost: 60,
    effects: [hit("luk", 1.35, 280)],
    mutantLine: { strikePct: 150, piercePct: 8, castHastePct: 10 },
    detail: {
      mechanics: ["방어 관통이 8%p 높은 공격을 한다. 명중하면 공생체가 150% 위력으로 즉시 한 번 공격한다. 시전 뒤 다음 행동이 10% 빨라진다."],
      limitations: ["공생 본능을 장착하지 않으면 즉시 공격은 일어나지 않는다."],
    },
  }),
  v2c_perfectsymbiote_onebody: passive("v2c_perfectsymbiote_onebody", "luk", 3, {
    name: "하나의 몸", description: "어디까지가 나이고 어디부터가 공생체인지 구분할 수 없다.",
    passive: { statPct: { luk: 24, vit: 18 }, maxHpPct: 16 },
    mutantLine: { followUpPhysicalSkillPct: 12 },
    detail: {
      mechanics: ["행운이 24%, 활력이 18%, 최대 HP가 16% 증가한다. 공생체가 공격한 뒤 내 다음 직접 물리 스킬 피해가 12% 늘어난다."],
      limitations: ["강화는 쌓이지 않으며 직접 물리 스킬 하나가 명중하면 사라진다."],
    },
  }),
};

export const MUTANT_LINE_SKILLS_BY_JOB = {
  alraune: ["v2c_alraune_sporesow", "v2c_alraune_petalblade", "v2c_alraune_photosynthesis"],
  vinemancer: ["v2c_vinemancer_vinewhip", "v2c_vinemancer_deeproot"],
  thornmancer: ["v2c_thornmancer_thornshower", "v2c_thornmancer_piercingthorn"],
  bloommancer: ["v2c_bloommancer_earlybloom", "v2c_bloommancer_springbreeze"],
  flowerlord: ["v2c_flowerlord_petalrain", "v2c_flowerlord_fragrance"],
  sacredtree: ["v2c_sacredtree_millenniumbloom", "v2c_sacredtree_heartwood"],
  insectkin: ["v2c_insectkin_mandible", "v2c_insectkin_shedhusk", "v2c_insectkin_hardhusk"],
  beetlewarrior: ["v2c_beetlewarrior_shellrush", "v2c_beetlewarrior_thickshell"],
  molter: ["v2c_molter_tenderslash", "v2c_molter_keenflesh"],
  mantisblade: ["v2c_mantisblade_scythearm", "v2c_mantisblade_compoundeye"],
  insectking: ["v2c_insectking_kingstrike", "v2c_insectking_regrowth"],
  imago: ["v2c_imago_emergence", "v2c_imago_ascension"],
  symbiote: ["v2c_symbiote_pincer", "v2c_symbiote_awaken", "v2c_symbiote_instinct"],
  twinborn: ["v2c_twinborn_twinclaw", "v2c_twinborn_sharedpulse"],
  aberranthunter: ["v2c_aberranthunter_grasp", "v2c_aberranthunter_hungrymate"],
  fusionwarrior: ["v2c_fusionwarrior_fusionblow", "v2c_fusionwarrior_quickpulse"],
  abysshost: ["v2c_abysshost_embrace", "v2c_abysshost_layeredlife"],
  perfectsymbiote: ["v2c_perfectsymbiote_union", "v2c_perfectsymbiote_onebody"],
} as const satisfies Record<string, readonly MutantLineSkillId[]>;
