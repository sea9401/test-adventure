import {
  BOND_DAMAGE_PCT,
  BOND_MAX,
  HUSK_MAX,
  MOLT_MAX,
  SPORE_BASE_CAP,
  SPORE_BLOOM_ACTIONS,
  SYMBIONT_BASE_SPEED,
  SYMBIONT_MIN_INTERVAL,
  SYMBIONT_SPEED_PER_LUK,
  type MutantLineMechanic,
} from "@/adventure/data/v2/mutantLines";
import { V2_SKILLS, type V2SkillId } from "@/adventure/data/v2/v2Skills";
import { actionInterval } from "./combatTimeline";

// 변이자 세 갈래의 순수 판정. 난수·로그·엔진 상태를 모르고 PvE·PvP 어댑터가 같이 쓴다.

export type MutantLineState = {
  /** 충인: 남은 허물, 벗은 횟수, 재생까지 센 내 행동 수. */
  husk?: { layers: number; molts: number; actions: number };
  /** 알라우네: 내가 상대에게 심은 홀씨와 만개까지 남은 내 행동. */
  spores?: { count: number; actionsLeft: number };
  /** 공생자: 교감과, 공생체가 때린 뒤의 물리 스킬 강화 대기. */
  symbiont?: { bond: number; followUp: boolean };
};

/** 끝난 시전 한 번의 결과. 스킬이 안 나간 행동은 skillId 가 null 이다. */
export type CastHit = {
  skillId: V2SkillId | null;
  landed: boolean;
  /** 순수 직접 물리 스킬인가(landed 일 때만 뜻이 있다). */
  directPhysical: boolean;
};
/** 아레나 시전은 상태이상 차단 여부까지 남긴다. */
export type PvPCastHit = CastHit & { statusBlocked: boolean };

export const plantsSpores = (id: V2SkillId | null): boolean =>
  id != null && (V2_SKILLS[id]?.mutantLine?.plantSpores ?? 0) > 0;

export type MutantLineProfile = {
  active: boolean;
  husk: boolean;
  symbiont: boolean;
  sporeCap: number;
  bloomHealMaxHpPctPerSpore: number;
  bloomMagicDefPiercePct: number;
  bloomDamagePct: number;
  bloomHaste: readonly { minSpores: number; pct: number }[];
  sporesRetained: number;
  huskReductionPctPerLayer: number;
  moltSpeedPct: number;
  moltPhysicalSkillPct: number;
  huskRegenActions: number;
  fullMoltPhysicalSkillPct: number;
  fullMoltDamageReductionPct: number;
  strikeHastePct: number;
  strikeActualDamageHealPct: number;
  symbiontSpeedPct: number;
  symbiontDamagePct: number;
  followUpPhysicalSkillPct: number;
};

export function mutantLineProfile(passives: readonly MutantLineMechanic[]): MutantLineProfile {
  const sum = (pick: (m: MutantLineMechanic) => number | undefined) =>
    passives.reduce((total, m) => total + Math.max(0, pick(m) ?? 0), 0);
  const regen = passives.flatMap((m) => (m.huskRegenActions ? [m.huskRegenActions] : []));
  return {
    active: passives.length > 0,
    husk: passives.some((m) => m.husk),
    symbiont: passives.some((m) => m.symbiont),
    sporeCap: SPORE_BASE_CAP + sum((m) => m.sporeCapBonus),
    bloomHealMaxHpPctPerSpore: sum((m) => m.bloomHealMaxHpPctPerSpore),
    bloomMagicDefPiercePct: Math.min(100, sum((m) => m.bloomMagicDefPiercePct)),
    bloomDamagePct: sum((m) => m.bloomDamagePct),
    bloomHaste: passives.flatMap((m) => (m.bloomHaste ? [m.bloomHaste] : [])),
    sporesRetained: sum((m) => m.sporesRetained),
    huskReductionPctPerLayer: sum((m) => m.huskReductionPctPerLayer),
    moltSpeedPct: sum((m) => m.moltSpeedPct),
    moltPhysicalSkillPct: sum((m) => m.moltPhysicalSkillPct),
    huskRegenActions: regen.length > 0 ? Math.min(...regen) : 0,
    fullMoltPhysicalSkillPct: sum((m) => m.fullMoltPhysicalSkillPct),
    fullMoltDamageReductionPct: sum((m) => m.fullMoltDamageReductionPct),
    strikeHastePct: sum((m) => m.strikeHastePct),
    strikeActualDamageHealPct: sum((m) => m.strikeActualDamageHealPct),
    symbiontSpeedPct: sum((m) => m.symbiontSpeedPct),
    symbiontDamagePct: sum((m) => m.symbiontDamagePct),
    followUpPhysicalSkillPct: sum((m) => m.followUpPhysicalSkillPct),
  };
}

