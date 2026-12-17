// 변이자 세 갈래(알라우네 홀씨·충인 허물·공생자 공생체)의 선언과 점수.
// 설계: docs/superpowers/specs/2026-12-18-mutant-three-lines-design.md
// 전투(PvE·PvP)·스킬 상세 칩·성능 점수가 같은 선언을 읽는다. 현재 직업은 보지 않는다.

/** 적 하나에 붙일 수 있는 홀씨 기본 최대치. */
export const SPORE_BASE_CAP = 6;
/** 첫 홀씨를 심은 행동을 빼고, 이만큼 더 행동하면 만개한다. */
export const SPORE_BLOOM_ACTIONS = 3;
/** 홀씨 1개의 만개 피해: 마법 공격력과 정신의 비율(%). */
export const SPORE_MAGIC_ATK_PCT = 20;
export const SPORE_SPI_PCT = 40;

/** 허물 최대 겹 수와 탈피 최대치. */
export const HUSK_MAX = 3;
export const MOLT_MAX = 3;

/** 교감 최대치. */
export const BOND_MAX = 3;
/** 교감 1당 공생체 다음 공격 피해 증가(%). */
export const BOND_DAMAGE_PCT = 20;
/** 공생체 공격 한 번: 공격력과 행운의 비율(%). */
export const SYMBIONT_ATK_PCT = 20;
export const SYMBIONT_LUK_PCT = 30;
/** 공생체 공격이 받는 대상 방어력의 비율(%). 작은 타격이 방어력에 전부 막히지 않게 한다. */
export const SYMBIONT_DEF_SHARE_PCT = 25;
/** 공생체 속도 = 기본값 + 행운 × 계수. */
export const SYMBIONT_BASE_SPEED = 40;
export const SYMBIONT_SPEED_PER_LUK = 0.4;
/** 공생체 공격 간격의 하한(틱). */
export const SYMBIONT_MIN_INTERVAL = 30;

export type MutantLineMechanic = {
  // ── 홀씨(알라우네) 액티브 ──
  /** 명중 시 심는 홀씨 수. */
  plantSpores?: number;
  /** 시전 전 붙어 있던 홀씨 1개당 이 스킬 피해 증가(%). */
  damagePctPerSpore?: number;
  /** 명중 시 남은 행동을 기다리지 않고 만개시킨다. */
  detonate?: { bloomDamagePct: number; healMaxHpPctPerSpore?: number };
  // ── 홀씨 패시브 ──
  sporeCapBonus?: number;
  bloomHealMaxHpPctPerSpore?: number;
  bloomMagicDefPiercePct?: number;
  bloomDamagePct?: number;
  bloomHaste?: { minSpores: number; pct: number };
  sporesRetained?: number;

  // ── 허물(충인) 액티브 ──
  /** 명중 시 허물 1겹을 벗는다. 벗을 허물이 있을 때만 아래 보상을 받는다. */
  shed?: { damagePct: number; hastePct?: number };
  damagePctPerHusk?: number;
  damagePctPerMolt?: number;
  /** 시전 전 탈피가 최대일 때. */
  fullMolt?: { piercePct?: number; hastePct?: number; actualDamageHealPct?: number };
  // ── 허물 패시브 ──
  /** 핵심 패시브. 장착해야 허물이 생긴다. */
  husk?: true;
  huskReductionPctPerLayer?: number;
  moltSpeedPct?: number;
  moltPhysicalSkillPct?: number;
  /** 내 행동 몇 번마다 허물 1겹이 다시 자라는가. */
  huskRegenActions?: number;
  fullMoltPhysicalSkillPct?: number;
  fullMoltDamageReductionPct?: number;

  // ── 공생체(공생자) 액티브 ──
  /** 명중 시 얻는 교감. */
  bondGain?: number;
  /** 명중 시 공생체가 이 위력(%)으로 즉시 공격한다. */
  strikePct?: number;
  /** 교감을 모두 써서 1당 이 스킬 피해 증가(%). */
  bondSpend?: { damagePctPerBond: number; fullPiercePct?: number };
  // ── 공생체 패시브 ──
  /** 핵심 패시브. 장착해야 공생체가 깨어난다. */
  symbiont?: true;
  /** 공생체가 제 박자로 때리면 내 다음 행동이 앞당겨지는 비율(%). */
  strikeHastePct?: number;
  strikeActualDamageHealPct?: number;
  symbiontSpeedPct?: number;
  symbiontDamagePct?: number;
  /** 공생체가 때린 뒤 내 다음 직접 물리 스킬 피해 증가(%). */
  followUpPhysicalSkillPct?: number;
  // ── 세 갈래 공용 액티브 ──
  piercePct?: number;
  castHastePct?: number;
};

