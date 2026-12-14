import {
  V2_SKILLS,
  spCostOf,
  type V2SkillDefinition,
  type V2SkillId,
} from "./v2Skills";

const ELEMENTAL_SURGE_ID = "v2c_elementallord_surge" satisfies V2SkillId;
const ELEMENTAL_RESONANCE_ID = "v2c_elementallord_resonance" satisfies V2SkillId;
const PRIMORDIAL_RETURN_ID = "v2c_primordialmage_return" satisfies V2SkillId;
const PRIMORDIAL_RESONANCE_ID = "v2c_primordialmage_resonance" satisfies V2SkillId;

const ELEMENTAL_MATERIAL_IDS = new Set<V2SkillId>([
  "v2c_firemage_inferno",
  "v2c_frostmage_glacier",
  "v2c_lightningmage_thunderbolt",
  "v2c_windmage_tempest",
  "v2c_earthmage_tectonic",
]);

export type V2CastVariant = NonNullable<V2SkillDefinition["castVariants"]>[number];
export type ElementalResonanceCircuit = "none" | "elemental" | "primordial";

export type ElementalResonanceLoadout = {
  circuit: ElementalResonanceCircuit;
  castVariant: V2CastVariant | undefined;
  absorbedSkillIds: V2SkillId[];
  /** 귀원·오행 룬으로 흡수되지 않고 따로 발동하는 원소 주문. SP는 공명 재료 값 그대로다. */
  soloSkillId?: V2SkillId;
  catalystActive: boolean;
  effectiveSpCosts: ReadonlyMap<V2SkillId, number>;
  spUsed: number;
  activeCombatSkillIds: V2SkillId[];
};

export function selectV2CastVariant(
  definition: V2SkillDefinition,
  learned: ReadonlySet<V2SkillId> | readonly V2SkillId[],
  equipped: ReadonlySet<V2SkillId> | readonly V2SkillId[],
): V2CastVariant | undefined {
  const learnedSet = learned instanceof Set ? learned : new Set(learned);
  const equippedSet = equipped instanceof Set ? equipped : new Set(equipped);
  return definition.castVariants?.find(
    (variant) =>
      (variant.requiredLearnedSkillIds ?? []).every((id) => learnedSet.has(id)) &&
      (variant.requiredEquippedSkillIds ?? []).every((id) => equippedSet.has(id)),
  );
}

export type ElementalResonanceCombat = Omit<
  ElementalResonanceLoadout,
  "effectiveSpCosts" | "spUsed"
>;

type ResonanceInput = {
  learned: readonly V2SkillId[];
  equipped: readonly V2SkillId[];
  /** 낀 룬. 귀원(태초 회로)·오행(원소군주 회로)만 본다. */
  skillSecrets?: readonly { kindId: string }[];
};

/** 회로마다 원소 주문 하나를 따로 쓰게 하는 룬(건의 #959). */
const SOLO_SECRET_BY_CIRCUIT = { primordial: "gwiwon", elemental: "ohaeng" } as const;

/** 공명 판정을 바꾸는 룬 종류. 장착 화면이 순서를 바꿀 때 다시 계산하려고 상태 응답에 싣는다. */
export const RESONANCE_SOLO_SECRET_KINDS: readonly string[] = Object.values(SOLO_SECRET_BY_CIRCUIT);

/**
 * 귀원·오행: 회로가 완성되고 원소 주문 다섯을 모두 끼면 장착 순서가 가장 앞선 하나는 흡수되지 않고
 *   따로 발동한다. 개벽은 나머지 넷으로 쓴다(피해 n%는 skillSecretDefinition이 넣는다).
 */
export function resonanceSoloSkillId(
  equipped: Iterable<string>,
  skillSecrets: readonly { kindId: string }[] | undefined,
): V2SkillId | undefined {
  if (!skillSecrets?.length) return undefined;
  const order = [...equipped];
  const equippedSet = new Set(order);
  const circuit = resonanceCircuitOf(equippedSet);
  if (circuit === "none" || !skillSecrets.some((entry) => entry.kindId === SOLO_SECRET_BY_CIRCUIT[circuit])) return undefined;
  if (![...ELEMENTAL_MATERIAL_IDS].every((id) => equippedSet.has(id))) return undefined;
  return order.find((id): id is V2SkillId => ELEMENTAL_MATERIAL_IDS.has(id as V2SkillId));
}

function resonanceCircuitOf(equippedSet: ReadonlySet<string>): ElementalResonanceCircuit {
  if (equippedSet.has(PRIMORDIAL_RETURN_ID) && equippedSet.has(PRIMORDIAL_RESONANCE_ID)) return "primordial";
  if (equippedSet.has(ELEMENTAL_SURGE_ID) && equippedSet.has(ELEMENTAL_RESONANCE_ID)) return "elemental";
  return "none";
}

// 전투에서는 시전 후보만 필요하다. 스킬별 SP 산출은 장착 검증/UI에서만 수행한다.
export function resolveElementalResonanceCombat({
  learned,
  equipped,
  skillSecrets,
}: ResonanceInput): ElementalResonanceCombat {
  const learnedSet = new Set(learned);
  const equippedSet = new Set(equipped);
  const circuit = resonanceCircuitOf(equippedSet);
  const signatureId =
    circuit === "primordial"
      ? PRIMORDIAL_RETURN_ID
      : circuit === "elemental"
        ? ELEMENTAL_SURGE_ID
        : undefined;
  const castVariant = signatureId
    ? selectV2CastVariant(V2_SKILLS[signatureId], learnedSet, equippedSet)
    : undefined;
  const soloSkillId = castVariant ? resonanceSoloSkillId(equipped, skillSecrets) : undefined;
  const absorbedSkillIds = (castVariant?.requiredEquippedSkillIds ?? []).filter(
    (id) => ELEMENTAL_MATERIAL_IDS.has(id) && id !== soloSkillId,
  );
  const catalystActive = circuit === "primordial" && equippedSet.has(ELEMENTAL_SURGE_ID);
  if (catalystActive) absorbedSkillIds.push(ELEMENTAL_SURGE_ID);

  const absorbedSet = new Set(absorbedSkillIds);

  return {
    circuit,
    castVariant,
    absorbedSkillIds,
    ...(soloSkillId ? { soloSkillId } : {}),
    catalystActive,
    activeCombatSkillIds: equipped.filter((id) => !absorbedSet.has(id)),
  };
}

export function resolveElementalResonanceLoadout(
  input: ResonanceInput,
): ElementalResonanceLoadout {
  const combat = resolveElementalResonanceCombat(input);
  const { circuit, absorbedSkillIds, soloSkillId } = combat;
  const { equipped } = input;
  // 따로 쓰는 주문도 공명 재료 SP 그대로라, 룬을 끼고 빼도 장착 SP가 바뀌지 않는다.
  const resonanceCostIds = new Set<V2SkillId>(soloSkillId ? [...absorbedSkillIds, soloSkillId] : absorbedSkillIds);
  const absorbedSpCost = circuit === "primordial" ? 1 : 2;
  const effectiveSpCosts = new Map<V2SkillId, number>();
  let spUsed = 0;
  for (const id of equipped) {
    const skill = V2_SKILLS[id];
    if (!skill) continue;
    const cost = resonanceCostIds.has(id) ? absorbedSpCost : spCostOf(skill);
    effectiveSpCosts.set(id, cost);
    spUsed += cost;
  }

  return { ...combat, effectiveSpCosts, spUsed };
}
