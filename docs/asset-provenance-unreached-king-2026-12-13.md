# 미답의 왕 그림 출처

- 제작: 2026-12-13, Codex 내장 imagegen(`codex exec`, 세션 `01a26db0-fc01-7890-9cc8-9217fc84ccc4`). 오너 지시로 만들었다.
- 화풍 참고: 같은 게임의 기존 우두머리 그림 네 장(`unexplored-boss-immortal-berserker`, `unexplored-boss-invincible-fortress`,
  `unexplored-boss-skyward-crystal-eye`, `unexplored-boss-toxic-blood-lord`)의 화풍과 색감만 참고했다. 기존 파일은 바꾸지 않았다.
  외부 그림, 타사 캐릭터, 로고, 내려받은 그림은 쓰지 않았다.
- 생성 원본: `/home/sea9401/.codex/generated_images/01a26db0-fc01-7890-9cc8-9217fc84ccc4/` 아래 PNG 2장(1024x1024).
  후보 A는 서서 검을 짚은 모습, 후보 B는 왕좌에 앉은 모습이다. A는 불멸의 광전왕 그림과 구도가 비슷해서 B를 골랐다.
- 프로젝트 저장: `public/images/monster/v2/unexplored-boss-unreached-king.webp`. `monster` 프로필(최대 가로 512px, 품질 85)로
  WebP 변환했다. 자르거나 고친 곳은 없다.
- 용도: 미답의 왕의 목록·상세 초상(`coopBossPortrait`). 전투 화면에서는 구간마다 빌린 우두머리의 그림이 그대로 나온다.
- 검수: 문자·숫자·로고·워터마크 없음, 전신이 정사각 안에 들어옴, 여섯 우두머리의 흔적(조준 렌즈, 독혈, 얼음, 성채 갑옷,
  수정안, 붉은 심장)이 한 인물로 읽힘. 최종 파일 해시는 `docs/asset-rights.json`에서 관리한다.

## 생성 프롬프트

```text
Use your built-in image generation tool to create two candidate illustrations for a dark fantasy RPG boss, and save them in the current folder as `king-a.png` and `king-b.png`. Do not write any code or other files besides these two PNG images.

Style: follow the reference images in this folder (`ref-immortal-berserker.png`, `ref-invincible-fortress.png`, `ref-skyward-crystal-eye.png`, `ref-toxic-blood-lord.png`). They are existing bosses of the same game: highly detailed dark fantasy digital painting, dramatic lighting, dense ornament, full-body subject centered with a moody environment behind it. The new image must look like it belongs to the same set.

Subject: "The Unreached King", the final boss who rules the land no explorer has ever reached. He is the seventh boss standing above six earlier bosses and fights by taking on their forms, so his body carries a trace of each of them:
- a tracking war machine (dark steel plating, a targeting lens),
- a toxic blood lord (crimson flesh with glowing green venom),
- a glacial colossus (pale blue ice growing over one shoulder or arm),
- an invincible fortress (heavy rampart-like armor, stone and iron),
- a skyward crystal eye (a floating violet-blue crystal eye, used as his crown jewel or halo),
- an immortal berserker (black spiked armor with glowing red hearts in the chest).
Compose these as one coherent, majestic and menacing king: tall, crowned, standing or seated on a ruined throne at the edge of an unmapped wilderness, facing the viewer, full body visible. The six traces should read as parts of one design, not a collage. Overall palette: near-black and tarnished gold with small accents of the six colors.

Requirements:
- Square image, 1024x1024.
- The whole figure fits inside the frame with a little margin; the figure is centered because the image is shown as a small square portrait (96px) as well as larger.
- No text, letters, numbers, logos, watermarks, borders or UI elements.
- Candidate A: standing, weapon planted in the ground. Candidate B: seated on the throne.
```