// 성능 점수: 공격력 한 방 = 1. 중량 순환과 같은 환산(가속 22/3, 관통 3)을 쓴다.
// 조건부 값의 가정은 scripts/sim-v2-mutant-lines.ts 로 잰 장기전 평균이다.
const HASTE = 22 / 3;
const PIERCE = 3;
const SKILL_DAMAGE = 8;
const DAMAGE_REDUCTION = 8;
const ACTUAL_HEAL = 8;
const MAX_HP_HEAL = 16;

/** 홀씨 1개의 위력(공격력 한 방 = 1, 정신 환산 0.6). */
export const SPORE_POWER = SPORE_MAGIC_ATK_PCT / 100 + (SPORE_SPI_PCT / 100) * 0.6;
/** 공생체 공격 한 번의 위력(행운 환산 0.6). */
export const SYMBIONT_POWER = SYMBIONT_ATK_PCT / 100 + (SYMBIONT_LUK_PCT / 100) * 0.6;

export const MUTANT_LINE_ASSUMPTIONS = {
  /** 심은 홀씨가 최대치에 막히지 않고 터지는 비율. */
  sporeRealization: 0.8,
  /** 시전 전 평균 홀씨 수. */
  averageSpores: 2.5,
  /** 만개 한 번에 터지는 평균 홀씨 수. */
  sporesPerBloom: 5,
  /** 내 행동 1회당 만개 횟수. */
  bloomsPerAction: 0.25,
  /** 시전 전 평균 허물 겹 수와 평균 탈피. */
  averageHusk: 0.75,
  averageMolt: 2.25,
  /** 탈피가 최대인 행동의 비율. */
  fullMoltUptime: 0.6,
  /** 벗을 허물이 남아 있는 시전의 비율. */
  shedRate: 0.25,
  /** 내 행동 1회당 공생체 공격 횟수. */
  strikesPerAction: 0.8,
  /** 교감을 쓰는 시전의 평균 교감. */
  averageBond: 1.2,
  fullBondRate: 0.3,
} as const;

const positive = (value: number | undefined): number => Math.max(0, value ?? 0);

