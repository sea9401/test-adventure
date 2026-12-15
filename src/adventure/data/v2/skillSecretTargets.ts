// 룬 대상: 룬이 걸리는 스킬 또는 스킬 계열. 무리마다 8~12개, 모두 130개다.
//   설계 docs/superpowers/specs/2026-12-12-skill-secrets-complete-design.md 3절·6절.
//   계열은 낮은 단계부터 적는다. 대상 ID는 첫 스킬 ID이며 저장(표적)에 남으므로 바꾸지 않는다.
import type { UnexploredPoolId } from "./unexploredMonsterPools";
import type { V2SkillId } from "./v2Skills";

export type SkillSecretTarget = {
  id: string;
  poolId: UnexploredPoolId;
  /** 스킬 이름 또는 "갑주 간파 계열". */
  name: string;
  skillIds: readonly V2SkillId[];
};

function target(poolId: UnexploredPoolId, name: string, ...skillIds: V2SkillId[]): SkillSecretTarget {
  return { id: skillIds[0], poolId, name, skillIds };
}

export const SKILL_SECRET_TARGETS: readonly SkillSecretTarget[] = [
  // 철갑 군단
  target("iron_legion", "극한일격", "v2c_ruinblade_limitstrike"),
  target("iron_legion", "철벽 태세", "v2c_ironknight_guard"),
  target("iron_legion", "갑주 간파 계열", "v2c_veteran_armorinsight", "v2c_swordmaster_armorinsight2", "v2c_swordsaint_armorinsight3"),
  target("iron_legion", "방벽 계열", "v2c_shieldman_vitality", "v2c_guardian_bulwark3"),
  target("iron_legion", "충격 방벽", "v2c_warden_thorns"),
  target("iron_legion", "기사도", "v2c_paladin_might3"),
  target("iron_legion", "근력 계열", "v2c_warrior_might", "v2c_squire_might", "v2c_sensei_ironbody"),
  target("iron_legion", "패황의 지배", "v2c_hegemon_dominion"),
  target("iron_legion", "단련된 몸", "v2c_ironman_body"),
  target("iron_legion", "피의 서약", "v2c_crimsontemplar_oath"),
  target("iron_legion", "순교의 맹세", "v2c_bloodtemplar_martyr"),
  target("iron_legion", "불멸의 심장", "v2c_immortal_heart"),
  // 마력 방벽체
  target("mana_barrier", "비전 붕괴", "v2c_archmage_collapse"),
  target("mana_barrier", "만법불침", "v2c_lawguardian_inviolable"),
  target("mana_barrier", "흉조 계열", "v2c_shaman_omen3", "v2c_archshaman_curse", "v2c_calamitycaller_omen", "v2c_doomprophet_revelation"),
  target("mana_barrier", "만법수호영역", "v2c_lawguardian_domain"),
  target("mana_barrier", "대마도 이론", "v2c_archmage_theory"),
  target("mana_barrier", "마력 해체 계열", "v2c_sage_magicdismantle", "v2c_arcanist_magicdismantle2", "v2c_archmage_magicdismantle3"),
  target("mana_barrier", "마나 실드", "v2c_caster_acumen"),
  target("mana_barrier", "봉마대법", "v2c_spellsealer_greatward"),
  target("mana_barrier", "비전 이론", "v2c_arcanist_theory"),
  target("mana_barrier", "총명 계열", "v2c_mage_acumen", "v2c_magus_acumen3"),
  target("mana_barrier", "명상", "v2c_mage_meditate"),
  target("mana_barrier", "문장 회로", "v2c_runecaster_circuit"),
  // 재생 군체
  target("regenerating_swarm", "홍련술", "v2c_firemage_inferno"),
  target("regenerating_swarm", "홍염의 낙인", "v2c_pyromancer_brand"),
  target("regenerating_swarm", "겁화 붕괴", "v2c_infernomancer_collapse"),
  target("regenerating_swarm", "불씨의 지배", "v2c_firemage_ember"),
  target("regenerating_swarm", "성역 선포", "v2c_radiantknight_verdict"),
  target("regenerating_swarm", "성휘의 가호", "v2c_radiantknight_grace"),
  target("regenerating_swarm", "신성한 가호", "v2c_templar_aegis"),
  target("regenerating_swarm", "심판의 빛", "v2c_templar_smite"),
  target("regenerating_swarm", "영원의 서약", "v2c_dawnpaladin_covenant"),
  target("regenerating_swarm", "회복 계열", "v2c_acolyte_mana", "v2c_bishop_blessing3"),
  target("regenerating_swarm", "성전의 심판", "v2c_crusader_judgment"),
  target("regenerating_swarm", "불굴의 맹세", "v2c_crusader_oath"),
  // 붉은 광전대
  target("red_berserkers", "천룡난무", "v2c_celestialdragon_combo"),
  target("red_berserkers", "천룡의 호흡", "v2c_celestialdragon_breath"),
  target("red_berserkers", "무극보법", "v2c_dragonfist_footwork"),
  target("red_berserkers", "파진경 계열", "v2c_sensei_formationbreak", "v2c_dragonfist_formationbreak2", "v2c_celestialdragon_formationbreak3"),
  target("red_berserkers", "강건 계열", "v2c_martial_fortitude", "v2c_monk_spirit", "v2c_warmonk_evasion3"),
  target("red_berserkers", "보법 계열", "v2c_boxer_fortitude", "v2c_brawler_fortitude3"),
  target("red_berserkers", "절대 조화", "v2c_absolute_harmony"),
  target("red_berserkers", "초월 조화", "v2c_transcendent_harmony"),
  target("red_berserkers", "불굴", "v2c_returner_undying"),
  target("red_berserkers", "극한 적응", "v2c_extremesurvivor_adaptation"),
  // 수정 포격대
  target("crystal_artillery", "오원소 폭주", "v2c_elementallord_surge"),
  target("crystal_artillery", "마력탄", "v2c_mage_boltcast"),
  target("crystal_artillery", "템페스트 버스트", "v2c_stormbringer_burst"),
  target("crystal_artillery", "질풍술", "v2c_windmage_tempest"),
  target("crystal_artillery", "에어 블레이드", "v2c_aeromancer_blade"),
  target("crystal_artillery", "기류 제어", "v2c_aeromancer_current"),
  target("crystal_artillery", "바람의 정신", "v2c_aeromancer_spirit"),
  target("crystal_artillery", "폭풍의 의지", "v2c_stormbringer_will"),
  target("crystal_artillery", "바람의 흐름", "v2c_windmage_flow"),
  target("crystal_artillery", "원소 공명", "v2c_elementallord_resonance"),
  // 정밀 사냥단
  target("precision_hunters", "속박 사격", "v2c_archer_volley"),
  target("precision_hunters", "명궁의 안목", "v2c_marksman_insight"),
  target("precision_hunters", "성도 조준", "v2c_heavenlybow_starpath"),
  target("precision_hunters", "조준", "v2c_marksman_aim"),
  target("precision_hunters", "매의 눈", "v2c_chief_afterimage"),
  target("precision_hunters", "민첩 계열", "v2c_archer_agility", "v2c_ranger_finesse3"),
  target("precision_hunters", "관통사", "v2c_chief_strike"),
  target("precision_hunters", "연사", "v2c_ranger_ambush"),
  target("precision_hunters", "추격 본능", "v2c_tracker_instinct"),
  target("precision_hunters", "예기", "v2c_rogue_finesse"),
  // 폭주 기계
  target("runaway_machines", "천뢰격", "v2c_lightningmage_thunderbolt"),
  target("runaway_machines", "축전", "v2c_electromancer_capacitor"),
  target("runaway_machines", "과충전", "v2c_lightningmage_overcharge"),
  target("runaway_machines", "뇌정", "v2c_thundersovereign_thunderclap"),
  target("runaway_machines", "치명타 II", "v2c_sage_insight"),
  target("runaway_machines", "룬 각인", "v2c_runeknight_inscription"),
  target("runaway_machines", "마검 합일", "v2c_spellblade_unity"),
  target("runaway_machines", "용의 기백", "v2c_dragonwing_spirit"),
  target("runaway_machines", "용혈", "v2c_dragonknight_blood"),
  target("runaway_machines", "용왕의 심장", "v2c_dragonsovereign_heart"),
  target("runaway_machines", "용린 갑주", "v2c_drakeblood_scales"),
  // 그림자 추적자
  target("shadow_stalkers", "그림자 도약", "v2c_shadow_shadowstep"),
  target("shadow_stalkers", "흑월지배", "v2c_blackmoon_dominion"),
  target("shadow_stalkers", "은신 계열", "v2c_phantom_stealth", "v2c_nightshade_cloak"),
  target("shadow_stalkers", "급소 노출 계열", "v2c_phantom_weakpoint", "v2c_nightshade_weakpoint2", "v2c_blackmoon_weakpoint3"),
  target("shadow_stalkers", "필살 계열", "v2c_shadow_lethality3", "v2c_veteran_lethal"),
  target("shadow_stalkers", "행운", "v2c_assassin_fortune"),
  target("shadow_stalkers", "검의 균형", "v2c_duelist_balance"),
  target("shadow_stalkers", "검은 축복", "v2c_darkpriest_blessing"),
  // 맹독 군락
  target("venom_colony", "독침", "v2c_rogue_poison"),
  target("venom_colony", "만독개화", "v2c_myriadvenom_mutation"),
  target("venom_colony", "무저갱 개방", "v2c_abaddon_abyss"),
  target("venom_colony", "맹독 계열", "v2c_venomist_virulence", "v2c_venomancer_virulence2", "v2c_venomlord_virulence3", "v2c_plaguebringer_virulence4"),
  target("venom_colony", "만독지배", "v2c_myriadvenom_body"),
  target("venom_colony", "부식 I", "v2c_venomist_corrosion"),
  target("venom_colony", "변이 적응", "v2c_mutant_adaptation"),
  target("venom_colony", "야영", "v2c_camper_camp"),
  target("venom_colony", "비상식량", "v2c_camper_ration"),
  target("venom_colony", "생존 지식", "v2c_survivor_knowledge"),
  target("venom_colony", "응급 처치", "v2c_survivor_firstaid"),
  target("venom_colony", "현장 처치", "v2c_fieldmedic_treatment"),
  // 혈흔 망자
  target("bloodstained_dead", "상처 덧내기", "v2c_beastwarrior_reopen"),
  target("bloodstained_dead", "원시 포식", "v2c_primalpredator_primalfeast"),
  target("bloodstained_dead", "피 냄새", "v2c_beastkin_bloodscent"),
  target("bloodstained_dead", "연속 할퀴기", "v2c_beastkin_clawflurry"),
  target("bloodstained_dead", "혈흔 감식", "v2c_bloodtracker_reading"),
  target("bloodstained_dead", "예민한 후각", "v2c_beastwarrior_keenscent"),
  target("bloodstained_dead", "거수의 혈육", "v2c_behemoth_flesh"),
  target("bloodstained_dead", "야수의 정점", "v2c_primalpredator_apex"),
  target("bloodstained_dead", "피의 양식", "v2c_predator_bloodnourishment"),
  target("bloodstained_dead", "불사의 순교", "v2c_bloodlord_martyrdom"),
  target("bloodstained_dead", "불사마혈", "v2c_blooddemon_immortalblood"),
  target("bloodstained_dead", "천마불사", "v2c_bloodheaven_immortal"),
  // 혹한 군단
  target("frozen_legion", "강인함", "v2c_none_toughness"),
  target("frozen_legion", "빙하진", "v2c_frostmage_glacier"),
  target("frozen_legion", "빙점 지배", "v2c_cryomancer_freezingpoint"),
  target("frozen_legion", "영겁빙옥", "v2c_frostsovereign_eternalprison"),
  target("frozen_legion", "얼어붙은 심장", "v2c_frostmage_frozenheart"),
  target("frozen_legion", "태초회귀", "v2c_primordialmage_return"),
  target("frozen_legion", "근원공명", "v2c_primordialmage_resonance"),
  target("frozen_legion", "원초 증폭", "v2c_primordialmage_amplification"),
  target("frozen_legion", "완전식", "v2c_primordialsage_completeformula"),
  target("frozen_legion", "수련", "v2c_none_diligence"),
  // 파쇄 거수
  target("crushing_colossi", "지각진", "v2c_earthmage_tectonic"),
  target("crushing_colossi", "불동의 터", "v2c_tectomancer_ground"),
  target("crushing_colossi", "일검필살", "v2c_swordsaint_transcendence"),
  target("crushing_colossi", "무심검", "v2c_swordsaint_flash"),
  target("crushing_colossi", "검의 집중", "v2c_swordmaster_focus"),
  target("crushing_colossi", "지맥 융기", "v2c_geomancer_upheaval"),
  target("crushing_colossi", "암반 결계", "v2c_geomancer_barrier"),
  target("crushing_colossi", "지맥의 심장", "v2c_geomancer_heart"),
  target("crushing_colossi", "생환", "v2c_returner_survive"),
  target("crushing_colossi", "긴급 구조", "v2c_rescueexpert_rescue"),
  target("crushing_colossi", "사투", "v2c_extremesurvivor_struggle"),
];

const targetById = new Map(SKILL_SECRET_TARGETS.map((entry) => [entry.id, entry]));
const targetBySkill = new Map(
  SKILL_SECRET_TARGETS.flatMap((entry) => entry.skillIds.map((skillId) => [skillId as string, entry] as const)),
);

export function skillSecretTarget(id: string): SkillSecretTarget | undefined {
  return targetById.get(id);
}

export function skillSecretTargetOfSkill(skillId: string): SkillSecretTarget | undefined {
  return targetBySkill.get(skillId);
}

export function skillSecretTargetsForPool(poolId: UnexploredPoolId): readonly SkillSecretTarget[] {
  return SKILL_SECRET_TARGETS.filter((entry) => entry.poolId === poolId);
}