const EMPTY_PROFILE = mutantLineProfile([]);
// 틱마다 읽으므로 로드아웃 배열(전투 중 불변 참조)별로 캐시한다.
const profileCache = new WeakMap<readonly string[], MutantLineProfile>();

/** 장착한 패시브의 선언을 모은다. 현재 직업은 보지 않는다. */
export function equippedMutantLineProfile(
  equipped: readonly string[] | undefined,
): MutantLineProfile {
  if (!equipped) return EMPTY_PROFILE;
  const cached = profileCache.get(equipped);
  if (cached) return cached;
  const passives = equipped.flatMap((id) => {
    const def = V2_SKILLS[id as V2SkillId];
    return def?.category === "passive" && def.mutantLine ? [def.mutantLine] : [];
  });
  const profile = passives.length > 0 ? mutantLineProfile(passives) : EMPTY_PROFILE;
  profileCache.set(equipped, profile);
  return profile;
}

export function initialMutantLineState(profile: MutantLineProfile): MutantLineState {
  return {
    ...(profile.husk ? { husk: { layers: HUSK_MAX, molts: 0, actions: 0 } } : {}),
    ...(profile.symbiont ? { symbiont: { bond: 0, followUp: false } } : {}),
  };
}

/** 전투 시작 stacks 에 펼쳐 넣는다. 관련 스킬이 없으면 필드를 만들지 않는다. */
export function initialMutantLine(
  equipped: readonly string[],
): { mutantLine?: MutantLineState } {
  const uses = equipped.some((id) => V2_SKILLS[id as V2SkillId]?.mutantLine);
  return uses ? { mutantLine: initialMutantLineState(equippedMutantLineProfile(equipped)) } : {};
}

/** 전투 패턴 조건이 읽는 자원. */
export function mutantLineResources(
  state: MutantLineState | undefined,
): { spores: number; husk: number; molt: number; bond: number } {
  return {
    spores: state?.spores?.count ?? 0,
    husk: state?.husk?.layers ?? 0,
    molt: state?.husk?.molts ?? 0,
    bond: state?.symbiont?.bond ?? 0,
  };
}

export type MutantLineCastResolution = {
  /** 이 스킬의 최종 피해 증가(%). */
  damagePct: number;
  /** 직접 물리 스킬에만 붙는 피해 증가(%). */
  physicalSkillPct: number;
  piercePct: number;
  hastePct: number;
};

/** 시전 전 상태로 이번 시전의 보너스를 계산한다. 상태는 바꾸지 않는다. */
export function resolveMutantLineCast(input: {
  state: MutantLineState | undefined;
  active: MutantLineMechanic | undefined;
  profile: MutantLineProfile;
}): MutantLineCastResolution {
  const m = input.active ?? {};
  const { profile } = input;
  const husk = profile.husk ? input.state?.husk : undefined;
  const symbiont = profile.symbiont ? input.state?.symbiont : undefined;
  const layers = husk?.layers ?? 0;
  const molts = husk?.molts ?? 0;
  const fullMolt = husk != null && molts >= MOLT_MAX;
  const sheds = m.shed != null && layers > 0;
  const bond = m.bondSpend ? (symbiont?.bond ?? 0) : 0;
  return {
    damagePct:
      (m.damagePctPerSpore ?? 0) * (input.state?.spores?.count ?? 0) +
      (m.damagePctPerHusk ?? 0) * layers +
      (m.damagePctPerMolt ?? 0) * molts +
      (sheds ? m.shed!.damagePct : 0) +
      (m.bondSpend?.damagePctPerBond ?? 0) * bond,
    physicalSkillPct:
      profile.moltPhysicalSkillPct * molts +
      (fullMolt ? profile.fullMoltPhysicalSkillPct : 0) +
      (symbiont?.followUp ? profile.followUpPhysicalSkillPct : 0),
    piercePct:
      (m.piercePct ?? 0) +
      (fullMolt ? (m.fullMolt?.piercePct ?? 0) : 0) +
      (bond >= BOND_MAX ? (m.bondSpend?.fullPiercePct ?? 0) : 0),
    hastePct:
      (m.castHastePct ?? 0) +
      (sheds ? (m.shed!.hastePct ?? 0) : 0) +
      (fullMolt ? (m.fullMolt?.hastePct ?? 0) : 0),
  };
}