/** rawActive 는 액티브 효과의 합산 점수(피해 증가가 비례할 기준). 패시브는 0을 넘긴다. */
export function mutantLinePowerValue(
  mechanic: MutantLineMechanic | undefined,
  rawActive: number,
): number {
  if (!mechanic) return 0;
  const a = MUTANT_LINE_ASSUMPTIONS;
  const m = mechanic;
  const raw = positive(rawActive);
  const bloomPower = a.sporesPerBloom * SPORE_POWER;
  let score = 0;

  // 홀씨
  score += positive(m.plantSpores) * SPORE_POWER * a.sporeRealization;
  score += (raw * positive(m.damagePctPerSpore) * a.averageSpores) / 100;
  if (m.detonate) {
    // 만개를 앞당기는 값은 한 번의 만개 위력 중 일부만 새로 생긴 피해로 본다.
    score += bloomPower * (0.15 + positive(m.detonate.bloomDamagePct) / 100);
    score += (positive(m.detonate.healMaxHpPctPerSpore) * a.sporesPerBloom) / MAX_HP_HEAL;
  }
  score += positive(m.sporeCapBonus) * SPORE_POWER * a.bloomsPerAction * 4;
  score += (positive(m.bloomHealMaxHpPctPerSpore) * a.sporesPerBloom * a.bloomsPerAction) / 2;
  const bloomShare = bloomPower * a.bloomsPerAction;
  score += (positive(m.bloomMagicDefPiercePct) / PIERCE) * bloomShare * 0.5;
  score += (positive(m.bloomDamagePct) / SKILL_DAMAGE) * bloomShare;
  score += (positive(m.bloomHaste?.pct) / HASTE) * a.bloomsPerAction;
  score += positive(m.sporesRetained) * SPORE_POWER * a.bloomsPerAction * 5;

  // 허물
  if (m.shed) {
    score +=
      ((raw * positive(m.shed.damagePct)) / 100 + positive(m.shed.hastePct) / HASTE) * a.shedRate;
  }
  score += (raw * positive(m.damagePctPerHusk) * a.averageHusk) / 100;
  score += (raw * positive(m.damagePctPerMolt) * a.averageMolt) / 100;
  if (m.fullMolt) {
    score +=
      (positive(m.fullMolt.piercePct) / PIERCE +
        positive(m.fullMolt.hastePct) / HASTE +
        positive(m.fullMolt.actualDamageHealPct) / ACTUAL_HEAL) *
      a.fullMoltUptime;
  }
  score += (positive(m.huskReductionPctPerLayer) * a.averageHusk) / DAMAGE_REDUCTION;
  score += (positive(m.moltSpeedPct) * a.averageMolt) / HASTE;
  score += (positive(m.moltPhysicalSkillPct) * a.averageMolt) / SKILL_DAMAGE;
  if (m.huskRegenActions) score += 5 / Math.max(1, m.huskRegenActions);
  score += (positive(m.fullMoltPhysicalSkillPct) / SKILL_DAMAGE) * a.fullMoltUptime;
  score += (positive(m.fullMoltDamageReductionPct) / DAMAGE_REDUCTION) * a.fullMoltUptime;

  // 공생체
  const strikeShare = SYMBIONT_POWER * a.strikesPerAction;
  if (m.symbiont) score += strikeShare * 6;
  score += positive(m.bondGain) * SYMBIONT_POWER * (BOND_DAMAGE_PCT / 100);
  score += SYMBIONT_POWER * (positive(m.strikePct) / 100);
  if (m.bondSpend) {
    score += (raw * positive(m.bondSpend.damagePctPerBond) * a.averageBond) / 100;
    score += (positive(m.bondSpend.fullPiercePct) / PIERCE) * a.fullBondRate;
  }
  score += (positive(m.strikeHastePct) * a.strikesPerAction) / HASTE;
  score += (positive(m.strikeActualDamageHealPct) / 4) * strikeShare;
  score += (positive(m.symbiontSpeedPct) / SKILL_DAMAGE) * strikeShare;
  score += (positive(m.symbiontDamagePct) / SKILL_DAMAGE) * strikeShare;
  score += (positive(m.followUpPhysicalSkillPct) / SKILL_DAMAGE) * 0.6;

  score += positive(m.piercePct) / PIERCE;
  score += positive(m.castHastePct) / HASTE;
  return score;
}

/** 전투 화면이 자원 표시 여부를 정할 때 쓴다. */
export type MutantLineKind = "spores" | "husk" | "symbiont";

