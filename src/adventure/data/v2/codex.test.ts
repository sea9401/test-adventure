import { describe, it, expect } from "vitest";
import {
  V2_CODEX_TOTAL,
  discoveredMaterialIds,
  countDiscoveredMaterials,
  codexRequirement,
} from "./codex";

// 2026-06-08: 재료 콘텐츠 제거 — 등재 재료 0종. V2_CODEX_TOTAL = 0, 도감 진척은 항상 빈 상태.
// 2026-06-11: 강화석 2종 입주(장비 강화 PR-2) — 단 V2_MATERIALS_ENABLED=false 유지라
// codexRequirement(전직 재료 요건)는 계속 0(플래그 게이트). 총량/진척 카운트만 2종 반영.
// 2026-06-30: 길드 제작소 제작 재료 4종 추가. 전직 요건 잠금은 유지.
// 2026-07-02: 협동 보스 보상 9종(주화/보스재료/장비상자/숙련 교본) 추가.
// 2026-07-05: 하드 산군 보상 2종(흔적/5T 장비 상자), 심연어룡 보상 2종 추가.
// 2026-07-17: 일반 몬스터 전용 특수 제작 재료 6종 추가.
// 2026-07-24: 3T 중간 지역 특수 제작 재료 3종 추가.
// 2026-08-03: 모든 일반 사냥에서 얻는 활력의 파편 1종 추가.
// 2026-08-03: 수집형 조합 재료(강화의 불씨·찢어진 지도 조각) 2종 추가.
// 2026-08-06: 성벽 수리 키트 삭제로 등재 재료 1종 감소.
// 2026-08-19: 신규 HARD 협동 보스 재료·장비 상자 4종 추가.
// 2026-08-23: 위험 해역 어종 9종 추가로 어획물 재료도 9종 증가.
// 2026-08-27: 미개척지 특화 몬스터 풀 공용 재료 12종 추가.
// 2026-08-29: 미개척지 기본 재료 10종·보스 핵 1종·소환석 3종 추가.
// 2026-10-10: 생활 전공 명장 산물 4종 추가.
// 2026-10-11: 단련 촉매 1종 추가.
// 2026-11-13: 전투 준비물(숫돌·보강재) 8종 추가.

describe("v2 코덱스(재료 도감) 진척 — 등재 재료·요건은 플래그 잠금", () => {
  it("V2_CODEX_TOTAL은 채광 광석·부산물과 생활 가공품을 포함한다", () => {
    // 2026-11-13: 전투 준비물 어유 4종 추가(136 → 140).
    // 2026-11-15: 세공 보석 3종 추가(→ 143).
    // 2026-11-24: 상급 강화석 2종 추가(→ 145).
    // 2026-12-13: SP 열매 VII 추가(→ 146).
    // 2026-12-13: 미답의 왕 소환석 추가(→ 147).
    expect(V2_CODEX_TOTAL).toBe(147);
  });

  it("discoveredMaterialIds — 미등재 보유분은 진척에 안 잡힘", () => {
    expect(
      discoveredMaterialIds({ v2_field_grass: 3, v2_field_stone: 1 }),
    ).toEqual([]);
    expect(countDiscoveredMaterials({ v2_field_grass: 3 })).toBe(0);
    // 등재 재료(강화석)는 잡힘.
    expect(countDiscoveredMaterials({ v2_red_enhance_stone: 1 })).toBe(1);
    expect(
      countDiscoveredMaterials({ v2_unexplored_iron_legion_material: 1 }),
    ).toBe(1);
  });

  it("비객체/null/undefined 입력은 빈 진척", () => {
    expect(discoveredMaterialIds(null)).toEqual([]);
    expect(discoveredMaterialIds("x")).toEqual([]);
    expect(discoveredMaterialIds(undefined)).toEqual([]);
    expect(countDiscoveredMaterials(undefined)).toBe(0);
  });

  it("codexRequirement — V2_MATERIALS_ENABLED=false 라 항상 0 (전직 요건 잠금 유지)", () => {
    expect(codexRequirement(undefined)).toBe(0);
    expect(codexRequirement(0)).toBe(0);
    expect(codexRequirement(3)).toBe(0);
    expect(codexRequirement(9999)).toBe(0);
  });
});