function molt(state: MutantLineState): MutantLineState {
  const husk = state.husk;
  if (!husk || husk.layers <= 0) return state;
  return {
    ...state,
    husk: { ...husk, layers: husk.layers - 1, molts: Math.min(MOLT_MAX, husk.molts + 1) },
  };
}

/** 적의 직접 공격에 맞았을 때. 허물이 없으면 같은 상태를 그대로 돌려준다. */
export function moltFromHit(state: MutantLineState): MutantLineState {
  return molt(state);
}

export type SporeBloom = {
  count: number;
  damagePct: number;
  magicDefPiercePct: number;
  healMaxHpPct: number;
  hastePct: number;
};

export type MutantLineActionResult = {
  state: MutantLineState;
  planted: number;
  shed: boolean;
  regrown: boolean;
  bondGained: number;
  bloom?: SporeBloom;
  /** 공생체 즉시 공격 위력(%). 0이면 없음. */
  strikePct: number;
};

/**
 * 내 행동 하나가 끝날 때 한 번 호출한다. 스킬이 안 나간 행동은 active 없이 부른다.
 * 순서: 심기 → 남은 행동 감소 또는 즉시 만개 → 허물 → 교감.
 */
export function settleMutantLineAction(input: {
  state: MutantLineState | undefined;
  active: MutantLineMechanic | undefined;
  profile: MutantLineProfile;
  landed: boolean;
  /** 명중한 스킬이 순수 직접 물리 스킬인가. 공생체가 남긴 강화는 이때만 쓴다. */
  directPhysical: boolean;
  statusBlocked: boolean;
}): MutantLineActionResult {
  const { profile } = input;
  const m = input.landed ? (input.active ?? {}) : {};
  let state: MutantLineState = { ...input.state };

  const before = state.spores;
  const plantable = input.statusBlocked ? 0 : (m.plantSpores ?? 0);
  const count = Math.min(
    Math.max(profile.sporeCap, before?.count ?? 0),
    (before?.count ?? 0) + plantable,
  );
  const planted = count - (before?.count ?? 0);
  const actionsLeft = before ? before.actionsLeft - 1 : SPORE_BLOOM_ACTIONS;
  let bloom: SporeBloom | undefined;
  if (count > 0 && (actionsLeft <= 0 || m.detonate)) {
    bloom = {
      count,
      damagePct: profile.bloomDamagePct + (m.detonate?.bloomDamagePct ?? 0),
      magicDefPiercePct: profile.bloomMagicDefPiercePct,
      healMaxHpPct:
        count * (profile.bloomHealMaxHpPctPerSpore + (m.detonate?.healMaxHpPctPerSpore ?? 0)),
      hastePct: profile.bloomHaste.reduce(
        (total, haste) => total + (count >= haste.minSpores ? haste.pct : 0),
        0,
      ),
    };
    const left = Math.min(count, profile.sporesRetained);
    state = { ...state, spores: left > 0 ? { count: left, actionsLeft: SPORE_BLOOM_ACTIONS } : undefined };
  } else {
    state = { ...state, spores: count > 0 ? { count, actionsLeft } : undefined };
  }
  if (!state.spores) delete state.spores;

  const shed = m.shed != null && (state.husk?.layers ?? 0) > 0;
  if (shed) state = molt(state);
  let regrown = false;
  if (state.husk && profile.huskRegenActions > 0) {
    const actions = state.husk.actions + 1;
    const due = actions >= profile.huskRegenActions;
    regrown = due && state.husk.layers < HUSK_MAX;
    state = {
      ...state,
      husk: {
        ...state.husk,
        layers: regrown ? state.husk.layers + 1 : state.husk.layers,
        actions: due ? 0 : actions,
      },
    };
  }

  let bondGained = 0;
  if (state.symbiont) {
    const held = m.bondSpend ? 0 : state.symbiont.bond;
    const bond = Math.min(BOND_MAX, held + (m.bondGain ?? 0));
    bondGained = bond - held;
    const followUp = input.landed && input.directPhysical ? false : state.symbiont.followUp;
    state = { ...state, symbiont: { bond, followUp } };
  }
  return {
    state, planted, shed, regrown, bondGained, bloom,
    strikePct: state.symbiont ? (m.strikePct ?? 0) : 0,
  };
}