/** 스킬 상세 수치 칩. */
export function describeMutantLine(m: MutantLineMechanic): string[] {
  const chips: string[] = [];
  if (m.plantSpores) chips.push(`명중 시 홀씨 +${m.plantSpores} (최대 ${SPORE_BASE_CAP})`);
  if (m.damagePctPerSpore) chips.push(`붙은 홀씨 1개당 피해 +${m.damagePctPerSpore}%`);
  if (m.detonate) {
    chips.push(
      m.detonate.bloomDamagePct > 0
        ? `명중 시 즉시 만개 · 만개 피해 +${m.detonate.bloomDamagePct}%`
        : "명중 시 즉시 만개",
    );
    if (m.detonate.healMaxHpPctPerSpore) {
      chips.push(`즉시 만개 시 홀씨 1개당 최대 HP ${m.detonate.healMaxHpPctPerSpore}% 회복`);
    }
  }
  if (m.sporeCapBonus) chips.push(`홀씨 최대치 +${m.sporeCapBonus}`);
  if (m.bloomHealMaxHpPctPerSpore) {
    chips.push(`만개 시 홀씨 1개당 최대 HP ${m.bloomHealMaxHpPctPerSpore}% 회복`);
  }
  if (m.bloomMagicDefPiercePct) chips.push(`만개가 마법 방어력 ${m.bloomMagicDefPiercePct}% 무시`);
  if (m.bloomDamagePct) chips.push(`만개 피해 +${m.bloomDamagePct}%`);
  if (m.bloomHaste) {
    chips.push(`홀씨 ${m.bloomHaste.minSpores}개 이상 만개 시 다음 행동 ${m.bloomHaste.pct}% 가속`);
  }
  if (m.sporesRetained) chips.push(`만개 뒤 홀씨 ${m.sporesRetained}개가 남음`);

  if (m.husk) chips.push(`허물 ${HUSK_MAX}겹으로 전투 시작`);
  if (m.shed) {
    chips.push(
      `명중 시 허물 1겹을 벗고 피해 +${m.shed.damagePct}%` +
        (m.shed.hastePct ? `, 다음 행동 ${m.shed.hastePct}% 가속` : ""),
    );
  }
  if (m.damagePctPerHusk) chips.push(`남은 허물 1겹당 피해 +${m.damagePctPerHusk}%`);
  if (m.damagePctPerMolt) chips.push(`탈피 1회당 피해 +${m.damagePctPerMolt}%`);
  if (m.fullMolt?.piercePct) chips.push(`탈피 ${MOLT_MAX}이면 방어 관통 +${m.fullMolt.piercePct}%p`);
  if (m.fullMolt?.hastePct) {
    chips.push(`탈피 ${MOLT_MAX}이면 다음 행동 ${m.fullMolt.hastePct}% 가속`);
  }
  if (m.fullMolt?.actualDamageHealPct) {
    chips.push(`탈피 ${MOLT_MAX}이면 실제 피해의 ${m.fullMolt.actualDamageHealPct}% HP 회복`);
  }
  if (m.huskReductionPctPerLayer) {
    chips.push(`허물 1겹당 받는 직접 피해 -${m.huskReductionPctPerLayer}%`);
  }
  if (m.moltSpeedPct) chips.push(`탈피 1회당 속도 +${m.moltSpeedPct}%`);
  if (m.moltPhysicalSkillPct) {
    chips.push(`탈피 1회당 직접 물리 스킬 피해 +${m.moltPhysicalSkillPct}%`);
  }
  if (m.huskRegenActions) chips.push(`내 행동 ${m.huskRegenActions}회마다 허물 1겹 재생`);
  if (m.fullMoltPhysicalSkillPct) {
    chips.push(`탈피 ${MOLT_MAX}이면 직접 물리 스킬 피해 +${m.fullMoltPhysicalSkillPct}%`);
  }
  if (m.fullMoltDamageReductionPct) {
    chips.push(`탈피 ${MOLT_MAX}이면 받는 직접 피해 -${m.fullMoltDamageReductionPct}%`);
  }

  if (m.symbiont) {
    chips.push(
      `공생체가 자기 속도로 공격: 공격력 ${SYMBIONT_ATK_PCT}% + 행운 ${SYMBIONT_LUK_PCT}%`,
      `공생체 속도 ${SYMBIONT_BASE_SPEED} + 행운 × ${SYMBIONT_SPEED_PER_LUK}`,
      `공생체 공격은 대상 방어력의 ${SYMBIONT_DEF_SHARE_PCT}%만 받음`,
    );
  }
  if (m.bondGain) {
    chips.push(
      `명중 시 교감 +${m.bondGain} (최대 ${BOND_MAX}, 1당 공생체 다음 공격 +${BOND_DAMAGE_PCT}%)`,
    );
  }
  if (m.strikePct) chips.push(`명중 시 공생체가 ${m.strikePct}% 위력으로 즉시 공격`);
  if (m.bondSpend) {
    chips.push(`교감 전부 소모 · 1당 피해 +${m.bondSpend.damagePctPerBond}%`);
    if (m.bondSpend.fullPiercePct) {
      chips.push(`교감 ${BOND_MAX} 소모 시 방어 관통 +${m.bondSpend.fullPiercePct}%p`);
    }
  }
  if (m.strikeHastePct) chips.push(`공생체가 공격하면 내 다음 행동 ${m.strikeHastePct}% 가속`);
  if (m.strikeActualDamageHealPct) {
    chips.push(`공생체가 준 실제 피해의 ${m.strikeActualDamageHealPct}% HP 회복`);
  }
  if (m.symbiontSpeedPct) chips.push(`공생체 속도 +${m.symbiontSpeedPct}%`);
  if (m.symbiontDamagePct) chips.push(`공생체 피해 +${m.symbiontDamagePct}%`);
  if (m.followUpPhysicalSkillPct) {
    chips.push(`공생체가 공격한 뒤 내 다음 직접 물리 스킬 피해 +${m.followUpPhysicalSkillPct}%`);
  }

  if (m.piercePct) chips.push(`방어 관통 +${m.piercePct}%p`);
  if (m.castHastePct) chips.push(`시전 뒤 다음 행동 ${m.castHastePct}% 가속`);
  return chips;
}
