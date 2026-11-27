# 트로피 묶음 그림 출처

- 제작: 2026-11-28, Codex 내장 imagegen(`codex exec`). 처음 9장을 한 번에, 나머지 41장을 다섯 묶음으로 나눠 만들었다.
- 화풍 참고: 같은 날 만든 문장 종류 그림(`public/images/emblem/`의 방패·번개·네잎클로버)과, 먼저 만든 트로피 그림
  세 장(교차한 검·물고기·모루와 망치)만 참고했다. 납작한 단색 면과 굵은 남색 외곽선의 같은 그림체다. 운영자가
  문장 그림체를 고른 뒤 트로피에도 같은 그림체를 쓰기로 했다.
- 생성 원본: PNG 50장(1024x1024 또는 1254x1254).
- 프로젝트 저장: `public/images/trophy/` 아래 50장. 파일명은 `src/adventure/data/v2/trophySymbols.ts`의 상징 키와 같다.
  `trophy` 프로필(최대 가로 192px, 품질 92)로 WebP 변환한다.
  - 단색 초록 배경(#00FF00)을 따냈다. 초록 우세도(G - max(R, B))가 24를 넘는 픽셀을 그림 가장자리에서부터 번져
    들어가며 지웠고 굵은 남색 외곽선에서 멈춘다. 외곽선 안쪽에 갇힌 순수 초록(우세도 200 이상)도 지웠다. 24~200
    사이는 반투명으로 처리하고 초록 번짐을 걷어 냈다.
  - 여백을 잘라 256x256에 맞춰 앉힌 뒤 최적화 스크립트가 192px로 줄였다.
- 용도: 트로피 전시대의 메달, 캐릭터 정보와 공개 프로필의 대표 트로피 메달 가운데 그림. 등급은 메달 테두리 색이
  나타내므로 그림에는 등급 표시가 없다.
- 검수: 문자·숫자·로고·인물 없음, 50장의 외곽선 굵기와 단순화 정도가 한 벌로 보이는지, 22px로 줄였을 때 무엇인지
  읽히는지, 투명 배경에 초록 테두리가 남지 않는지 확인. 최종 파일 해시는 `docs/asset-rights.json`에서 관리한다.

## 상징 목록

| 파일 | 프롬프트의 그림 설명 |
|---|---|
| `battles.webp` | two crossed short swords, steel blue blades with golden-yellow hilts |
| `boss.webp` | a horned monster skull seen from the front, bone-cream with two dark-red horns |
| `equipment-codex.webp` | a closed thick book seen from the front, deep red cover with a golden-yellow clasp and a blue bookmark ribbon |
| `arena.webp` | a golden-yellow five-point star inside an open laurel wreath |
| `frontier.webp` | a round compass, steel-blue rim, cream face, red and white needle |
| `harvest.webp` | a sheaf of golden-yellow wheat ears tied with a red band |
| `enhance.webp` | a dark steel anvil with a hammer resting on top of it |
| `fishing.webp` | a plump fish seen from the side, sky blue body with an orange fin and tail |
| `mastery-overall.webp` | a golden-yellow crown with three points and three small red gems |
| `species.webp` | a beast paw print with four toe pads and short claws, warm orange-brown |
| `job-mastery.webp` | an open parchment scroll with wooden rollers and a golden-yellow star seal in the middle |
| `rebirth.webp` | two thick curved arrows chasing each other to form a circle, teal, the arrow tips touching the tails so it is one ring shape |
| `transcend.webp` | a golden-yellow knight helmet with two small white wings on the sides |
| `unique.webp` | a large faceted diamond gemstone, cyan and light blue facets |
| `enchant.webp` | a rolled purple magic scroll, partly unrolled, showing one golden-yellow rune mark |
| `promotion.webp` | a megaphone, orange body with a cream bell and a dark grip |
| `farming-level.webp` | a young green sprout with two leaves growing out of a mound of brown soil, leaves in deep forest green (#2e7d4f) |
| `farm-delivery.webp` | a wooden crate with an orange carrot and a red tomato sticking out of the top |
| `farm-token.webp` | a round bronze coin stamped with a single leaf shape in the middle |
| `logging.webp` | a woodcutter axe, steel-blue head, brown wooden handle, shown diagonally |
| `woodcutting-level.webp` | a pine tree with three stacked triangular tiers in deep forest green (#2e7d4f) and a short brown trunk |
| `mining.webp` | a pickaxe, steel-blue head, brown wooden handle, shown diagonally |
| `mining-level.webp` | a small mine cart on two wheels, dark steel body, filled with golden-yellow ore chunks |
| `byproduct.webp` | a red ruby gemstone with an oval cut and bold facets |
| `material.webp` | a trapezoid metal ingot bar, silver-blue, seen at a slight angle |
| `processing.webp` | a hand saw, steel-blue blade with big teeth, brown handle |
| `great-success.webp` | a round steel-blue gear cog with eight teeth and a golden-yellow four-point sparkle star in its center |
| `tool-tier.webp` | a red toolbox with a dark handle on top and a golden-yellow latch |
| `crafting.webp` | a hammer and a wrench crossed in an X, steel-blue heads, brown hammer handle |
| `craft-discovery.webp` | an oil lantern with a dark frame, a glass body and a warm yellow flame inside |
| `furniture.webp` | a simple wooden chair seen at a slight angle, warm brown |
| `hidden-pattern.webp` | a rolled blueprint, blue paper tube tied with a red ribbon, one corner unrolled showing white lines |
| `pattern-mastery.webp` | a yellow pencil crossed over a steel-blue triangular set square ruler |
| `life-request.webp` | a cardboard parcel box tied with a red string and a bow on top |
| `field-record.webp` | a magnifying glass, steel-blue rim, light-blue lens, brown handle |
| `fishing-level.webp` | a fishing float bobber, red top half and white bottom half, with a thin dark stick through it |
| `fish-codex.webp` | a round glass fishbowl with light-blue water and one small orange fish inside |
| `cooking-level.webp` | a tall white chef hat with a light-blue band |
| `dishes.webp` | a round cooking pot with two side handles and a lid, dark steel, with a golden-yellow lid knob |
| `dish-delivery.webp` | a silver serving dish with a dome cloche cover and a small knob on top |
| `masterpiece.webp` | a roast chicken on a white plate, golden-brown |
| `secret-recipe.webp` | a round-bottom potion flask with purple liquid, two bubbles and a cork |
| `tower.webp` | a tall stone tower with battlements on top, grey-blue stone, one arched door and a small red flag |
| `mastery-equipment.webp` | a heater shield, red with a golden-yellow rim and a golden-yellow star in the center |
| `mastery-fish.webp` | a ship anchor, steel-blue with a ring on top |
| `mastery-monster.webp` | a dragon head seen from the side, red with a cream horn and a yellow eye |
| `mastery-cooking.webp` | a black frying pan with a fried egg in it, seen from above |
| `mastery-life.webp` | a leather backpack, warm brown with a golden-yellow buckle and a rolled blue blanket on top |
| `mastery-job.webp` | a pennant banner on a short pole, blue cloth with a golden-yellow star |
| `research.webp` | a brass telescope on a small tripod, golden-yellow tube with a dark lens end |

## 생성 프롬프트(공통 부분)

```text
Generate 9 game icon images with your image generation tool and save them as PNG files in the current directory. Do not write code or any other files; just generate and save the images.

Style reference: the five `reference-*.png` files in this directory are approved icons from the same game. The new icons must look like they belong to exactly the same icon set: modern flat vector icon for a mobile game UI, a bold simple geometric shape, 3 or 4 flat colors, one thick clean dark navy outline (#101a4a) of the same thickness as in the references, a single flat lighter highlight shape, no gradients, no texture, no shading other than flat color blocks.

Requirements for every image:
- Square 1024x1024, one single symbol centered, filling about 70% of the canvas, viewed straight on unless the description says otherwise.
- The symbol must be one closed shape fully enclosed by the thick dark navy outline, so that the outline separates it from the background everywhere. No detached floating parts.
- Background: one perfectly flat solid pure green (#00FF00). No gradient, no shadow, no glow, no vignette.
- Do not use green close to #00FF00 anywhere inside the symbol. Where green is needed use deep forest green (#2e7d4f).
- No text, no letters, no numbers, no people, no hands, no extra objects.
- The symbol must be readable when shrunk to 32 pixels: few large shapes, no fine detail.
- All 9 images must look like one icon set: same outline thickness, same highlight treatment, same level of simplification, similar visual weight.
```
