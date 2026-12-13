# 주화 상점·시즌 상품 아이콘 출처

- 제작: 2026-12-13, Codex CLI 0.160(`codex exec`)가 SVG 코드를 직접 작성했다. 이미지 생성 도구는 쓰지 않았다.
- 양식 참고: `public/images/items/cash/`의 기존 상점 그림 다섯 장(`rename_permit`, `monthly_stamina_potion_bundle`,
  `growth_leap_package`, `adventure_support_premium_30d`, `profile_border_box`)의 타일·외곽선·색 단계만 참고했다.
  기존 파일은 바꾸지 않았다.
- 프로젝트 저장: `public/images/items/cash/` 아래 SVG 14장.
  `adventure_coin`, `season_pass_premium`, `stamina_potion`, `enchant_scroll`, `emblem_box`, `mastery_certificate`,
  `cultivation_reset_potion`, `coop_coin`, `rune_fragment`, `quality_reroll_ticket`, `unexplored_boss_core`,
  `boss_summon_scroll`, `unexplored_group_material`, `season_title`.
- 같은 날 품목이 바뀌어 처음 만든 `material_box`(재료 상자)와 `map_fragment`(찢어진 지도 조각)는 지우고,
  `rune_fragment`(룬 조각)와 `unexplored_group_material`(무리 특화 재료)을 같은 방식으로 추가 작성했다. 추가 지시문은
  아래 지시문의 양식 부분을 그대로 쓰고, 먼저 만든 아이콘을 양식 참고로 삼았다. 그릴 것은 다음과 같다.
  - `rune_fragment`: 깨진 석판 조각 두세 개, 가장 큰 조각에 빛나는 각진 추상 문양. 청회색 타일.
  - `unexplored_group_material`: 끈으로 묶은 재료 꾸러미(금속 조각, 결정, 뼛조각). 올리브색 타일.
- 용도: 주화 상점 화면 시안(`/dev/adventure-coin-shop`)의 상품 칸과 보유 주화 표시, 무슨 코인 상점 시즌 탭 시안.
- 검수: 글자·숫자·로고·인물 없음, 외부 참조·스크립트·`<image>`·`<text>` 없음, 파일 사이 id 중복 없음, XML 검사 통과,
  기존 다섯 장과 나란히 놓고 한 벌로 읽히는지 확인. 최종 파일 해시는 `docs/asset-rights.json`에서 관리한다.

## 작성 지시문

```text
# 작업: 게임 상점 아이콘 SVG 14장 작성

`reference/` 폴더에 이 게임 상점에서 이미 쓰는 아이콘 SVG 다섯 장이 있다. 먼저 전부 읽고 그 양식을 그대로 따라
새 아이콘 14장을 `out/` 폴더에 SVG 파일로 직접 작성하라. 이미지 생성 도구를 쓰지 말고 SVG 코드를 손으로 써라.

## 반드시 지킬 양식 (reference와 동일하게)

- `viewBox="0 0 256 256"`, 둥근 모서리 정사각 타일 배경(선형 그라데이션) 위에 물체 하나를 크게 올린다.
- 타일 크기·모서리 반경·테두리·하이라이트·바닥 그림자 처리, 물체의 외곽선 굵기와 색 단계 수를 reference와 맞춘다.
- 물체는 타일의 65~75%를 차지하고 가운데에 둔다. 48px로 줄여도 무엇인지 알아볼 수 있게 단순하고 굵게 그린다.
- 글자·숫자·로고를 넣지 않는다. 사람 얼굴을 넣지 않는다.
- `<title>`과 `<desc>`를 한국어로 넣는다(reference와 같은 방식, `role="img"`, `aria-labelledby`).
- 그라데이션·필터 id는 파일마다 고유한 접두어를 붙인다(예: `coin-bg`, `coin-face`). 파일 사이에 id가 겹치면 안 된다.
- 외부 참조(`href`로 다른 파일·URL), `<script>`, `<image>`, `<foreignObject>`, 글꼴 의존 `<text>`를 쓰지 않는다.
- 파일 하나는 4KB 안팎(최대 6KB)으로 유지한다.

## 만들 파일 (파일명 · 이름 · 그릴 것 · 타일 색)

1. `adventure_coin.svg` · 모험 주화 · 가운데에 네 갈래 나침반 별이 새겨진 두툼한 금화 한 닢, 뒤에 한 닢이 살짝 겹침 · 따뜻한 호박색 타일
2. `season_pass_premium.svg` · 시즌 패스 프리미엄 · 금테를 두른 통행증 카드와 그 위에 걸친 진홍 리본 훈장 · 진홍색 타일
3. `stamina_potion.svg` · 스태미나 회복약 · 코르크 마개를 한 둥근 분홍 물약병, 안쪽에 반짝임 · 장밋빛 타일
4. `enchant_scroll.svg` · 마법부여서 · 말린 양피지 두루마리에 보라색 마법 문양과 별빛 · 보라색 타일
5. `emblem_box.svg` · 문장 상자 · 뚜껑에 방패 문장이 박힌 작은 보물 상자 · 남보라색 타일
6. `mastery_certificate.svg` · 숙련 증서 · 파란 리본 인장이 달린 증서 한 장 · 하늘색 타일
7. `cultivation_reset_potion.svg` · 수행 초기화 물약 · 청록 물약이 든 삼각 플라스크, 병 안에 되감기 모양의 소용돌이 화살표 · 청록색 타일
8. `coop_coin.svg` · 협동 코인 · 두 손이 맞잡은 문양이 새겨진 은빛 주화 · 강철 청색 타일
9. `material_box.svg` · 재료 상자 · 뚜껑이 열린 나무 상자에 광석 덩이와 원목이 담김 · 갈색 타일
10. `quality_reroll_ticket.svg` · 품질 재굴림권 · 주사위 하나와 위로 솟는 화살표가 그려진 티켓 · 주황색 타일
11. `unexplored_boss_core.svg` · 미개척지 우두머리 핵 · 어둡게 빛나는 다면체 결정 핵, 안쪽에서 보랏빛이 새어 나옴 · 짙은 남색 타일
12. `boss_summon_scroll.svg` · 보스 소환서 · 붉은 밀랍 인장(뿔 달린 문양)으로 봉한 두루마리 · 주홍색 타일
13. `map_fragment.svg` · 찢어진 지도 조각 · 가장자리가 찢긴 양피지 지도 조각, 점선 길과 X 표시 · 초록색 타일
14. `season_title.svg` · 시즌 한정 칭호 · 월계관이 감싼 빈 명패 리본 · 짙은 금갈색 타일

## 끝낼 때 확인

- `out/`에 위 14개 파일이 모두 있고 각각 올바른 XML인지 확인하라(`xmllint --noout` 또는 python `xml.dom.minidom`으로 검사).
- 14장을 나란히 놓았을 때 한 벌처럼 보이는지, reference 다섯 장과 섞어 놓아도 어색하지 않은지 스스로 점검하고 어긋나는 파일은 고쳐라.
- 마지막에 파일 목록과 각 파일 크기만 짧게 보고하라.
```
