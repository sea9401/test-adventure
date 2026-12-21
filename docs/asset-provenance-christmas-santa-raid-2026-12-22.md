# 가짜 산타 토벌 이미지 출처

- 제작: 2026-12-22, Codex 내장 imagegen(`codex exec`, 세션 `01a29a17-ebea-7ef1-a430-57deb5635339`).
- 화풍 참고: `public/images/monster/v2/canyon-bandit.webp`(인물)와 `public/images/monster/v2/chuseok-lucky-bag.webp`(이벤트 물건)의
  수채화 질감과 잉크 선, 색감만 참고한다. 두 파일은 변경하지 않았다.
- 생성 원본: `/home/sea9401/.codex/generated_images/01a29a17-ebea-7ef1-a430-57deb5635339/` 아래 PNG(1024x1024 두 장을 골라 씀).
- 프로젝트 저장:
  - `public/images/monster/v2/fake-santa.webp`: 가짜 산타(공용 체력 보스). `monster` 프로필(최대 가로 512px, 품질 85).
  - `public/images/event/santa-gift-sack.webp`: 산타의 선물 주머니. `event` 프로필(최대 가로 1280px, 품질 84).
- 후처리: 순초록(#00FF00) 배경을 초록 우세도 `G - max(R, B)`로 걷어 냈다(24 이하는 불투명, 150 이상은 투명, 그 사이는 비례).
  가장자리에 번진 초록은 같은 값으로 빼고, 여백을 잘라 6% 여유를 둔 정사각형에 다시 앉혔다.
- 용도: 이벤트 메뉴 가짜 산타 토벌 탭의 보스 그림과 전투 다시 보기(`V2SantaRaidView`, `FAKE_SANTA`), 선물 주머니 안내.
- 검수: 문자·숫자·로고 없음, 실존 인물이나 특정 작품의 산타 도안과 닮지 않음, 수채화 질감, 투명 배경이 밝은 표면과
  어두운 표면 양쪽에서 초록 테두리 없이 보이는지 확인. 최종 파일 해시는 `docs/asset-rights.json`에서 관리한다.

## 생성 프롬프트

```text
Generate two game illustrations with your image generation tool and save them as PNG files in the `out/` folder of this directory. Do not write any code other than what is needed to save the files. Do not modify anything in `reference/`.

Style: follow the two images in `reference/` closely. They are from the same game: hand-painted watercolor with fine ink outlines, soft muted colors, gentle paper texture, a single subject centered with generous margin, friendly storybook tone. `style-character.png` shows how characters are drawn. `style-lucky-bag.png` shows how a single event object is drawn.

Background for both: one perfectly flat, uniform, saturated pure green (#00FF00) filling the whole canvas. No gradient, no shadow on the ground, no vignette, no texture in the background. The subject must not contain any green at all (no holly leaves, no green ribbons, no green gems), so it can be cut out cleanly.

No text, no letters, no numbers, no logos, no watermark, no frame in either image.

1. `out/fake-santa.png`, 1024x1024. A mischievous impostor Santa: a stout, sly bandit who has disguised himself in a red Santa coat and hat with white fur trim. His fake white beard is clearly tied on with a string and sits slightly crooked, and a dark bandit mask covers his eyes. He hauls a huge, overstuffed brown burlap gift sack over one shoulder, with wrapped presents (red, gold, white, blue wrapping) peeking out of the top. Black boots, wide leather belt with a brass buckle. Full body, standing, three-quarter view, caught mid-escape and glancing back with a guilty grin. Comical rather than scary, suitable for all ages. Entire figure and sack fully inside the frame with margin on every side.

2. `out/gift-sack.png`, 1024x1024. A single plump brown burlap gift sack tied at the neck with a red ribbon and a small brass bell, sitting upright. A few wrapped presents (red, gold, white, blue wrapping) and a candy cane (red and white only) peek out of the opening. Simple, readable silhouette that still reads clearly when shrunk to a 48 pixel icon. Centered with margin on every side.

When both files exist in `out/`, reply with their file names and pixel sizes.
```

## 배경 걷어 내기 스크립트

```js
// 초록 배경(#00FF00) 걷어 내기: 초록 우세도 G-max(R,B)로 알파를 만들고 가장자리의 초록 번짐을 뺀다.
const sharp = require("/tmp/wt-xmas-santa/node_modules/sharp");
const LOW = 24, HIGH = 150;
async function cut(input, output) {
  const { data, info } = await sharp(input).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i], g = data[i + 1], b = data[i + 2];
    const dominance = g - Math.max(r, b);
    const alpha = dominance <= LOW ? 1 : dominance >= HIGH ? 0 : 1 - (dominance - LOW) / (HIGH - LOW);
    if (dominance > 0) data[i + 1] = Math.max(r, b) + Math.min(dominance, LOW) * alpha; // 초록 번짐 제거
    data[i + 3] = Math.round(alpha * 255);
  }
  const cut = sharp(data, { raw: info });
  await cut.png().toBuffer().then((buffer) => sharp(buffer).trim({ threshold: 1 }).toBuffer({ resolveWithObject: true }))
    .then(async ({ data: trimmed, info: t }) => {
      const side = Math.round(Math.max(t.width, t.height) * 1.06);
      await sharp(trimmed).extend({
        top: Math.floor((side - t.height) / 2), bottom: Math.ceil((side - t.height) / 2),
        left: Math.floor((side - t.width) / 2), right: Math.ceil((side - t.width) / 2),
        background: { r: 0, g: 0, b: 0, alpha: 0 },
      }).png().toFile(output);
      console.log(output, side);
    });
}
(async () => {
  await cut(process.argv[2] + "/out/fake-santa.png", process.argv[2] + "/cut-fake-santa.png");
  await cut(process.argv[2] + "/out/gift-sack.png", process.argv[2] + "/cut-gift-sack.png");
  // 확인용: 어두운 배경과 밝은 배경에 얹은 미리보기
  for (const name of ["fake-santa", "gift-sack"]) {
    const img = await sharp(process.argv[2] + `/cut-${name}.png`).resize(380, 380).toBuffer();
    await sharp({ create: { width: 800, height: 400, channels: 4, background: "#18181b" } })
      .composite([
        { input: await sharp({ create: { width: 400, height: 400, channels: 4, background: "#fafafa" } }).png().toBuffer(), left: 400, top: 0 },
        { input: img, left: 10, top: 10 }, { input: img, left: 410, top: 10 },
      ]).png().toFile(process.argv[2] + `/preview-${name}.png`);
  }
})();
```