/** 공생체 공격 한 번이 쓰는 교감과 피해 배율. */
export function consumeSymbiontStrike(
  state: MutantLineState,
  profile: MutantLineProfile,
): { state: MutantLineState; bondSpent: number; damageMultiplier: number } {
  const bondSpent = state.symbiont?.bond ?? 0;
  return {
    state: {
      ...state,
      symbiont: { bond: 0, followUp: profile.followUpPhysicalSkillPct > 0 },
    },
    bondSpent,
    damageMultiplier:
      (1 + (bondSpent * BOND_DAMAGE_PCT) / 100) * (1 + profile.symbiontDamagePct / 100),
  };
}

/** 공생체의 공격 간격(틱). 캐릭터 속도와 무관하게 행운으로만 정해진다. */
export function symbiontIntervalTicks(luk: number, profile: MutantLineProfile): number {
  const stat = Number.isFinite(luk) ? Math.max(0, luk) : 0;
  const speed =
    (SYMBIONT_BASE_SPEED + stat * SYMBIONT_SPEED_PER_LUK) * (1 + profile.symbiontSpeedPct / 100);
  return Math.max(SYMBIONT_MIN_INTERVAL, actionInterval(speed));
}

export function mutantLineSpeedMultiplier(
  state: MutantLineState | undefined,
  profile: MutantLineProfile,
): number {
  return 1 + ((state?.husk?.molts ?? 0) * profile.moltSpeedPct) / 100;
}

export function mutantLineDamageTakenReductionPct(
  state: MutantLineState | undefined,
  profile: MutantLineProfile,
): number {
  const husk = state?.husk;
  if (!husk) return 0;
  return (
    husk.layers * profile.huskReductionPctPerLayer +
    (husk.molts >= MOLT_MAX ? profile.fullMoltDamageReductionPct : 0)
  );
}

/** 엔진 연결용: stacks 와 장착 목록으로 바로 계산한다. 허물이 없으면 0과 1이다. */
export const huskDamageReductionPct = (
  state: MutantLineState | undefined, equipped: readonly string[] | undefined,
): number => (state?.husk ? mutantLineDamageTakenReductionPct(state, equippedMutantLineProfile(equipped)) : 0);

export const moltSpeedMultiplier = (
  state: MutantLineState | undefined, equipped: readonly string[] | undefined,
): number => (state?.husk ? mutantLineSpeedMultiplier(state, equippedMutantLineProfile(equipped)) : 1);

/** 전투 화면에 보일 자원 문구. 관련 스킬을 장착한 자원만 나온다. */
export function mutantLineResourceLabels(
  state: MutantLineState | undefined, equipped: readonly string[],
): string[] {
  const labels: string[] = [];
  if (equipped.some((id) => plantsSpores(id as V2SkillId))) {
    const spores = state?.spores;
    labels.push(
      `홀씨 ${spores?.count ?? 0}/${equippedMutantLineProfile(equipped).sporeCap}` +
        (spores ? ` · 만개까지 ${spores.actionsLeft}행동` : ""),
    );
  }
  if (state?.husk) {
    labels.push(`허물 ${state.husk.layers}/${HUSK_MAX} · 탈피 ${state.husk.molts}/${MOLT_MAX}`);
  }
  if (state?.symbiont) labels.push(`교감 ${state.symbiont.bond}/${BOND_MAX}`);
  return labels;
}
