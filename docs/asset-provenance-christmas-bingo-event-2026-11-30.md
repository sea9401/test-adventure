# 크리스마스 빙고 이벤트 이미지 출처

- 제작: 2026-11-29 ~ 2026-11-30, Codex 내장 imagegen(`codex exec`). 일곱 번에 나눠 만들었다.
- 화풍 참고: `public/images/ui/village.webp`의 수채화 질감과 잉크 선, 색감, 그리고 겨울 말판의 칸 아이콘 한 장의 크기감과
  배경 처리만 참고한다. 참고한 파일은 변경하지 않았다.
- 프로젝트 저장: `public/images/event/` 아래 30장(`event` 프로필).
  - `bingo-banner.webp`: 생성 원본(1536x1024)의 세로 350~789px 구간(1536x439)만 잘라 가로 1280px로 줄였다.
  - `bingo-card.webp`: 호랑가시 테두리의 양피지 카드. 가로 860px.
  - `bingo-tile-*.webp` 25장, `bingo-coin.webp`: 단색 배경(#EAF3FA 근처)을 가장자리에서 이어진 영역만 투명하게 따내고
    (배경과의 색 거리 10 이하는 투명, 34 이상은 불투명), 물체에 둘러싸인 배경 조각도 지운 뒤 여백을 잘라 192x192로 다시 앉혔다.
  - `bingo-ring.webp`(붉은 동그라미), `bingo-stroke.webp`(붉은 선): 같은 방식으로 배경을 따냈다.
- 이름: 칸 그림 파일은 `christmasBingo.ts`의 과제 식별자와 같다(`bingo-tile-<과제>.webp`, 무료 칸은 `free`).
  생성할 때의 이름과 다른 것은 `tile-gift` → `bingo-tile-free`, `tile-peddler` → `bingo-tile-market_win` 두 장이다.
- 쓰지 않은 것: 시안 단계에서 만든 나무 판, 도장, BINGO 글자 장식, 금색 리본, 그리고 과제에서 빠진 콘텐츠의 칸 그림
  (미개척지, 성소, 폭풍 원정, 위험 해역, 길드 훈련, 생활 축제, 인사)은 프로젝트에 넣지 않았다.
- 용도: 이벤트 메뉴 크리스마스 빙고 탭의 머리 배너, 빙고 카드, 칸 그림, 끝낸 칸과 빙고 줄 표시, 재화 그림
  (`V2ChristmasBingoView`).
- 검수: 문자·숫자·로고·인물 없음, 수채화 질감, 칸 그림 25종이 한 세트로 읽히는지, 44px 크기에서 알아볼 수 있는지,
  투명 배경이 카드 위에서 테두리 없이 보이는지 확인. 최종 파일 해시는 `docs/asset-rights.json`에서 관리한다.

## 생성 프롬프트

### 1. 칸 그림 1차

```text
You are producing game art assets with your built-in image generation tool. Do NOT write code or draw with scripts; every asset must come from the image generation tool. Generate each asset as its own image and save it as a PNG under ./out/ with the exact filename given. If a generated file lands elsewhere (for example under ~/.codex/generated_images), copy it into ./out/ with the right name. When all files exist, list them with their pixel sizes and stop.

Look at ./ref-village.png and ./ref-icon.png first. They are existing art from the same game (a text-based fantasy RPG): ref-village.png is a background, ref-icon.png is an existing event icon. Match their style in every asset: hand-painted watercolor with fine ink linework, storybook European-fantasy, soft muted palette, gentle warm light.

Rules for every asset: no text, no letters, no numbers, no logos, no UI frames, no watermark, no people or faces.

Each of the following is a square icon, 1:1 (about 1024x1024). Each shows ONE object (or one tight little group), centred, filling about 70 percent of the canvas, with a soft small shadow under it, on the SAME flat uniform pale icy-blue background (#EAF3FA) with no scenery, no border and no texture, so the icons read as one set and the background can be removed later. Do not use that pale blue inside the object. Bold clear silhouettes that still read at 40 pixels. They are pieces for a New Year festival board game in a snowy fantasy village, so a little snow or a sprig of pine on an object is welcome but keep it subtle.
1. out/tile-hunt.png — a short steel sword with a leather-wrapped hilt lying across a small round wooden shield.
2. out/tile-coop.png — a great horned monster skull resting on a tattered red war banner.
3. out/tile-fishing.png — a wooden fishing rod with a silver fish hanging from its line.
4. out/tile-cooking.png — a black iron cooking pot of steaming stew with a wooden ladle.
5. out/tile-enhance.png — a blacksmith's hammer resting on a small anvil with a few orange sparks.
6. out/tile-woodcutting.png — a woodcutter's axe stuck in a short log.
7. out/tile-arena.png — two crossed swords in front of a green laurel wreath.
8. out/tile-unexplored.png — a brass compass sitting on a folded parchment map.
9. out/tile-market_list.png — a brass balance scale with a few gold coins on one pan and a small crate on the other.
```

### 2. 칸 그림 2차

```text
You are producing game art assets with your built-in image generation tool. Do NOT write code or draw with scripts; every asset must come from the image generation tool. Generate each asset as its own image and save it as a PNG under ./out/ with the exact filename given. If a generated file lands elsewhere (for example under ~/.codex/generated_images), copy it into ./out/ with the right name. When all files exist, list them with their pixel sizes and stop.

Look at ./ref-village.png and ./ref-icon.png first. They are existing art from the same game (a text-based fantasy RPG): ref-village.png is a background, ref-icon.png is an existing event icon. Match their style in every asset: hand-painted watercolor with fine ink linework, storybook European-fantasy, soft muted palette, gentle warm light.

Rules for every asset: no text, no letters, no numbers, no logos, no UI frames, no watermark, no people or faces.

Each of the following is a square icon, 1:1 (about 1024x1024). Each shows ONE object (or one tight little group), centred, filling about 70 percent of the canvas, with a soft small shadow under it, on the SAME flat uniform pale icy-blue background (#EAF3FA) with no scenery, no border and no texture, so the icons read as one set and the background can be removed later. Do not use that pale blue inside the object. Bold clear silhouettes that still read at 40 pixels. They are pieces for a New Year festival board game in a snowy fantasy village, so a little snow or a sprig of pine on an object is welcome but keep it subtle.
1. out/tile-tower.png — a tall narrow stone tower with a small red pennant on top.
2. out/tile-mining.png — a miner's pickaxe leaning on a chunk of rock with glowing blue ore crystals.
3. out/tile-peddler.png — a small wooden peddler's handcart piled with sacks and wrapped goods.
4. out/tile-greeting.png — a rising golden sun peeking over a snowy hill beside a red silk lucky pouch tied with gold cord.
5. out/tile-sanctuary.png — a small mossy stone shrine with one glowing candle inside.
6. out/tile-farm.png — a woven basket full of carrots, a pumpkin and wheat.
7. out/tile-guild_training.png — a straw training dummy on a wooden post with a wooden practice sword leaning on it.
8. out/tile-fish_trap.png — a woven wicker fish trap basket with a small fish tail showing.
9. out/tile-crafting.png — a carpenter's wooden mallet, a hand saw and a chisel laid on a small workbench.
```

### 3. 칸 그림 3차

```text
You are producing game art assets with your built-in image generation tool. Do NOT write code or draw with scripts; every asset must come from the image generation tool. Generate each asset as its own image and save it as a PNG under ./out/ with the exact filename given. If a generated file lands elsewhere (for example under ~/.codex/generated_images), copy it into ./out/ with the right name. When all files exist, list them with their pixel sizes and stop.

Look at ./ref-village.png and ./ref-icon.png first. They are existing art from the same game (a text-based fantasy RPG): ref-village.png is a background, ref-icon.png is an existing event icon. Match their style in every asset: hand-painted watercolor with fine ink linework, storybook European-fantasy, soft muted palette, gentle warm light.

Rules for every asset: no text, no letters, no numbers, no logos, no UI frames, no watermark, no people or faces.

Each of the following is a square icon, 1:1 (about 1024x1024). Each shows ONE object (or one tight little group), centred, filling about 70 percent of the canvas, with a soft small shadow under it, on the SAME flat uniform pale icy-blue background (#EAF3FA) with no scenery, no border and no texture, so the icons read as one set and the background can be removed later. Do not use that pale blue inside the object. Bold clear silhouettes that still read at 40 pixels. They are pieces for a New Year festival board game in a snowy fantasy village, so a little snow or a sprig of pine on an object is welcome but keep it subtle.
1. out/tile-storm.png — a dark storm cloud with a bright yellow lightning bolt over three small waves.
2. out/tile-life_request.png — a rolled parchment scroll tied with a red ribbon leaning on a small wooden delivery crate.
3. out/tile-daily_quest.png — an open leather journal with a feather quill and a small ink pot.
4. out/tile-dangerous_sea.png — an iron ship's anchor with a dark purple tentacle wrapped around it.
5. out/tile-market_bid.png — a wooden auction gavel resting on its round sound block.
6. out/tile-festival.png — a string of colourful triangular festival flags hanging over a glowing paper lantern.
7. out/tile-big_hunt.png — a round straw archery target with three arrows in the centre.

The last three assets are NOT icons on the pale blue background; follow their own descriptions:

A. out/board-slot.png — square 1:1 (about 1024x1024). A single square piece of warm honey-oak wood seen exactly from straight above (flat orthographic top view, no perspective), filling the whole canvas edge to edge: a raised wooden rim about 8 percent wide on all four sides with softly rounded bevels, and inside it a shallow, slightly darker square recess with fine wood grain and a soft inner shadow along the top and left edges. Completely empty, perfectly symmetric, evenly lit, so that many copies can be placed side by side to form a game board grid.

B. out/board-wood.png — landscape 3:2 (about 1536x1024). A seamless-looking flat top-down texture of the same warm honey-oak wooden planks, fine grain, a few knots, light dusting of snow in two corners, evenly lit, no objects.

C. out/seal.png — square 1:1 (about 1024x1024). One round red wax seal seen from straight above, stamped with a simple sun motif, glossy with slightly irregular melted edges and a soft small shadow, centred, filling about 70 percent of the canvas, on the same flat uniform pale icy-blue background (#EAF3FA) as the icons.
```

### 4. 빙고 카드

```text
You are producing game art assets with your built-in image generation tool. Do NOT write code or draw with scripts; every asset must come from the image generation tool. Generate each asset as its own image and save it as a PNG under ./out/ with the exact filename given. If a generated file lands elsewhere (for example under ~/.codex/generated_images), copy it into ./out/ with the right name. When all files exist, list them with their pixel sizes and stop.

Look at ./ref-village.png and ./ref-icon.png first. They are existing art from the same game (a text-based fantasy RPG). Match their style in every asset: hand-painted watercolor with fine ink linework, storybook European-fantasy, soft muted palette, gentle warm light. No logos, no watermark, no people or faces.

1. out/card.png — portrait 2:3 (about 1024x1536). A festive New Year BINGO CARD blank, seen exactly from straight above (flat, no perspective), filling the whole canvas edge to edge: a sheet of aged warm cream parchment with a hand-painted decorative border about 6 percent of the canvas width on all four sides, made of pine garland with red holly berries, with a small red-and-gold tied lucky knot ornament at each of the four corners. The entire interior inside the border is plain EMPTY warm cream parchment with only very faint paper grain: no lines, no grid, no drawings, no text, no letters, evenly lit, so that a game grid can be printed on it later.

2. out/bingo-header.png — landscape 3:2 (about 1536x1024). On a flat uniform pale icy-blue background (#EAF3FA) with no scenery, border or texture: five identical round glossy deep-red festival medallions with thin gold rims, in one straight, evenly spaced horizontal row across the vertical middle of the canvas, not touching each other, each about 16 percent of the canvas width. Each medallion bears exactly one large bold gold capital serif letter, and from left to right the five letters are B, I, N, G, O (spelling BINGO). No other text or symbols anywhere. Soft small shadow under each medallion. Do not use the pale blue inside the medallions.

3. out/ribbon.png — landscape 3:2 (about 1536x1024). On the same flat uniform pale icy-blue background (#EAF3FA): one single long straight hand-painted brush stroke of rich gold paint with a thin dark red-brown outline and slightly rough dry-brush ends, running perfectly horizontally across the vertical middle of the canvas from about 8 percent to 92 percent of the width, about 7 percent of the canvas height thick. Nothing else. No text.
```

### 5. 붉은 동그라미와 선

```text
You are producing game art assets with your built-in image generation tool. Do NOT write code or draw with scripts; every asset must come from the image generation tool. Generate each asset as its own image and save it as a PNG under ./out/ with the exact filename given. If a generated file lands elsewhere (for example under ~/.codex/generated_images), copy it into ./out/ with the right name. When all files exist, list them with their pixel sizes and stop.

Look at ./ref-village.png first for the overall hand-painted watercolor-and-ink feel of the game these belong to. No text, no letters, no logos, no watermark.

1. out/ring.png — square 1:1 (about 1024x1024). On a flat uniform pale icy-blue background (#EAF3FA) with no texture or border: ONE simple hand-painted brush circle in deep red ink, the kind of quick ring someone draws by hand around an item on a paper list to mark it done. A single stroke of medium, slightly varying thickness (about 5 percent of the canvas width), forming an almost closed circle with a small overlap or tiny gap where the stroke starts and ends, with gentle dry-brush texture. The circle is centred and its outer diameter is about 80 percent of the canvas. The inside of the circle is completely EMPTY (same pale background). No shadow, no drips, no splatter, nothing else.

2. out/stroke.png — landscape 3:2 (about 1536x1024). On the same flat uniform pale icy-blue background (#EAF3FA): ONE simple thin straight hand-drawn brush line in the same deep red ink, perfectly horizontal across the vertical middle of the canvas from about 6 percent to 94 percent of the width, about 2 percent of the canvas height thick, with slightly tapered ends and gentle dry-brush texture. No shadow, nothing else.
```

### 6. 머리 배너, 무료 칸, 재화

```text
You are producing game art assets with your built-in image generation tool. Do NOT write code or draw with scripts; every asset must come from the image generation tool. Generate each asset as its own image and save it as a PNG under ./out/ with the exact filename given. If a generated file lands elsewhere (for example under ~/.codex/generated_images), copy it into ./out/ with the right name. When all files exist, list them with their pixel sizes and stop.

Look at ./ref-village.png and ./ref-icon.png first. They are existing art from the same game (a text-based fantasy RPG): ref-village.png is a background, ref-icon.png is an existing event icon. Match their style in every asset: hand-painted watercolor with fine ink linework on warm paper, storybook European-fantasy village, soft muted palette, gentle warm light.

Rules for every asset: no text, no letters, no numbers, no logos, no UI frames, no watermark, no people or faces.

1. out/xmas-banner.png — landscape 3:2 (about 1536x1024). Paint to the full edge of the canvas (no border, no vignette, no white margin). The same fantasy village in the days BEFORE Christmas, at snowy dusk, getting ready for the holiday: in the village square a tall fir tree that is only half decorated, with a wooden ladder leaning against it and an open crate of glass ornaments and a coil of garland at its foot; pine wreaths with red ribbons on cottage doors, garlands and warm lanterns strung between snow-capped cottages, a sled piled with wrapped gift boxes. In the centre foreground, lying on a snowy wooden crate, a cream parchment game card ruled into a five-by-five grid of empty squares with a red pencil resting on it. This will be cropped to a wide thin strip (about 3:1) through the vertical middle, so keep the tree, the card, the sled and the most attractive buildings inside the middle third of the height, and keep the top and bottom thirds calm (plain dusk sky above, plain snow below).

2. out/tile-gift.png — square 1:1 (about 1024x1024). ONE small group, centred, filling about 70 percent of the canvas, with a soft small shadow, on a flat uniform pale icy-blue background (#EAF3FA) with no scenery, no border and no texture: a small potted fir tree with a few red and gold ornaments and a star on top, with one wrapped red gift box tied with a gold ribbon beside it. Do not use that pale blue inside the objects. Bold clear silhouette that still reads at 40 pixels.

3. out/coin.png — square 1:1 (about 1024x1024). ONE object, centred, filling about 65 percent of the canvas, with a soft small shadow, on the same flat uniform pale icy-blue background (#EAF3FA): a single round gold glass Christmas tree ornament ball with a small metal cap and loop and a tiny sprig of holly, glossy with a soft highlight. Do not use that pale blue inside the object.
```

### 7. 칸 그림 4차

```text
You are producing game art assets with your built-in image generation tool. Do NOT write code or draw with scripts; every asset must come from the image generation tool. Generate each asset as its own image and save it as a PNG under ./out/ with the exact filename given. If a generated file lands elsewhere (for example under ~/.codex/generated_images), copy it into ./out/ with the right name. When all files exist, list them with their pixel sizes and stop.

Look at ./ref-village.png and ./ref-icon.png first. They are existing art from the same game (a text-based fantasy RPG): ref-village.png is a background, ref-icon.png is an existing event icon. Match their style in every asset: hand-painted watercolor with fine ink linework, storybook European-fantasy, soft muted palette, gentle warm light.

Rules for every asset: no text, no letters, no numbers, no logos, no UI frames, no watermark, no people or faces.

Each of the following is a square icon, 1:1 (about 1024x1024). Each shows ONE object (or one tight little group), centred, filling about 70 percent of the canvas, with a soft small shadow under it, on the SAME flat uniform pale icy-blue background (#EAF3FA) with no scenery, no border and no texture, so the icons read as one set and the background can be removed later. Do not use that pale blue inside the object. Bold clear silhouettes that still read at 40 pixels. They are pieces for a New Year festival board game in a snowy fantasy village, so a little snow or a sprig of pine on an object is welcome but keep it subtle.
1. out/tile-log_pile.png — a neat stack of freshly cut logs tied with rope, with a small hand saw resting on top.
2. out/tile-ore_cart.png — a small wooden mine cart on a short piece of rail, heaped with glittering blue and gold ore.
3. out/tile-feast.png — a round golden-crusted festive pie on a wooden board with a steaming mug beside it.
4. out/tile-trophy.png — a golden trophy cup with two handles standing on a small wooden base, with a red ribbon tied around it.
5. out/tile-coin_purse.png — a brown leather coin purse spilling a few gold coins, with a small price tag tied to its drawstring (the tag is blank).
6. out/tile-advent.png — a pine advent wreath lying flat with four red candles, two of them lit, and a red bow.
```
