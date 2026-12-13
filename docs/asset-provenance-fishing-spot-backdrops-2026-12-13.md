# 낚시터 배경 그림 출처

- 제작: 2026-12-13, Codex 내장 imagegen(`codex exec`). 운영자가 건의 #950을 보고 Codex로 만들라고 지시했다.
- 화풍 참고: 이 저장소의 `public/images/ui/fishing-pond.webp`(마을 선착장 배경) 한 장만 참고했다. 외부 그림은 쓰지 않았다.
- 생성 원본: PNG 5장(1672x941, 16:9). 다시 그리거나 고친 것 없이 첫 결과를 그대로 썼다.
- 프로젝트 저장: `public/images/ui/` 아래 5장. 파일명은 `fishing-spot-<낚시터 id>.webp`이고 `ui` 프로필(최대 가로 1920px,
  품질 80)로 WebP 변환했다.
  - `fishing-spot-reed_wetlands.webp`(갈대 습지), `fishing-spot-rocky_coast.webp`(바위 해안),
    `fishing-spot-mist_lake.webp`(안개 호수), `fishing-spot-black_tideflat.webp`(검은 갯벌),
    `fishing-spot-rapid_gorge.webp`(급류 계곡)
- 용도: 낚시 장면과 낚은 뒤 결과 장면의 배경(`src/adventure/v2/fishingSpotBackdrop.ts`). 마을 선착장은 기존 연못 그림을 그대로 쓴다.
- 검수: 문자·로고·인물·동물 없음, 수면이 화면 높이 절반쯤에서 시작하는지, 가운데 물이 비어 있어 찌가 보이는지,
  여섯 낚시터가 한눈에 다른 곳으로 보이는지 확인. `/dev/fishing?spot=<낚시터 id>`를 390px 폭으로 띄워 낚싯대·찌·물결·
  안내 글상자가 그림과 어긋나지 않는 것을 여섯 곳 모두 확인했다. 최종 파일 해시는 `docs/asset-rights.json`에서 관리한다.

## 생성 프롬프트

```text
Generate 5 game background images with your image generation tool and save them as PNG files in the current directory. Do not write code or any other files; just generate and save the images.

Style reference: `reference-pond.png` in this directory is the approved background of the first fishing spot of the same game. Match its drawing style exactly: hand-painted 2D fantasy RPG background, clean painterly anime-game look, soft brush texture, clear readable shapes, gently saturated colors, same level of detail, same eye-level camera looking across the water from the near shore.

Composition rules for every image (the game draws a fishing rod, a line, a float and ripples on top):
- Landscape 16:9, about 1672x941 pixels.
- The far shoreline / waterline sits at about 50% of the image height, like the reference. The upper half is sky and far scenery, the lower half is open water.
- The water in the lower half must be mostly calm and open, especially in the center and center-left, so that a small float is clearly visible on it. No large objects in the middle of the water.
- Foreground details (rocks, plants, wood) only in the bottom-left and bottom-right corners, like the reference.
- No people, no animals, no fish, no boats with people, no fishing rods, no text, no letters, no logos, no UI, no frame, no border.
- Each image must be clearly a different place from the reference and from each other at a glance: different landforms, different palette, different time of day or weather.

Files and scenes:
1. `fishing-spot-reed_wetlands.png` — Reed wetlands. A muddy freshwater marsh crowded with tall golden-green reeds and cattails, shallow brownish-green still water, lily pads near the edges, a few half-sunken mossy logs, low thin mist over the far reeds, soft overcast late-afternoon light.
2. `fishing-spot-rocky_coast.png` — Rocky sea coast. Dark wet jagged sea rocks and a low cliff on the far side, deep blue-green sea water with a few white foam lines near the rocks only, distant sea stacks on the horizon, bright breezy day with tall clouds, barnacled rocks in the bottom corners.
3. `fishing-spot-mist_lake.png` — Misty lake at dawn. A wide deep still lake, thick pale mist hiding the far shore, faint silhouettes of pine trees and one mountain through the fog, cool silver-blue and pale lavender palette, a soft pale sun glow low in the sky, smooth mirror-like silver water.
4. `fishing-spot-black_tideflat.png` — Black tidal flat at night. Low tide: wide dark mudflats with winding shallow channels on the far side, dark ink-blue water, a large moon and stars, moonlight reflecting in a broad path on the water, a few weathered wooden stakes and seaweed-covered stones in the corners. Dark but still readable, not pure black.
5. `fishing-spot-rapid_gorge.png` — Rapid mountain gorge. Steep grey rock walls and pine trees on both far sides, a white waterfall and rapids at the far end feeding a cold clear turquoise pool that fills the lower half, light spray near the falls only, crisp cool daylight, wet boulders in the bottom corners.

When done, list the files you saved.
```
