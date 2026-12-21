import Link from "next/link";

// dev 프리뷰 허브 — 로그인 없이 게이트-뒤 UI 를 시나리오별로 확인. production 에선 404(layout 가드).
const PREVIEWS: { href: string; title: string; desc: string }[] = [
  { href: "/dev/bulletin-build-share", title: "게시판 — 세팅 공유", desc: "글에 붙인 스킬·전투 패턴·장비 카드, 목록 표시, 글쓰기의 세팅 첨부 줄을 샘플로 확인합니다." },
  { href: "/dev/linked-presets", title: "전투 프리셋 — 연결형 조합 미리보기", desc: "장비·스킬·패턴 연결, 공유 프리셋 수정 반영, 삭제 안내와 기존 설정 전환을 샘플로 체험합니다." },
  {
    href: "/dev/landing",
    title: "대문 — 로그인 전 랜딩 페이지",
    desc: "비로그인 방문자가 보는 /sign-in 대문. 게임 이미지 백그라운드 슬라이드와 로그인 패널·기능 4·푸터를 확인합니다.",
  },
  { href: "/dev/character-basics", title: "내 정보 — 기본 정보 카드", desc: "옛 직업 숙달 대체. 스탯 합계 헤드라인 + 속성·소속 길드·전투 횟수·숙달 포인트. mock 변형." },
  { href: "/dev/hp-growth-stages", title: "내 정보: HP 성장 단계", desc: "다섯 목표의 진행도와 열린 단계 표시. 아무것도 안 연 상태, 일부, 전부." },
  { href: "/dev/unexplored-final-boss", title: "미개척지: 미답의 왕", desc: "소환 카드 세 상태, 토벌 보상표, 구간 표시와 그림, 수령 결과." },
  { href: "/dev/job-ladder", title: "직업 사다리 — 전직 화면", desc: "V2JobLadder 렌더 확인. 잠긴 직업 숨김 + 직업별 해금 조건 표기. 성장중/기본해금/상위해금 3시나리오 mock." },
  { href: "/dev/job-codex", title: "직업 도감 — 수집 대시보드(A 메타 PR-1)", desc: "V2JobCodexView 렌더 확인. 직군/직업 숙련도 진행 + 직업 해금/패시브 수집 표기. mock(전사 정복·일부 수집)." },
  { href: "/dev/skill-loadout", title: "스킬 — 전투·생활 장착 목록 분리", desc: "생활 스킬 SP 0과 전투/생활 장착 목록·라이브러리 탭 분리를 로그인 없이 확인." },
  { href: "/dev/adventure-home", title: "모험 홈 — 캐릭터 요약·스태미나·오늘의 모험", desc: "로그인 없이 그릴 수 있는 홈 위젯을 예시 데이터로 확인합니다." },
  { href: "/dev/emblems", title: "문장 · 장착 칸과 보유 문장", desc: "예시 문장으로 칸 장착, 묶음 상세, 합성을 실제 규칙대로 눌러 봅니다." },
  { href: "/dev/hub-menus", title: "허브 메뉴 — 행 목록과 시설 그림", desc: "캐릭터·마을·전투·광장 메뉴를 한 카드 안의 행과 시설 썸네일로 확인합니다." },
  { href: "/dev/hunting-grounds", title: "사냥터 목록 — 지역 그림", desc: "사냥터 카드의 지역 그림과 열린 사냥터 머리 그림을 확인합니다." },
  { href: "/dev/navbar", title: "메인 nav — 가장자리 페이드", desc: "6탭(…길드·광장)이 좁은 폭에서 넘칠 때 우측 페이드로 '더 있음' 신호. 320/360/390/720px 박스." },
  { href: "/dev/item-compare", title: "인벤토리 — 여러 장비 비교 창", desc: "같은 부위 장비를 한 표로 비교. 장착 장비 기준 증감과 기준 없을 때의 최고값 강조, 착용 조건 미달 버튼 표본." },
  { href: "/dev/battle-prep", title: "전투 준비물 — 공방 제작·소모품 사용·캐릭터 요약", desc: "숫돌·보강재 제작 패널, 인벤토리 사용 줄, 켜 둔 준비물 표시를 예시 데이터로 확인합니다." },
  { href: "/dev/cooking-branch", title: "주방 — 전문 분야·요리 특화", desc: "전문 분야 변경, 특화 선택·랭크·전용 요리 제작 줄. mock 상태로 선택만 동작." },
  { href: "/dev/inventory", title: "인벤토리 — 보유 장비 카드 그리드", desc: "보유 장비 2열 카드(슬롯 아이콘·등급색 이름·위력/속성/티어·장착 배지). 카드 탭 → 상세·장착 팝오버. 표본 mock." },
  { href: "/dev/trophy-cabinet", title: "트로피 전시대 — 격자형 수집함", desc: "대표 3종과 획득·미획득 트로피 격자, 상세 선택 UI를 DB 없이 확인." },
  { href: "/dev/guild-raid", title: "길드 토벌전 — 보스 선택", desc: "선택 전(관리자·길드원)과 스콜피온 선택 후 화면, 보스별 순위표 전환을 예시 데이터로 확인합니다." },
  { href: "/dev/marketplace", title: "거래소 — 구매 목록 UI", desc: "검색·필터·시세 비교와 매물 카드 정보 위계를 mock 매물로 확인." },
  { href: "/dev/stance-picker", title: "전술 선택기 (StancePicker)", desc: "#497 공세/수성/처형 선택 UI." },
  { href: "/dev/battle-log", title: "전투 로그 — 전술 안내", desc: "#502 전투 시작 로그의 전술 한 줄 노출." },
  { href: "/dev/sparring-full-log", title: "대련장 — 허수아비 전체 로그", desc: "초반 MP 스킬부터 마지막 행동까지 확인하는 전체 전투 로그 창. mock 전투 기록." },
  { href: "/dev/growth-shrine", title: "성장의 신전 — 리스펙 골드", desc: "#499 되돌리기 포인트 level×20 골드 비용." },
  { href: "/dev/fishing", title: "낚시터 — 반응 미니게임", desc: "낚시 PR-2 입질→챔질 반응 UI. 로컬 mock(서버 없이) 어획·어보 누적." },
  { href: "/dev/fishing-leaderboard", title: "주간 낚시 대회 — 종별 순위", desc: "낚시 PR-4 종별 top-10 + 본인 행. mock 데이터." },
  { href: "/dev/fishing-shop", title: "낚시 코인 상점 — 칭호 구매", desc: "낚시 PR-6 코인으로 칭호 구매. mock 코인/보유." },
  { href: "/dev/winter-board", title: "겨울 이벤트 — 주사위 말판", desc: "배너·말판 삽화·칸 아이콘. mock 상태로 굴리기만 동작." },
  { href: "/dev/christmas-bingo", title: "크리스마스 빙고 — 빙고판", desc: "양피지 카드·칸 그림·동그라미와 줄 표시. ?s=mid|first|full|newyear|shop 으로 상태를 바꾼다. mock 상태로 받기와 교환만 동작." },
  { href: "/dev/santa-raid", title: "가짜 산타 토벌 — 크리스마스 이벤트", desc: "보스 그림·체력 막대·선물 주머니 안내. ?s=mid|first|pending|ended 로 상태를 바꾼다. mock 상태로 공격만 동작." },
  { href: "/dev/cooking-surplus", title: "주방 — 작물 떨이 교환", desc: "20개 단건 교환과 최대 수량 교환 확인 창. 옥수수 105개 mock." },
  { href: "/dev/farm-breeding", title: "농장 — 품종 개량", desc: "작물별 품종 단계·비용·명장 품종 잠금. mock 재고로 개량만 동작." },
  { href: "/dev/marketplace-relist", title: "거래소 — 유찰 매물 다시 올리기", desc: "미판매 종료 내역에서 여는 다시 올리기 창. ?missing=1 이면 가방에 없는 경우, ?settings=1 이면 경매 설정의 유찰 시 자동 인하 재등록." },
  { href: "/dev/growth-pass", title: "퀘스트 — 성장 패스", desc: "튜토리얼 탭의 성장 패스 구간과 모험 화면 알림. 신규 3차, 신규 4차, 기존 6차 계정 세 상태." },
  { href: "/dev/fishing-trap", title: "낚시 — 통발", desc: "낚시터 화면의 통발 카드. 놓지 않음, 담기는 중, 가득 참, 걷은 결과, 한도에 닿은 결과 다섯 상태." },
  { href: "/dev/dangerous-fishing-encounter", title: "위험 해역 — 실시간 조우", desc: "뇌광 가오리 조우를 포획 확보 직전부터 시작. 버튼을 눌러 어체력과 거리를 0으로 만든 뒤 자동 인양과 확정까지." },
  { href: "/dev/life-request-chain", title: "생활 의뢰 — 주간 연계 의뢰", desc: "다섯 일감 가운데 하나를 고르는 상태와 한 일감을 1단계까지 납품한 상태." },
  { href: "/dev/gathering-upkeep", title: "생활 공방 — 채집지 정비", desc: "광맥·숲 정비 단계와 비용, 명장 정비 잠금, 자동 채집 카드의 시간 표시. mock 재고로 정비만 동작." },
];

export default function DevIndexPage() {
  return (
    <div className="mx-auto max-w-2xl space-y-4 p-4">
      <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
        <strong>DEV 프리뷰 허브</strong> — 로그인·DB 없이 게이트-뒤 UI 확인. 운영 빌드에선 404.
      </div>
      <ul className="space-y-2">
        {PREVIEWS.map((p) => (
          <li key={p.href}>
            <Link
              href={p.href}
              className="block rounded-lg border border-zinc-200 p-3 transition hover:bg-zinc-50 dark:border-zinc-800 dark:hover:bg-zinc-900"
            >
              <div className="text-sm font-semibold text-indigo-700 dark:text-indigo-300">
                {p.title}
              </div>
              <div className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                {p.desc}
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
